package expo.modules.locallinuxruntime

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.os.Build
import android.system.Os
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.security.KeyStore
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import java.util.zip.GZIPInputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager
import android.util.Base64

private const val IO_BUFFER_BYTES = 256 * 1024
private const val PARALLEL_DOWNLOAD_THREADS = 4
private const val PARALLEL_DOWNLOAD_MIN_BYTES = 4L * 1024L * 1024L

/**
 * On-device PRoot / Linux rootfs bootstrap and Termux integration module.
 *
 * Manages downloading and extracting ARM64 Linux rootfs archives (Arch Linux ARM / Ubuntu)
 * into app-private storage, executing commands via a bundled `libproot.so` in `nativeLibraryDir`,
 * dispatching commands to Termux via `RUN_COMMAND`, and probing local harness ports.
 */
class LocalLinuxRuntimeModule : Module() {
  private data class TerminalHandle(val process: Process, val stdin: OutputStream)

  private val backgroundProcesses = ConcurrentHashMap<String, Process>()
  private val terminalSessions = ConcurrentHashMap<String, TerminalHandle>()

  override fun definition() = ModuleDefinition {
    Name("LocalLinuxRuntime")

    Events("onRuntimeOutput", "onRuntimeProgress", "onTerminalData")

    OnDestroy {
      stopAllBackgroundProcesses()
    }

    AsyncFunction("getEnvironmentInfo") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable.")
      val baseDir = rootfsBaseDir()
      val prootFile = resolveProotBinary()
      val installed = baseDir.listFiles()
        ?.filter { it.isDirectory && File(it, "etc").exists() }
        ?.map { it.name }
        ?.sorted()
        ?: emptyList()

      val running = backgroundProcesses.entries
        .filter { it.value.isAlive }
        .map { it.key }
        .sorted()

      mapOf(
        "abi" to (Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown"),
        "hasProotBinary" to (prootFile != null),
        "prootPath" to prootFile?.absolutePath,
        "hasTermuxApp" to isPackageInstalled(context.packageManager, "com.termux"),
        "installedDistros" to installed,
        "runningServices" to running,
        "rootfsBaseDir" to baseDir.absolutePath,
      )
    }

    AsyncFunction("downloadAndExtractRootfs") { distroId: String, urlString: String ->
      val safeId = sanitizeDistroId(distroId)
      val targetDir = File(rootfsBaseDir(), safeId)
      val cacheDir = appContext.cacheDirectory
        ?: throw IllegalStateException("App cache directory unavailable.")
      val archiveFile = File(cacheDir, "$safeId-rootfs.tar.gz")

      emitProgress(safeId, "downloading", 0.0, "Downloading $safeId rootfs...")
      try {
        downloadWithRedirects(urlString, archiveFile) { progress ->
          emitProgress(safeId, "downloading", progress, "Downloading $safeId rootfs...")
        }

        emitProgress(safeId, "extracting", 0.9, "Extracting $safeId rootfs...")
        if (targetDir.exists()) {
          targetDir.deleteRecursively()
        }
        targetDir.mkdirs()

        extractTarGz(archiveFile, targetDir)
        ensureMinimalRootfsConfig(targetDir)
      } finally {
        if (archiveFile.exists()) {
          archiveFile.delete()
        }
      }

      emitProgress(safeId, "ready", 1.0, "$safeId rootfs ready.")
      targetDir.absolutePath
    }

    AsyncFunction("deleteRootfs") { distroId: String ->
      val safeId = sanitizeDistroId(distroId)
      val targetDir = File(rootfsBaseDir(), safeId)
      if (targetDir.exists()) {
        targetDir.deleteRecursively()
      }
    }

    AsyncFunction("repairRootfsConfig") { distroId: String ->
      val safeId = sanitizeDistroId(distroId)
      val targetDir = File(rootfsBaseDir(), safeId)
      if (!targetDir.exists() || !File(targetDir, "etc").exists()) {
        throw IllegalStateException("Rootfs '$safeId' is not installed yet.")
      }
      ensureMinimalRootfsConfig(targetDir)
      true
    }

    AsyncFunction("execCommand") { distroId: String, command: String ->
      val safeId = sanitizeDistroId(distroId)
      val processBuilder = buildProotProcessBuilder(safeId, command)
      val process = processBuilder.start()
      val outputBuffer = StringBuilder()
      process.inputStream.bufferedReader().use { reader ->
        var line = reader.readLine()
        while (line != null) {
          outputBuffer.append(line).append('\n')
          sendEvent("onRuntimeOutput", mapOf("distroId" to safeId, "line" to line))
          line = reader.readLine()
        }
      }
      val exitCode = process.waitFor()
      mapOf(
        "exitCode" to exitCode,
        "output" to outputBuffer.toString(),
      )
    }

    AsyncFunction("startBackgroundProcess") { distroId: String, serviceId: String, command: String ->
      val safeDistro = sanitizeDistroId(distroId)
      val safeService = sanitizeDistroId(serviceId)
      stopBackgroundProcessInternal(safeService)

      val process = buildProotProcessBuilder(safeDistro, command).start()
      backgroundProcesses[safeService] = process
      Thread({
        try {
          process.inputStream.bufferedReader().use { reader ->
            var line = reader.readLine()
            while (line != null) {
              sendEvent(
                "onRuntimeOutput",
                mapOf("distroId" to safeDistro, "serviceId" to safeService, "line" to "[$safeService] $line"),
              )
              line = reader.readLine()
            }
          }
          val exitCode = process.waitFor()
          sendEvent(
            "onRuntimeOutput",
            mapOf("distroId" to safeDistro, "serviceId" to safeService, "line" to "[$safeService] exited ($exitCode)"),
          )
        } catch (_: Exception) {
          // Process terminated.
        } finally {
          backgroundProcesses.remove(safeService, process)
        }
      }, "LocalLinuxService-$safeService").apply {
        isDaemon = true
        start()
      }
      true
    }

    AsyncFunction("stopBackgroundProcess") { serviceId: String ->
      stopBackgroundProcessInternal(sanitizeDistroId(serviceId))
    }

    AsyncFunction("listRunningProcesses") {
      backgroundProcesses.entries
        .filter { it.value.isAlive }
        .map { it.key }
        .sorted()
    }

    AsyncFunction("startTerminalSession") { sessionId: String, distroId: String, cwd: String?, initialCommand: String? ->
      val safeSession = sanitizeDistroId(sessionId)
      val safeDistro = sanitizeDistroId(distroId)
      stopTerminalSessionInternal(safeSession)

      val targetWorkdir = cwd?.trim()?.takeIf { it.startsWith("/") && !it.contains('\n') && !it.contains('\r') }
        ?: "/workspace"
      val process = buildProotProcessBuilder(
        safeId = safeDistro,
        command = null,
        workdir = targetWorkdir,
        interactive = true,
      ).start()

      val handle = TerminalHandle(process, process.outputStream)
      terminalSessions[safeSession] = handle

      if (!initialCommand.isNullOrBlank()) {
        synchronized(handle.stdin) {
          handle.stdin.write((initialCommand.trimEnd('\n') + "\n").toByteArray(Charsets.UTF_8))
          handle.stdin.flush()
        }
      }

      Thread({
        val buf = ByteArray(4096)
        try {
          val stream = process.inputStream
          while (true) {
            val n = stream.read(buf)
            if (n < 0) break
            if (n > 0) {
              val chunk = String(buf, 0, n, Charsets.UTF_8)
              sendEvent(
                "onTerminalData",
                mapOf(
                  "sessionId" to safeSession,
                  "distroId" to safeDistro,
                  "data" to chunk,
                  "exited" to false,
                ),
              )
            }
          }
          val exitCode = process.waitFor()
          sendEvent(
            "onTerminalData",
            mapOf(
              "sessionId" to safeSession,
              "distroId" to safeDistro,
              "data" to "\n[process exited ($exitCode)]\n",
              "exited" to true,
              "exitCode" to exitCode,
            ),
          )
        } catch (_: Exception) {
          // Session closed.
        } finally {
          terminalSessions.remove(safeSession, handle)
        }
      }, "LocalLinuxPty-$safeSession").apply {
        isDaemon = true
        start()
      }
      true
    }

    AsyncFunction("writeTerminalInput") { sessionId: String, data: String ->
      val safeSession = sanitizeDistroId(sessionId)
      val handle = terminalSessions[safeSession]
        ?: throw IllegalStateException("Terminal session '$safeSession' is not running.")
      synchronized(handle.stdin) {
        handle.stdin.write(data.toByteArray(Charsets.UTF_8))
        handle.stdin.flush()
      }
      true
    }

    AsyncFunction("closeTerminalSession") { sessionId: String ->
      stopTerminalSessionInternal(sanitizeDistroId(sessionId))
    }

    AsyncFunction("listTerminalSessions") {
      terminalSessions.entries
        .filter { it.value.process.isAlive }
        .map { it.key }
        .sorted()
    }

    AsyncFunction("listWorkspaceFolders") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable.")
      val workspaceRoot = File(context.filesDir, "nexora-ai/workspace").apply { mkdirs() }
      val folders = mutableListOf<String>()
      folders.add("/workspace")
      workspaceRoot.listFiles()
        ?.filter { it.isDirectory && it.name != ".git" && it.name != "node_modules" }
        ?.sortedBy { it.name.lowercase() }
        ?.forEach { dir ->
          folders.add("/workspace/${dir.name}")
          dir.listFiles()
            ?.filter { it.isDirectory && it.name != ".git" && it.name != "node_modules" }
            ?.sortedBy { it.name.lowercase() }
            ?.forEach { sub ->
              folders.add("/workspace/${dir.name}/${sub.name}")
            }
        }
      folders
    }

    AsyncFunction("runInTermux") { command: String, workdir: String?, background: Boolean? ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable.")
      if (!isPackageInstalled(context.packageManager, "com.termux")) {
        throw IllegalStateException("Termux (com.termux) is not installed on this device.")
      }

      val intent = Intent("com.termux.RUN_COMMAND").apply {
        component = ComponentName("com.termux", "com.termux.app.RunCommandService")
        putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
        putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-lc", command))
        if (!workdir.isNullOrBlank()) {
          putExtra("com.termux.RUN_COMMAND_WORKDIR", workdir)
        }
        putExtra("com.termux.RUN_COMMAND_BACKGROUND", background ?: false)
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      true
    }

    AsyncFunction("checkPort") { host: String, port: Int ->
      try {
        Socket().use { socket ->
          socket.connect(InetSocketAddress(host, port), 800)
          true
        }
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("exportWorkspaceBackup") {
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable.")
      val cacheDir = appContext.cacheDirectory ?: context.cacheDir
      val backupFile = File(cacheDir, "nexora-workspace-backup-${System.currentTimeMillis()}.zip")
      val workspaceRoot = File(context.filesDir, "nexora-ai/workspace").takeIf { it.exists() }
        ?: File(context.filesDir, "workspace").apply { mkdirs() }
      ZipOutputStream(BufferedOutputStream(FileOutputStream(backupFile), IO_BUFFER_BYTES)).use { zip ->
        writeDirToZip(workspaceRoot, workspaceRoot, zip)
      }
      backupFile.absolutePath
    }

    AsyncFunction("importWorkspaceBackup") { archivePath: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable.")
      val sourceFile = File(archivePath.removePrefix("file://"))
      if (!sourceFile.exists()) {
        throw IllegalStateException("Backup archive not found.")
      }
      val workspaceRoot = File(context.filesDir, "nexora-ai/workspace").apply { mkdirs() }
      val destCanonical = workspaceRoot.canonicalPath
      var restoredCount = 0
      ZipInputStream(BufferedInputStream(FileInputStream(sourceFile), IO_BUFFER_BYTES)).use { zip ->
        while (true) {
          val entry = zip.nextEntry ?: break
          val clean = entry.name.trimStart('/').replace('\\', '/')
          if (clean.isEmpty() || entry.isDirectory || isExcludedBackupPath(clean)) {
            zip.closeEntry()
            continue
          }
          val outFile = File(workspaceRoot, clean)
          val outCanonical = outFile.canonicalPath
          if (outCanonical.startsWith("$destCanonical${File.separator}")) {
            outFile.parentFile?.mkdirs()
            BufferedOutputStream(FileOutputStream(outFile), IO_BUFFER_BYTES).use { out ->
              val buf = ByteArray(IO_BUFFER_BYTES)
              while (true) {
                val n = zip.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
              }
            }
            restoredCount += 1
          }
          zip.closeEntry()
        }
      }
      restoredCount
    }
  }

  private fun rootfsBaseDir(): File {
    val context = appContext.reactContext
      ?: throw IllegalStateException("React context unavailable.")
    return File(context.filesDir, "linux-runtime").apply { mkdirs() }
  }

  private fun resolveProotBinary(): File? {
    val context = appContext.reactContext ?: return null
    val nativeDir = context.applicationInfo?.nativeLibraryDir ?: return null
    val candidate = File(nativeDir, "libproot.so")
    return if (candidate.exists() && candidate.canExecute()) candidate else null
  }

  private fun buildProotProcessBuilder(
    safeId: String,
    command: String?,
    workdir: String = "/workspace",
    interactive: Boolean = false,
  ): ProcessBuilder {
    val rootfs = File(rootfsBaseDir(), safeId)
    if (!rootfs.exists() || !File(rootfs, "etc").exists()) {
      throw IllegalStateException("Rootfs '$safeId' is not installed yet.")
    }

    val prootFile = resolveProotBinary()
      ?: throw IllegalStateException(
        "Bundled PRoot binary (libproot.so) is not present in this APK. Use Termux mode below."
      )

    val context = appContext.reactContext
      ?: throw IllegalStateException("React context unavailable.")
    val nativeDir = context.applicationInfo?.nativeLibraryDir ?: prootFile.parent
    val tmpDir = File(context.cacheDir, "proot-tmp").apply { mkdirs() }
    val workspaceDir = File(context.filesDir, "nexora-ai/workspace").apply { mkdirs() }

    val shellPath = when {
      File(rootfs, "bin/bash").exists() -> "/bin/bash"
      File(rootfs, "usr/bin/bash").exists() -> "/usr/bin/bash"
      else -> "/bin/sh"
    }

    val targetWorkdir = workdir.trim().takeIf { it.startsWith("/") } ?: "/workspace"
    val args = mutableListOf(
      prootFile.absolutePath,
      "--link2symlink",
      "--kill-on-exit",
      "-0",
      "-r",
      rootfs.absolutePath,
      "-b",
      "/dev",
      "-b",
      "/proc",
      "-b",
      "/sys",
      "-b",
      "${workspaceDir.absolutePath}:/workspace",
      "-w",
      if (interactive) targetWorkdir else "/root",
      shellPath,
    )
    if (interactive && command.isNullOrBlank()) {
      args.add("-il")
    } else {
      args.add("-lc")
      args.add(command ?: "exec $shellPath -i")
    }

    val processBuilder = ProcessBuilder(args)
    processBuilder.redirectErrorStream(true)
    val env = processBuilder.environment()
    env["PROOT_TMP_DIR"] = tmpDir.absolutePath
    env["LD_LIBRARY_PATH"] = nativeDir
    val loader = File(nativeDir, "libproot-loader.so")
    if (loader.exists()) {
      env["PROOT_LOADER"] = loader.absolutePath
    }
    val loader32 = File(nativeDir, "libproot-loader32.so")
    if (loader32.exists()) {
      env["PROOT_LOADER_32"] = loader32.absolutePath
    }
    env["HOME"] = "/root"
    env["TERM"] = "xterm-256color"
    env["PS1"] = "\\w \\$ "
    env["PATH"] = "/root/.local/bin:/root/.npm-global/bin:/root/.nexora-ai/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    env["LANG"] = "C.UTF-8"
    env["TMPDIR"] = "/tmp"
    env["SSL_CERT_FILE"] = "/etc/ssl/certs/ca-certificates.crt"
    env["NODE_EXTRA_CA_CERTS"] = "/etc/ssl/certs/ca-certificates.crt"
    env["GODEBUG"] = "netdns=go+cgo"
    ensureMinimalRootfsConfig(rootfs)
    return processBuilder
  }

  private fun stopTerminalSessionInternal(sessionId: String): Boolean {
    val handle = terminalSessions.remove(sessionId) ?: return false
    runCatching { handle.stdin.close() }
    if (handle.process.isAlive) {
      handle.process.destroy()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        handle.process.destroyForcibly()
      }
    }
    return true
  }

  private fun stopBackgroundProcessInternal(serviceId: String): Boolean {
    val existing = backgroundProcesses.remove(serviceId) ?: return false
    if (existing.isAlive) {
      existing.destroy()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        existing.destroyForcibly()
      }
    }
    return true
  }

  private fun stopAllBackgroundProcesses() {
    for (key in backgroundProcesses.keys.toList()) {
      stopBackgroundProcessInternal(key)
    }
    for (key in terminalSessions.keys.toList()) {
      stopTerminalSessionInternal(key)
    }
  }

  private fun isPackageInstalled(pm: PackageManager, packageName: String): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(packageName, 0)
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun sanitizeDistroId(raw: String): String {
    val clean = raw.trim().lowercase().replace(Regex("[^a-z0-9_-]"), "")
    require(clean.isNotEmpty()) { "Invalid distro identifier." }
    return clean
  }

  private fun emitProgress(distroId: String, stage: String, progress: Double, message: String) {
    sendEvent(
      "onRuntimeProgress",
      mapOf(
        "distroId" to distroId,
        "stage" to stage,
        "progress" to progress,
        "message" to message,
      ),
    )
  }

  private fun downloadWithRedirects(
    urlString: String,
    dest: File,
    onProgress: (Double) -> Unit,
  ) {
    var currentUrl = urlString
    var redirects = 0
    while (redirects < 5) {
      val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 20_000
        readTimeout = 60_000
        setRequestProperty("User-Agent", "NEXORA-AI-Android")
      }
      val code = conn.responseCode
      if (code in 300..399) {
        val next = conn.getHeaderField("Location")
        conn.disconnect()
        if (next.isNullOrBlank()) throw IllegalStateException("Redirect missing Location header.")
        currentUrl = URL(URL(currentUrl), next).toString()
        redirects += 1
        continue
      }
      if (code !in 200..299) {
        conn.disconnect()
        throw IllegalStateException("Download failed with HTTP $code.")
      }
      val total = conn.contentLengthLong
      val finalUrl = conn.url.toString()
      val acceptsRanges = conn.getHeaderField("Accept-Ranges")
        ?.contains("bytes", ignoreCase = true) == true
      if (acceptsRanges && total >= PARALLEL_DOWNLOAD_MIN_BYTES) {
        conn.disconnect()
        downloadParallelRanges(finalUrl, dest, total, onProgress)
        return
      }
      BufferedInputStream(conn.inputStream, IO_BUFFER_BYTES).use { input ->
        BufferedOutputStream(FileOutputStream(dest), IO_BUFFER_BYTES).use { out ->
          val buffer = ByteArray(IO_BUFFER_BYTES)
          var downloaded = 0L
          var lastReported = -1.0
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            out.write(buffer, 0, read)
            downloaded += read
            if (total > 0) {
              val ratio = (downloaded.toDouble() / total.toDouble()).coerceIn(0.0, 0.89)
              if (ratio - lastReported >= 0.02) {
                lastReported = ratio
                onProgress(ratio)
              }
            }
          }
          out.flush()
        }
      }
      conn.disconnect()
      return
    }
    throw IllegalStateException("Too many redirects while downloading rootfs.")
  }

  private fun downloadParallelRanges(
    urlString: String,
    dest: File,
    totalBytes: Long,
    onProgress: (Double) -> Unit,
  ) {
    val staging = File(dest.path + ".parallel")
    if (staging.exists()) {
      staging.delete()
    }
    var completed = false

    RandomAccessFile(staging, "rw").use { raf ->
      raf.setLength(totalBytes)
    }
    val downloaded = AtomicLong(0L)
    val lastReported = AtomicLong(-1L)
    val chunkSize = (totalBytes + PARALLEL_DOWNLOAD_THREADS - 1L) / PARALLEL_DOWNLOAD_THREADS
    val pool = Executors.newFixedThreadPool(PARALLEL_DOWNLOAD_THREADS)
    val futures = mutableListOf<Future<*>>()
    try {
      for (index in 0 until PARALLEL_DOWNLOAD_THREADS) {
        val start = index * chunkSize
        if (start >= totalBytes) break
        val end = minOf(totalBytes - 1L, (index + 1L) * chunkSize - 1L)
        futures += pool.submit {
          var currentUrl = urlString
          var conn: HttpURLConnection? = null
          var redirects = 0
          while (redirects < 5) {
            val candidate = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
              instanceFollowRedirects = false
              connectTimeout = 20_000
              readTimeout = 60_000
              setRequestProperty("User-Agent", "NEXORA-AI-Android")
              setRequestProperty("Accept-Encoding", "identity")
              setRequestProperty("Range", "bytes=$start-$end")
            }
            val code = candidate.responseCode
            if (code in 300..399) {
              val next = candidate.getHeaderField("Location")
              candidate.disconnect()
              if (next.isNullOrBlank()) throw IllegalStateException("Redirect missing Location header.")
              currentUrl = URL(URL(currentUrl), next).toString()
              redirects += 1
              continue
            }
            conn = candidate
            break
          }
          val activeConn = conn ?: throw IllegalStateException("Too many redirects while downloading chunk.")
          try {
            if (activeConn.responseCode != HttpURLConnection.HTTP_PARTIAL) {
              throw IllegalStateException("Range download failed with HTTP ${activeConn.responseCode}.")
            }
            BufferedInputStream(activeConn.inputStream, IO_BUFFER_BYTES).use { input ->
              RandomAccessFile(staging, "rw").use { raf ->
                raf.seek(start)
                val buffer = ByteArray(IO_BUFFER_BYTES)
                var remaining = end - start + 1L
                while (remaining > 0L) {
                  val toRead = minOf(buffer.size.toLong(), remaining).toInt()
                  val read = input.read(buffer, 0, toRead)
                  if (read < 0) break
                  raf.write(buffer, 0, read)
                  remaining -= read
                  val totalSoFar = downloaded.addAndGet(read.toLong())
                  val pct = ((totalSoFar * 89L) / totalBytes).coerceIn(0L, 89L)
                  val prev = lastReported.get()
                  if (pct - prev >= 2L && lastReported.compareAndSet(prev, pct)) {
                    onProgress(pct.toDouble() / 100.0)
                  }
                }
                if (remaining != 0L) {
                  throw IllegalStateException("Chunk ended early with $remaining bytes left.")
                }
              }
            }
          } finally {
            activeConn.disconnect()
          }
        }
      }
      for (future in futures) {
        future.get()
      }
      if (dest.exists()) {
        dest.delete()
      }
      if (!staging.renameTo(dest)) {
        staging.copyTo(dest, overwrite = true)
        staging.delete()
      }
      completed = true
    } finally {
      pool.shutdownNow()
      if (!completed && staging.exists()) {
        staging.delete()
      }
    }
  }

  private fun extractTarGz(archive: File, destDir: File) {
    val destCanonical = destDir.canonicalPath
    var nextLongName: String? = null
    var nextLongLink: String? = null
    GZIPInputStream(BufferedInputStream(archive.inputStream(), IO_BUFFER_BYTES), IO_BUFFER_BYTES).use { gz ->
      val header = ByteArray(512)
      while (true) {
        if (!readFully(gz, header)) break
        if (header.all { it.toInt() == 0 }) break

        val rawName = readTarString(header, 0, 100)
        val prefix = readTarString(header, 345, 155)
        val defaultName = if (prefix.isNotEmpty()) "$prefix/$rawName" else rawName
        val size = parseTarOctal(header, 124, 12)
        val mode = parseTarOctal(header, 100, 8).toInt()
        val typeFlag = header[156].toInt().toChar()

        if (typeFlag == 'L' || typeFlag == 'K' || typeFlag == 'x') {
          val payload = readExactBytes(gz, size)
          val remainder = (size % 512L).toInt()
          if (remainder > 0) skipExact(gz, (512 - remainder).toLong())
          val text = String(payload, Charsets.UTF_8).trimEnd('\u0000', '\n', '\r')
          when (typeFlag) {
            'L' -> nextLongName = text
            'K' -> nextLongLink = text
            'x' -> {
              val pax = parsePaxHeaders(payload)
              pax["path"]?.let { nextLongName = it }
              pax["linkpath"]?.let { nextLongLink = it }
            }
          }
          continue
        }

        val fullName = nextLongName ?: defaultName
        val linkTarget = nextLongLink ?: readTarString(header, 157, 100)
        nextLongName = null
        nextLongLink = null

        val cleanRelative = fullName.trimStart('/').removePrefix("./")
        val target = File(destDir, cleanRelative)
        val targetCanonical = target.canonicalPath
        val withinTarget = targetCanonical == destCanonical ||
          targetCanonical.startsWith("$destCanonical${File.separator}")

        if (withinTarget && cleanRelative.isNotEmpty()) {
          when (typeFlag) {
            '5' -> {
              target.mkdirs()
              runCatching { Os.chmod(target.absolutePath, (mode and 0b111_111_111) or 0b111_000_000) }
            }
            '1' -> {
              val cleanLink = linkTarget.trimStart('/').removePrefix("./")
              val linkSource = File(destDir, cleanLink)
              val linkCanonical = linkSource.canonicalPath
              val linkWithin = linkCanonical == destCanonical ||
                linkCanonical.startsWith("$destCanonical${File.separator}")
              if (linkWithin && cleanLink.isNotEmpty() && linkSource.exists()) {
                target.parentFile?.mkdirs()
                if (target.exists()) target.delete()
                val linked = runCatching {
                  Os.link(linkSource.absolutePath, target.absolutePath)
                }.isSuccess
                if (!linked) {
                  runCatching { linkSource.copyTo(target, overwrite = true) }
                    .onFailure {
                      runCatching { Os.symlink(linkSource.absolutePath, target.absolutePath) }
                    }
                }
              }
            }
            '2' -> {
              target.parentFile?.mkdirs()
              if (target.exists()) target.delete()
              try {
                Os.symlink(linkTarget, target.absolutePath)
              } catch (_: Exception) {
                // Ignore unsupported symlinks on restrictive filesystems.
              }
            }
            '0', '\u0000' -> {
              target.parentFile?.mkdirs()
              if (target.exists()) target.delete()
              BufferedOutputStream(FileOutputStream(target), IO_BUFFER_BYTES).use { out ->
                copyExact(gz, out, size)
                out.flush()
              }
              val permBits = mode and 0b111_111_111
              if (permBits != 0) {
                runCatching { Os.chmod(target.absolutePath, permBits or 0b110_000_000) }
                  .onFailure {
                    if ((mode and 0b001001001) != 0) {
                      target.setExecutable(true, false)
                    }
                  }
              } else if ((mode and 0b001001001) != 0) {
                target.setExecutable(true, false)
              }
            }
            else -> skipExact(gz, size)
          }
        } else {
          skipExact(gz, size)
        }

        val remainder = (size % 512L).toInt()
        if (remainder > 0) {
          skipExact(gz, (512 - remainder).toLong())
        }
      }
    }
  }

  private fun readExactBytes(input: InputStream, size: Long): ByteArray {
    if (size <= 0L) return ByteArray(0)
    val capped = minOf(size, 256L * 1024L).toInt()
    val out = ByteArrayOutputStream(capped)
    copyExact(input, out, size)
    return out.toByteArray()
  }

  private fun parsePaxHeaders(payload: ByteArray): Map<String, String> {
    val result = mutableMapOf<String, String>()
    val text = String(payload, Charsets.UTF_8)
    for (line in text.split('\n')) {
      val spaceIdx = line.indexOf(' ')
      if (spaceIdx <= 0 || spaceIdx >= line.length - 1) continue
      val kv = line.substring(spaceIdx + 1)
      val eqIdx = kv.indexOf('=')
      if (eqIdx <= 0) continue
      result[kv.substring(0, eqIdx)] = kv.substring(eqIdx + 1)
    }
    return result
  }

  private fun resolveAndroidDnsServers(context: Context?): List<String> {
    val discovered = mutableListOf<String>()
    if (context != null) {
      runCatching {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val lp = cm?.getLinkProperties(cm.activeNetwork)
        lp?.dnsServers.orEmpty().forEach { addr ->
          val host = addr.hostAddress?.substringBefore('%')?.trim()
          if (!host.isNullOrEmpty() && !host.startsWith("fe80", ignoreCase = true)) {
            discovered.add(host)
          }
        }
      }
    }
    return (discovered.distinct().take(2) + listOf("1.1.1.1", "8.8.8.8"))
      .distinct()
      .take(3)
  }

  private fun preResolveHostEntries(hosts: List<String>): List<String> {
    val pool = Executors.newFixedThreadPool(minOf(hosts.size.coerceAtLeast(1), 6))
    return try {
      val futures = hosts.map { host ->
        host to pool.submit<String?> {
          runCatching {
            val all = InetAddress.getAllByName(host)
            val chosen = all.firstOrNull { it is Inet4Address } ?: all.firstOrNull()
            chosen?.hostAddress?.substringBefore('%')
          }.getOrNull()
        }
      }
      val deadlineMs = System.currentTimeMillis() + 2500L
      val entries = mutableListOf<String>()
      for ((host, future) in futures) {
        val remaining = (deadlineMs - System.currentTimeMillis()).coerceAtLeast(50L)
        val ip = runCatching { future.get(remaining, TimeUnit.MILLISECONDS) }.getOrNull()
        if (!ip.isNullOrBlank()) {
          entries.add("$ip $host")
        }
      }
      entries
    } finally {
      pool.shutdownNow()
    }
  }

  private fun writePlainRootfsFile(file: File, content: String) {
    file.parentFile?.mkdirs()
    // Remove dangling symlinks from rootfs tarballs before writing plain config files.
    if (file.exists() || runCatching { Os.lstat(file.absolutePath) }.isSuccess) {
      file.delete()
    }
    file.writeText(content)
    file.setReadable(true, false)
  }

  private fun ensureMinimalRootfsConfig(rootfs: File) {
    val context = appContext.reactContext
    File(rootfs, "root").mkdirs()
    File(rootfs, "root/.local/bin").mkdirs()
    val tmp = File(rootfs, "tmp").apply { mkdirs() }
    val varTmp = File(rootfs, "var/tmp").apply { mkdirs() }
    runCatching { Os.chmod(tmp.absolutePath, 0b1_111_111_111) }
      .onFailure {
        tmp.setReadable(true, false)
        tmp.setWritable(true, false)
        tmp.setExecutable(true, false)
      }
    runCatching { Os.chmod(varTmp.absolutePath, 0b1_111_111_111) }
      .onFailure {
        varTmp.setReadable(true, false)
        varTmp.setWritable(true, false)
        varTmp.setExecutable(true, false)
      }

    val etcDir = File(rootfs, "etc").apply { mkdirs() }
    File(rootfs, "var/lib/apt/lists/partial").mkdirs()
    File(rootfs, "var/cache/apt/archives/partial").mkdirs()

    // Ubuntu 24.04 apt sandboxes HTTP downloads as `_apt`, which fails under unprivileged PRoot.
    val aptSandboxConf = File(etcDir, "apt/apt.conf.d/01-nexora-proot")
    writePlainRootfsFile(
      aptSandboxConf,
      "APT::Sandbox::User \"root\";\nAcquire::Retries \"3\";\nAcquire::http::Timeout \"20\";\nAcquire::https::Timeout \"20\";\n",
    )

    val nsswitch = File(etcDir, "nsswitch.conf")
    writePlainRootfsFile(
      nsswitch,
      "hosts: files dns\nnetworks: files\nprotocols: files\nservices: files\n",
    )

    val dnsServers = resolveAndroidDnsServers(context)
    val resolvContent = buildString {
      dnsServers.forEach { append("nameserver ").append(it).append('\n') }
      append("options timeout:2 attempts:2\n")
    }
    writePlainRootfsFile(File(etcDir, "resolv.conf"), resolvContent)

    val hostsFile = File(etcDir, "hosts")
    val resolvedEntries = preResolveHostEntries(
      listOf(
        "ports.ubuntu.com",
        "security.ubuntu.com",
        "archive.ubuntu.com",
        "cdimage.ubuntu.com",
        "nodejs.org",
        "registry.npmjs.org",
        "github.com",
        "raw.githubusercontent.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "fl.us.mirror.archlinuxarm.org",
        "de3.mirror.archlinuxarm.org",
        "os.archlinuxarm.org",
      ),
    )
    val beginMarker = "# BEGIN NEXORA ANDROID DNS"
    val endMarker = "# END NEXORA ANDROID DNS"
    val existingHosts = if (hostsFile.exists() && hostsFile.isFile) {
      hostsFile.readText()
    } else {
      "127.0.0.1 localhost\n::1 localhost ip6-localhost ip6-loopback\n"
    }
    val preserved = existingHosts
      .replace(Regex("(?s)\\n?$beginMarker.*?$endMarker\\n?"), "\n")
      .trimEnd()
      .ifBlank { "127.0.0.1 localhost\n::1 localhost ip6-localhost ip6-loopback" }
    val hostsContent = buildString {
      append(preserved).append('\n')
      if (resolvedEntries.isNotEmpty()) {
        append(beginMarker).append('\n')
        resolvedEntries.forEach { append(it).append('\n') }
        append(endMarker).append('\n')
      }
    }
    writePlainRootfsFile(hostsFile, hostsContent)

    val caBundle = File(etcDir, "ssl/certs/ca-certificates.crt")
    if (!caBundle.exists() || caBundle.length() == 0L) {
      runCatching { exportAndroidCaBundle(caBundle) }
    }
  }

  private fun exportAndroidCaBundle(dest: File) {
    dest.parentFile?.mkdirs()
    val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    tmf.init(null as KeyStore?)
    val x509 = tmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull() ?: return
    val pem = StringBuilder()
    for (cert in x509.acceptedIssuers) {
      val b64 = Base64.encodeToString(cert.encoded, Base64.NO_WRAP)
      pem.append("-----BEGIN CERTIFICATE-----\n")
      var offset = 0
      while (offset < b64.length) {
        val end = minOf(offset + 64, b64.length)
        pem.append(b64, offset, end).append('\n')
        offset = end
      }
      pem.append("-----END CERTIFICATE-----\n")
    }
    if (pem.isNotEmpty()) {
      dest.writeText(pem.toString())
    }
  }

  private fun isExcludedBackupPath(relativePath: String): Boolean {
    val parts = relativePath.split('/')
    return parts.any { part ->
      part == ".git" ||
        part == "node_modules" ||
        part == "antigem" ||
        part == ".expo" ||
        part.startsWith(".env")
    }
  }

  private fun writeDirToZip(root: File, current: File, zip: ZipOutputStream) {
    val children = current.listFiles() ?: return
    for (child in children) {
      val rel = child.relativeTo(root).path.replace('\\', '/')
      if (isExcludedBackupPath(rel)) continue
      if (child.isDirectory) {
        writeDirToZip(root, child, zip)
      } else if (child.isFile) {
        zip.putNextEntry(ZipEntry(rel))
        BufferedInputStream(FileInputStream(child), IO_BUFFER_BYTES).use { input ->
          val buf = ByteArray(IO_BUFFER_BYTES)
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            zip.write(buf, 0, n)
          }
        }
        zip.closeEntry()
      }
    }
  }

  private fun readFully(input: InputStream, buf: ByteArray): Boolean {
    var offset = 0
    while (offset < buf.size) {
      val n = input.read(buf, offset, buf.size - offset)
      if (n < 0) return offset > 0
      offset += n
    }
    return true
  }

  private fun copyExact(input: InputStream, out: OutputStream, size: Long) {
    val buf = ByteArray(IO_BUFFER_BYTES)
    var remaining = size
    while (remaining > 0) {
      val toRead = minOf(buf.size.toLong(), remaining).toInt()
      val n = input.read(buf, 0, toRead)
      if (n <= 0) break
      out.write(buf, 0, n)
      remaining -= n
    }
  }

  private fun skipExact(input: InputStream, size: Long) {
    val buf = ByteArray(64 * 1024)
    var remaining = size
    while (remaining > 0) {
      val toRead = minOf(buf.size.toLong(), remaining).toInt()
      val n = input.read(buf, 0, toRead)
      if (n <= 0) break
      remaining -= n
    }
  }

  private fun readTarString(buf: ByteArray, offset: Int, length: Int): String {
    var end = offset
    val max = minOf(buf.size, offset + length)
    while (end < max && buf[end].toInt() != 0) end++
    return String(buf, offset, end - offset, Charsets.UTF_8).trim()
  }

  private fun parseTarOctal(buf: ByteArray, offset: Int, length: Int): Long {
    val text = readTarString(buf, offset, length).trim()
    if (text.isEmpty()) return 0L
    return text.toLongOrNull(8) ?: 0L
  }
}
