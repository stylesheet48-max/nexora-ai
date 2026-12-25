package expo.modules.persistentmodeldownload

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext

class ModelDownloadWorker(
  appContext: Context,
  workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {
  override suspend fun doWork(): Result {
    val modelId = inputData.getString(KEY_MODEL_ID) ?: return failure("Missing model ID")
    val url = inputData.getString(KEY_URL) ?: return failure("Missing download URL")
    // Voice models publish no hash; an empty value keeps the size check only.
    val sha256 = inputData.getString(KEY_SHA256).orEmpty()
    val expectedBytes = inputData.getLong(KEY_EXPECTED_BYTES, 0L)
    val label = inputData.getString(KEY_LABEL) ?: modelId
    val relativePath =
      inputData.getString(KEY_RELATIVE_PATH) ?: defaultTargetPath(modelId)

    ensureNotificationChannel(applicationContext)
    setForeground(createForegroundInfo(modelId, label, 0L, expectedBytes))

    return withContext(Dispatchers.IO) {
      try {
        val target = targetFile(applicationContext, relativePath)
        val partial = partialFile(applicationContext, relativePath)
        target.parentFile?.mkdirs()

        if (target.exists()) {
          val existingBytes = target.length()
          if (expectedBytes <= 0 || existingBytes == expectedBytes) {
            return@withContext success(existingBytes, existingBytes)
          }
          // Stale file from a previous catalog revision: replace it.
          target.delete()
        }

        val staging = File(partial.path + ".parallel")
        if (staging.exists()) {
          staging.delete()
        }

        if (expectedBytes > 0 && partial.length() > expectedBytes) {
          partial.delete()
        }

        if (
          partial.exists() &&
          expectedBytes > 0 &&
          partial.length() == expectedBytes
        ) {
          if (sha256.isNotBlank() && verifySha256(partial, sha256)) {
            moveCompletedFile(partial, target)
            return@withContext success(target.length(), target.length())
          }
          // Discard unverified or hash-mismatched full-size partial files so
          // retries never send Range: bytes=<expectedBytes>- (HTTP 416) or
          // promote an incomplete pre-allocated file when sha256 is empty.
          partial.delete()
        }

        var bytesDownloaded = partial.takeIf { it.exists() }?.length() ?: 0L
        reportProgress(modelId, label, bytesDownloaded, expectedBytes)

        val connection = openConnectionFollowingRedirects(url, bytesDownloaded)
        val finalUrl = connection.url.toString()
        val resumeAt = bytesDownloaded
        val append = resumeAt > 0 && connection.responseCode == HttpURLConnection.HTTP_PARTIAL
        if (!append) {
          bytesDownloaded = 0L
        }

        // The catalog's expectedBytes is only a hint: upstream files are
        // occasionally re-published under the same URL, and a stale catalog
        // value would otherwise freeze progress at a bogus percentage and fail
        // an otherwise healthy download. Trust the server's Content-Length
        // when it is available and let the SHA-256 check remain authoritative.
        val contentLength = connection.contentLengthLong
        val totalBytes = when {
          contentLength > 0 && append -> resumeAt + contentLength
          contentLength > 0 -> contentLength
          else -> expectedBytes
        }
        val acceptsRanges = connection.getHeaderField("Accept-Ranges")
          ?.contains("bytes", ignoreCase = true) == true
        reportProgress(modelId, label, bytesDownloaded, totalBytes)

        val canUseParallelRanges = !append &&
          resumeAt == 0L &&
          acceptsRanges &&
          totalBytes >= PARALLEL_MIN_BYTES

        if (canUseParallelRanges) {
          connection.disconnect()
          downloadParallelRanges(
            url = finalUrl,
            partial = partial,
            totalBytes = totalBytes,
          ) { downloaded ->
            bytesDownloaded = downloaded
            reportProgress(modelId, label, downloaded, totalBytes)
          }
          bytesDownloaded = partial.length()
        } else {
          BufferedInputStream(connection.inputStream, STREAM_BUFFER_BYTES).use { input ->
            BufferedOutputStream(FileOutputStream(partial, append), STREAM_BUFFER_BYTES).use { output ->
              val buffer = ByteArray(STREAM_BUFFER_BYTES)
              var lastReportedAt = 0L
              var lastReportedBytes = bytesDownloaded

              while (true) {
                coroutineContext.ensureActive()
                val read = input.read(buffer)
                if (read == -1) break

                output.write(buffer, 0, read)
                bytesDownloaded += read

                val now = System.currentTimeMillis()
                val enoughTimePassed = now - lastReportedAt >= PROGRESS_INTERVAL_MS
                val enoughBytesPassed =
                  bytesDownloaded - lastReportedBytes >= PROGRESS_INTERVAL_BYTES
                if (enoughTimePassed || enoughBytesPassed) {
                  reportProgress(modelId, label, bytesDownloaded, totalBytes)
                  lastReportedAt = now
                  lastReportedBytes = bytesDownloaded
                }
              }
              output.flush()
            }
          }
          connection.disconnect()
        }

        reportProgress(modelId, label, bytesDownloaded, totalBytes)

        if (totalBytes > 0 && bytesDownloaded != totalBytes) {
          throw IOException(
            "Downloaded $bytesDownloaded bytes, expected $totalBytes bytes",
          )
        }
        if (!verifySha256(partial, sha256)) {
          partial.delete()
          return@withContext failure("Downloaded model failed its integrity check")
        }

        moveCompletedFile(partial, target)
        success(target.length(), totalBytes)
      } catch (error: CancellationException) {
        throw error
      } catch (error: IOException) {
        if (runAttemptCount < MAX_RETRY_COUNT) {
          Result.retry()
        } else {
          failure(error.message ?: "Network download failed")
        }
      } catch (error: Exception) {
        failure(error.message ?: "Model download failed")
      }
    }
  }

  private suspend fun reportProgress(
    modelId: String,
    label: String,
    bytesDownloaded: Long,
    totalBytes: Long,
  ) {
    val data = workDataOf(
      KEY_BYTES_DOWNLOADED to bytesDownloaded,
      KEY_TOTAL_BYTES to totalBytes,
    )
    setProgress(data)
    // Let WorkManager own the notification. Posting it directly as well can
    // resurrect it after WorkManager has removed the foreground notification,
    // leaving a non-dismissible "Downloading..." entry behind.
    setForeground(createForegroundInfo(modelId, label, bytesDownloaded, totalBytes))
  }

  private fun createForegroundInfo(
    modelId: String,
    label: String,
    bytesDownloaded: Long,
    totalBytes: Long,
  ): ForegroundInfo {
    val notification = createNotification(modelId, label, bytesDownloaded, totalBytes)
    val notificationId = notificationId(modelId)

    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ForegroundInfo(
        notificationId,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
      )
    } else {
      ForegroundInfo(notificationId, notification)
    }
  }

  private fun createNotification(
    modelId: String,
    label: String,
    bytesDownloaded: Long,
    totalBytes: Long,
  ): android.app.Notification {
    val progress = if (totalBytes > 0) {
      ((bytesDownloaded * 100L) / totalBytes).toInt().coerceIn(0, 100)
    } else {
      0
    }
    val cancelIntent = WorkManager.getInstance(applicationContext)
      .createCancelPendingIntent(id)
    val launchIntent = applicationContext.packageManager
      .getLaunchIntentForPackage(applicationContext.packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        applicationContext,
        notificationId(modelId),
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    return NotificationCompat.Builder(applicationContext, CHANNEL_ID)
      .setSmallIcon(applicationContext.applicationInfo.icon)
      .setContentTitle("Downloading $label")
      .setContentText(
        if (totalBytes > 0) {
          "$progress% · ${formatBytes(bytesDownloaded)} of ${formatBytes(totalBytes)}"
        } else {
          formatBytes(bytesDownloaded)
        },
      )
      .setContentIntent(contentIntent)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setSilent(true)
      .setProgress(100, progress, totalBytes <= 0)
      .addAction(
        android.R.drawable.ic_menu_close_clear_cancel,
        "Cancel",
        cancelIntent,
      )
      .build()
  }

  private fun success(bytesDownloaded: Long, totalBytes: Long): Result {
    clearNotification()
    return Result.success(
      workDataOf(
        KEY_BYTES_DOWNLOADED to bytesDownloaded,
        KEY_TOTAL_BYTES to totalBytes,
      ),
    )
  }

  private fun failure(message: String): Result {
    clearNotification()
    return Result.failure(workDataOf(KEY_ERROR to message))
  }

  private fun clearNotification() {
    val modelId = inputData.getString(KEY_MODEL_ID) ?: return
    NotificationManagerCompat.from(applicationContext)
      .cancel(notificationId(modelId))
  }

  private suspend fun downloadParallelRanges(
    url: String,
    partial: File,
    totalBytes: Long,
    onProgress: suspend (Long) -> Unit,
  ) {
    // Stage parallel chunks in a dedicated file so an interrupted or killed
    // attempt never leaves a full-size pre-allocated `.tmp` that looks complete.
    val staging = File(partial.path + ".parallel")
    if (staging.exists()) {
      staging.delete()
    }
    var completed = false

    RandomAccessFile(staging, "rw").use { raf ->
      raf.setLength(totalBytes)
    }

    val downloadedCounter = AtomicLong(0L)
    val chunkSize = (totalBytes + PARALLEL_CONNECTIONS - 1L) / PARALLEL_CONNECTIONS

    coroutineScope {
      val reporter = async(Dispatchers.IO) {
        var lastReported = 0L
        while (isActive) {
          delay(PROGRESS_INTERVAL_MS)
          val current = downloadedCounter.get()
          if (current != lastReported) {
            lastReported = current
            onProgress(current.coerceAtMost(totalBytes))
          }
        }
      }

      try {
        val jobs = (0 until PARALLEL_CONNECTIONS).mapNotNull { index ->
          val start = index * chunkSize
          if (start >= totalBytes) return@mapNotNull null
          val end = minOf(totalBytes - 1L, (index + 1L) * chunkSize - 1L)
          async(Dispatchers.IO) {
            val conn = openRangeConnection(url, start, end)
            try {
              if (conn.responseCode != HttpURLConnection.HTTP_PARTIAL) {
                throw IOException("Range request returned HTTP ${conn.responseCode}")
              }
              BufferedInputStream(conn.inputStream, STREAM_BUFFER_BYTES).use { input ->
                RandomAccessFile(staging, "rw").use { raf ->
                  raf.seek(start)
                  val buffer = ByteArray(STREAM_BUFFER_BYTES)
                  var remaining = end - start + 1L
                  while (remaining > 0L) {
                    coroutineContext.ensureActive()
                    val toRead = minOf(buffer.size.toLong(), remaining).toInt()
                    val read = input.read(buffer, 0, toRead)
                    if (read == -1) break
                    raf.write(buffer, 0, read)
                    remaining -= read
                    downloadedCounter.addAndGet(read.toLong())
                  }
                  if (remaining != 0L) {
                    throw IOException("Chunk $index ended early with $remaining bytes left")
                  }
                }
              }
            } finally {
              conn.disconnect()
            }
          }
        }
        jobs.awaitAll()
        moveCompletedFile(staging, partial)
        completed = true
      } finally {
        reporter.cancel()
        if (!completed && staging.exists()) {
          staging.delete()
        }
      }
    }
  }

  private fun openRangeConnection(
    initialUrl: String,
    start: Long,
    end: Long,
  ): HttpURLConnection {
    var currentUrl = initialUrl
    repeat(MAX_REDIRECTS + 1) {
      val connection = URL(currentUrl).openConnection() as HttpURLConnection
      connection.connectTimeout = CONNECTION_TIMEOUT_MS
      connection.readTimeout = READ_TIMEOUT_MS
      connection.instanceFollowRedirects = false
      connection.setRequestProperty("Accept-Encoding", "identity")
      connection.setRequestProperty("Range", "bytes=$start-$end")
      connection.connect()
      when (connection.responseCode) {
        HttpURLConnection.HTTP_PARTIAL,
        HttpURLConnection.HTTP_OK -> return connection
        HttpURLConnection.HTTP_MOVED_PERM,
        HttpURLConnection.HTTP_MOVED_TEMP,
        HttpURLConnection.HTTP_SEE_OTHER,
        307,
        308 -> {
          val location = connection.getHeaderField("Location")
            ?: throw IOException("Redirect response had no Location header")
          connection.disconnect()
          currentUrl = URL(URL(currentUrl), location).toString()
        }
        else -> {
          val code = connection.responseCode
          val message = connection.responseMessage
          connection.disconnect()
          throw IOException("HTTP $code: $message")
        }
      }
    }
    throw IOException("Too many redirects")
  }

  private fun openConnectionFollowingRedirects(
    initialUrl: String,
    resumeAt: Long,
  ): HttpURLConnection {
    var currentUrl = initialUrl
    repeat(MAX_REDIRECTS + 1) {
      val connection = URL(currentUrl).openConnection() as HttpURLConnection
      connection.connectTimeout = CONNECTION_TIMEOUT_MS
      connection.readTimeout = READ_TIMEOUT_MS
      connection.instanceFollowRedirects = false
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (resumeAt > 0) {
        connection.setRequestProperty("Range", "bytes=$resumeAt-")
      }
      connection.connect()

      when (connection.responseCode) {
        HttpURLConnection.HTTP_OK,
        HttpURLConnection.HTTP_PARTIAL -> return connection

        HttpURLConnection.HTTP_MOVED_PERM,
        HttpURLConnection.HTTP_MOVED_TEMP,
        HttpURLConnection.HTTP_SEE_OTHER,
        307,
        308 -> {
          val location = connection.getHeaderField("Location")
            ?: throw IOException("Redirect response had no Location header")
          connection.disconnect()
          currentUrl = URL(URL(currentUrl), location).toString()
        }

        else -> {
          val code = connection.responseCode
          val message = connection.responseMessage
          connection.disconnect()
          throw IOException("HTTP $code: $message")
        }
      }
    }
    throw IOException("Too many redirects")
  }

  private fun verifySha256(file: File, expected: String): Boolean {
    if (expected.isBlank()) return true

    val digest = MessageDigest.getInstance("SHA-256")
    BufferedInputStream(FileInputStream(file), STREAM_BUFFER_BYTES).use { input ->
      val buffer = ByteArray(STREAM_BUFFER_BYTES)
      while (true) {
        val read = input.read(buffer)
        if (read == -1) break
        digest.update(buffer, 0, read)
      }
    }
    val actual = digest.digest().joinToString("") { "%02x".format(it) }
    return actual.equals(expected, ignoreCase = true)
  }

  private fun moveCompletedFile(partial: File, target: File) {
    try {
      Files.move(
        partial.toPath(),
        target.toPath(),
        StandardCopyOption.ATOMIC_MOVE,
        StandardCopyOption.REPLACE_EXISTING,
      )
    } catch (_: Exception) {
      Files.move(
        partial.toPath(),
        target.toPath(),
        StandardCopyOption.REPLACE_EXISTING,
      )
    }
  }

  private fun formatBytes(bytes: Long): String {
    val gibibytes = bytes.toDouble() / (1024.0 * 1024.0 * 1024.0)
    return if (gibibytes >= 1.0) {
      String.format("%.1f GB", gibibytes)
    } else {
      String.format("%.0f MB", bytes.toDouble() / (1024.0 * 1024.0))
    }
  }

  companion object {
    const val KEY_MODEL_ID = "modelId"
    const val KEY_URL = "url"
    const val KEY_SHA256 = "sha256"
    const val KEY_EXPECTED_BYTES = "expectedBytes"
    const val KEY_LABEL = "label"
    const val KEY_RELATIVE_PATH = "relativePath"
    const val KEY_BYTES_DOWNLOADED = "bytesDownloaded"
    const val KEY_TOTAL_BYTES = "totalBytes"
    const val KEY_ERROR = "error"
    const val TAG_MODEL_DOWNLOAD = "persistent-model-download"

    private const val CHANNEL_ID = "model-downloads"
    private const val MAX_REDIRECTS = 8
    private const val MAX_RETRY_COUNT = 5
    private const val CONNECTION_TIMEOUT_MS = 30_000
    private const val READ_TIMEOUT_MS = 60_000
    private const val PROGRESS_INTERVAL_MS = 500L
    private const val PROGRESS_INTERVAL_BYTES = 1_048_576L
    private const val STREAM_BUFFER_BYTES = 256 * 1024
    private const val PARALLEL_CONNECTIONS = 4
    private const val PARALLEL_MIN_BYTES = 8L * 1024L * 1024L
    private const val NOTIFICATION_ID_BASE = 24_000

    fun uniqueWorkName(modelId: String) = "model-download-$modelId"

    /** Default layout for on-device LiteRT models. */
    fun defaultTargetPath(modelId: String) = "models/$modelId.litertlm"

    fun targetFile(context: Context, relativePath: String): File {
      val root = context.filesDir.canonicalFile
      val file = File(root, relativePath).canonicalFile
      require(file.path.startsWith(root.path + File.separator)) {
        "Invalid download path"
      }
      return file
    }

    fun partialFile(context: Context, relativePath: String) =
      File(targetFile(context, relativePath).path + ".tmp")

    fun notificationId(value: String) =
      NOTIFICATION_ID_BASE + (value.hashCode() and 0x0FFF)

    fun ensureNotificationChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

      val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Downloads",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Progress for model and voice downloads"
        setSound(null, null)
        enableVibration(false)
      }
      manager.createNotificationChannel(channel)
    }
  }
}
