package expo.modules.liveaudioplayback

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Low-latency streaming PCM16 audio player for live voice calls.
 *
 * Writes incoming base64-encoded PCM16 chunks onto a dedicated Android
 * `AudioTrack` (`MODE_STREAM`) with `USAGE_VOICE_COMMUNICATION` so hardware
 * echo cancellation works alongside microphone capture, and supports instant
 * queue flushing when the user interrupts the model (barge-in).
 */
class LiveAudioPlaybackModule : Module() {
  private val lock = Any()
  private val queue = LinkedBlockingQueue<ByteArray>()
  private val running = AtomicBoolean(false)

  @Volatile
  private var audioTrack: AudioTrack? = null

  @Volatile
  private var writerThread: Thread? = null

  @Volatile
  private var previousAudioMode: Int? = null

  override fun definition() = ModuleDefinition {
    Name("LiveAudioPlayback")

    AsyncFunction("start") { sampleRate: Int, speakerOn: Boolean ->
      val rate = sampleRate.coerceIn(8000, 48000)
      startInternal(rate, speakerOn)
    }

    Function("writeBase64") { base64: String ->
      if (!running.get() || base64.isEmpty()) return@Function
      val bytes = Base64.decode(base64, Base64.DEFAULT)
      if (bytes.isNotEmpty() && running.get()) {
        queue.offer(bytes)
      }
    }

    AsyncFunction("setSpeaker") { speakerOn: Boolean ->
      applySpeakerRoute(speakerOn)
    }

    Function("flush") {
      flushInternal()
    }

    AsyncFunction("stop") {
      stopInternal()
    }

    OnDestroy {
      stopInternal()
    }
  }

  private fun startInternal(sampleRate: Int, speakerOn: Boolean) {
    stopInternal()

    synchronized(lock) {
      configureAudioManager(speakerOn)

      val minBufferBytes = AudioTrack.getMinBufferSize(
        sampleRate,
        AudioFormat.CHANNEL_OUT_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
      ).coerceAtLeast(sampleRate / 5 * 2)

      val bufferBytes = maxOf(minBufferBytes, 8192)
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()

      val format = AudioFormat.Builder()
        .setSampleRate(sampleRate)
        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .build()

      val track = AudioTrack.Builder()
        .setAudioAttributes(attributes)
        .setAudioFormat(format)
        .setBufferSizeInBytes(bufferBytes)
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()

      track.play()
      audioTrack = track
      queue.clear()
      running.set(true)

      val thread = Thread({
        while (running.get()) {
          val chunk = try {
            queue.poll(50, TimeUnit.MILLISECONDS)
          } catch (_: InterruptedException) {
            break
          } ?: continue

          val activeTrack = audioTrack ?: break
          if (!running.get()) break

          try {
            var offset = 0
            while (offset < chunk.size && running.get()) {
              val written = activeTrack.write(
                chunk,
                offset,
                chunk.size - offset,
                AudioTrack.WRITE_BLOCKING,
              )
              if (written <= 0) break
              offset += written
            }
          } catch (_: IllegalStateException) {
            break
          }
        }
      }, "LiveAudioPlaybackWriter")
      thread.isDaemon = true
      thread.start()
      writerThread = thread
    }
  }

  private fun flushInternal() {
    queue.clear()
    synchronized(lock) {
      val track = audioTrack ?: return
      try {
        if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
          track.pause()
          track.flush()
          track.play()
        } else {
          track.flush()
        }
      } catch (_: IllegalStateException) {
        // Ignore if track is already tearing down.
      }
    }
  }

  private fun stopInternal() {
    running.set(false)
    queue.clear()

    val threadToJoin: Thread?
    synchronized(lock) {
      threadToJoin = writerThread
      writerThread = null

      val track = audioTrack
      audioTrack = null
      if (track != null) {
        try {
          track.pause()
          track.flush()
          track.stop()
        } catch (_: IllegalStateException) {
          // Ignore invalid state during teardown.
        } finally {
          track.release()
        }
      }

      restoreAudioManager()
    }

    if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
      threadToJoin.interrupt()
      try {
        threadToJoin.join(300)
      } catch (_: InterruptedException) {
        Thread.currentThread().interrupt()
      }
    }
  }

  private fun configureAudioManager(speakerOn: Boolean) {
    val context = appContext.reactContext ?: return
    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (previousAudioMode == null) {
        previousAudioMode = audioManager.mode
      }
      audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
      applySpeakerRoute(speakerOn, audioManager)
    } catch (_: SecurityException) {
      // Ignore on devices restricting audio mode changes.
    }
  }

  private fun applySpeakerRoute(speakerOn: Boolean, managerOverride: AudioManager? = null) {
    val audioManager = managerOverride ?: (
      appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    ) ?: return

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (speakerOn) {
          val speaker = audioManager.availableCommunicationDevices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
          }
          if (speaker != null) {
            audioManager.setCommunicationDevice(speaker)
          }
        } else {
          val earpiece = audioManager.availableCommunicationDevices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
          }
          if (earpiece != null) {
            audioManager.setCommunicationDevice(earpiece)
          } else {
            audioManager.clearCommunicationDevice()
          }
        }
      } else {
        @Suppress("DEPRECATION")
        audioManager.isSpeakerphoneOn = speakerOn
      }
    } catch (_: Exception) {
      // Ignore routing errors on unsupported audio devices.
    }
  }

  private fun restoreAudioManager() {
    val context = appContext.reactContext ?: return
    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        audioManager.clearCommunicationDevice()
      } else {
        @Suppress("DEPRECATION")
        audioManager.isSpeakerphoneOn = false
      }
      val priorMode = previousAudioMode
      previousAudioMode = null
      if (priorMode != null) {
        audioManager.mode = priorMode
      }
    } catch (_: Exception) {
      previousAudioMode = null
    }
  }
}
