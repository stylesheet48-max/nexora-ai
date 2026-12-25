package expo.modules.locallinuxruntime

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.system.Os
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicLong
import java.util.zip.GZIPInputStream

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
  private val backgroundProcesses = ConcurrentHashMap<String, Process>()

  override fun definition() = ModuleDefinition {
    Name("LocalLinuxRuntime")

    Events("onRuntimeOutput", "onRuntimeProgress")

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
      downloadWithRedirects(urlString, archiveFile) { progress ->
        emitProgress(safeId, "downloading", progress, "Downloading $safeId rootfs...")
      }

      emitProgress(safeId, "extracting", 0.9, "Extracting $safeId rootfs...")
      if (targetDir.exists()) {
        targetDir.deleteRecursively()
      }
      targetDir.mkdirs()

      extractTarGz(archiveFile, targetDir)
      archiveFile.delete()
      ensureMinimalRootfsConfig(targetDir)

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

  private fun buildProotProcessBuilder(safeId: String, command: String): ProcessBuilder {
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
    val workspaceDir = File(context.filesDir, "workspace").apply { mkdirs() }

    val shellPath = when {
      File(rootfs, "bin/bash").exists() -> "/bin/bash"
      File(rootfs, "usr/bin/bash").exists() -> "/usr/bin/bash"
      else -> "/bin/sh"
    }

    val processBuilder = ProcessBuilder(
      prootFile.absolutePath,
      "--link2symlink",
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
      "/root",
      shellPath,
      "-lc",
      command,
    )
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
    env["PATH"] = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    env["LANG"] = "C.UTF-8"
    return processBuilder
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
        setRequestProperty("User-Agent", "NEXORA-AI/3.2.1")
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
    RandomAccessFile(dest, "rw").use { raf ->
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
              setRequestProperty("User-Agent", "NEXORA-AI/3.2.1")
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
              RandomAccessFile(dest, "rw").use { raf ->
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
    } finally {
      pool.shutdownNow()
    }
  }

  private fun extractTarGz(archive: File, destDir: File) {
    val destCanonical = destDir.canonicalPath
    GZIPInputStream(BufferedInputStream(archive.inputStream(), IO_BUFFER_BYTES), IO_BUFFER_BYTES).use { gz ->
      val header = ByteArray(512)
      while (true) {
        if (!readFully(gz, header)) break
        if (header.all { it.toInt() == 0 }) break

        val rawName = readTarString(header, 0, 100)
        val prefix = readTarString(header, 345, 155)
        val fullName = if (prefix.isNotEmpty()) "$prefix/$rawName" else rawName
        val size = parseTarOctal(header, 124, 12)
        val mode = parseTarOctal(header, 100, 8).toInt()
        val typeFlag = header[156].toInt().toChar()

        val cleanRelative = fullName.trimStart('/').removePrefix("./")
        val target = File(destDir, cleanRelative)
        val targetCanonical = target.canonicalPath
        val withinTarget = targetCanonical == destCanonical ||
          targetCanonical.startsWith("$destCanonical${File.separator}")

        if (withinTarget && cleanRelative.isNotEmpty()) {
          when (typeFlag) {
            '5' -> target.mkdirs()
            '2' -> {
              val linkTarget = readTarString(header, 157, 100)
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
              BufferedOutputStream(FileOutputStream(target), IO_BUFFER_BYTES).use { out ->
                copyExact(gz, out, size)
                out.flush()
              }
              if ((mode and 0b001001001) != 0) {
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

  private fun ensureMinimalRootfsConfig(rootfs: File) {
    File(rootfs, "root").mkdirs()
    val etcDir = File(rootfs, "etc").apply { mkdirs() }
    val resolv = File(etcDir, "resolv.conf")
    if (!resolv.exists()) {
      resolv.writeText("nameserver 8.8.8.8\nnameserver 1.1.1.1\n")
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
