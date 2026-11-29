package com.pause.guardian.audio

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.telephony.TelephonyManager
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

open class PauseAccessibilityService : AccessibilityService() {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var windowManager: WindowManager? = null
  private var overlayView: LinearLayout? = null
  private var overlayDot: TextView? = null
  private var overlayLabel: TextView? = null
  private var overlayParams: WindowManager.LayoutParams? = null

  @Volatile
  private var captureArmed = false

  @Volatile
  private var recordingActive = false

  @Volatile
  private var sawCallActiveDuringArm = false

  private var audioThread: Thread? = null
  private var callWatchRunnable: Runnable? = null
  private var routeWatchRunnable: Runnable? = null
  private var overlayWatchRunnable: Runnable? = null
  private var lastOverlayCallState: String? = null
  private var lastEmittedRoute: String? = null

  override fun onServiceConnected() {
    super.onServiceConnected()
    activeInstance = this
    if (!OverlayCallSession.hasSessions()) clearChunkCache(applicationContext)
    startOverlayWatcher()
    if (pendingArmOnConnect) {
      pendingArmOnConnect = false
      beginArmedSession()
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Window events do not read screen text; canRetrieveWindowContent is false.
  }

  override fun onInterrupt() {
    // Keep service resilient across accessibility interruptions.
  }

  override fun onUnbind(intent: Intent?): Boolean {
    stopArmedSession(reason = "service_unbound")
    stopOverlayWatcher()
    if (activeInstance === this) {
      activeInstance = null
    }
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    stopArmedSession(reason = "service_destroyed")
    stopOverlayWatcher()
    if (!OverlayCallSession.hasSessions()) clearChunkCache(applicationContext)
    if (activeInstance === this) {
      activeInstance = null
    }
    super.onDestroy()
  }

  fun beginArmedSession(): Boolean {
    if (!hasMicPermission(applicationContext)) {
      PauseAudioModule.dispatchError("Microphone permission (RECORD_AUDIO) is required for call audio capture.")
      return false
    }

    if (captureArmed) return true
    captureArmed = true
    sawCallActiveDuringArm = isVoiceCallActive(applicationContext)

    mainHandler.post {
      showOrUpdateOverlay(if (sawCallActiveDuringArm) "Pause • Listening" else "Pause • Ready", "safe")
    }

    if (sawCallActiveDuringArm) {
      startAudioRecordLoop()
    }

    startCallWatcher()
    startRouteWatcher()
    return true
  }

  fun stopArmedSession(reason: String = "stopped") {
    val wasActive = captureArmed || recordingActive
    captureArmed = false
    recordingActive = false
    sawCallActiveDuringArm = false
    lastEmittedRoute = null
    stopCallWatcher()
    stopRouteWatcher()

    val thread = audioThread
    audioThread = null
    if (thread != null && Thread.currentThread() !== thread) {
      try {
        thread.join(900)
      } catch (_: InterruptedException) {
      }
    }

    mainHandler.post {
      hideOverlay()
    }

    if (wasActive) {
      PauseAudioModule.dispatchCaptureStopped(reason)
    }
  }

  private fun startCallWatcher() {
    stopCallWatcher()
    val watcher = object : Runnable {
      override fun run() {
        if (!captureArmed) return

        val callNowActive = isVoiceCallActive(applicationContext)
        if (callNowActive && !recordingActive) {
          sawCallActiveDuringArm = true
          showOrUpdateOverlay("Pause • Listening", "safe")
          startAudioRecordLoop()
        } else if (!callNowActive && sawCallActiveDuringArm) {
          // Stop capture automatically when the voice call ends.
          stopArmedSession(reason = "call_ended")
          return
        }

        mainHandler.postDelayed(this, CALL_POLL_INTERVAL_MS)
      }
    }
    callWatchRunnable = watcher
    mainHandler.postDelayed(watcher, CALL_POLL_INTERVAL_MS)
  }

  private fun stopCallWatcher() {
    callWatchRunnable?.let { mainHandler.removeCallbacks(it) }
    callWatchRunnable = null
  }

  private fun startRouteWatcher() {
    stopRouteWatcher()
    val emitCurrent = {
      if (captureArmed && isVoiceCallActive(applicationContext)) {
        val route = detectAudioRoute(applicationContext)
        if (route != lastEmittedRoute) {
          lastEmittedRoute = route
          OverlayCallSession.send("route", route)
          CallOverlayManager.onRouteChanged(route)
          PauseAudioModule.dispatchRouteChange(route)
        }
      }
    }
    emitCurrent()
    val watcher = object : Runnable {
      override fun run() {
        if (!captureArmed) return
        emitCurrent()
        mainHandler.postDelayed(this, ROUTE_POLL_INTERVAL_MS)
      }
    }
    routeWatchRunnable = watcher
    mainHandler.postDelayed(watcher, ROUTE_POLL_INTERVAL_MS)
  }

  private fun stopRouteWatcher() {
    routeWatchRunnable?.let { mainHandler.removeCallbacks(it) }
    routeWatchRunnable = null
  }

  /**
   * Keeps the floating call card in sync with the telephony call state even when
   * the React app is closed. The CallScreeningService handles the incoming-call
   * fast path; this watcher covers answered/ended transitions and the case where
   * screening is not available on the device.
   */
  private fun startOverlayWatcher() {
    stopOverlayWatcher()
    val watcher = object : Runnable {
      override fun run() {
        val current = CallOverlayManager.getCallState(applicationContext)
        if (current != lastOverlayCallState) {
          lastOverlayCallState = current
          CallOverlayManager.onCallStateChanged(applicationContext, current)
        }
        mainHandler.postDelayed(this, OVERLAY_POLL_INTERVAL_MS)
      }
    }
    overlayWatchRunnable = watcher
    mainHandler.postDelayed(watcher, OVERLAY_POLL_INTERVAL_MS)
  }

  private fun stopOverlayWatcher() {
    overlayWatchRunnable?.let { mainHandler.removeCallbacks(it) }
    overlayWatchRunnable = null
    lastOverlayCallState = null
  }

  private fun startAudioRecordLoop() {
    if (recordingActive) return
    recordingActive = true

    val worker = Thread({
      var recorder: AudioRecord? = null
      try {
        val sampleRate = SAMPLE_RATE_HZ
        val minBufBytes = AudioRecord.getMinBufferSize(
          sampleRate,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(3200)
        val bufferBytes = maxOf(minBufBytes, FRAME_BYTES)

        recorder = createBestAudioRecord(sampleRate, bufferBytes)
        if (recorder == null) {
          PauseAudioModule.dispatchError("Could not initialize AudioRecord (VOICE_RECOGNITION or MIC).")
          recordingActive = false
          return@Thread
        }

        try {
          recorder.startRecording()
        } catch (err: Exception) {
          PauseAudioModule.dispatchError("Failed to start AudioRecord: ${err.message ?: "unknown error"}")
          try {
            recorder.release()
          } catch (_: Exception) {
          }
          recordingActive = false
          return@Thread
        }

        if (recorder.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
          try {
            recorder.stop()
            recorder.release()
          } catch (_: Exception) {
          }
          recorder = createFallbackMicRecord(sampleRate, bufferBytes)
          if (recorder == null) {
            PauseAudioModule.dispatchError("AudioRecord did not enter RECORDING state.")
            recordingActive = false
            return@Thread
          }
          try {
            recorder.startRecording()
          } catch (err: Exception) {
            PauseAudioModule.dispatchError("Fallback MIC AudioRecord failed: ${err.message ?: "error"}")
            try {
              recorder.release()
            } catch (_: Exception) {
            }
            recordingActive = false
            return@Thread
          }
        }

        val pcmBuffer = ShortArray(FRAME_SHORTS)
        val byteScratch = ByteArray(FRAME_SHORTS * 2)

        val chunkDir = getChunkCacheDir(applicationContext)
        var currentFile = File(chunkDir, "chunk_${System.currentTimeMillis()}.wav")
        var currentStream = openWavFileWithPlaceholderHeader(currentFile)
        var currentDataBytes = 0

        var levelSamplesCount = 0
        var levelSumSq = 0.0

        val fftRing = DoubleArray(FFT_SIZE)
        var fftRingIdx = 0
        var bandSamplesCount = 0
        val fftRe = DoubleArray(FFT_SIZE)
        val fftIm = DoubleArray(FFT_SIZE)
        val smoothedBands = DoubleArray(SPEECH_BAND_COUNT)

        while (recordingActive && captureArmed) {
          val shortsRead = recorder.read(pcmBuffer, 0, pcmBuffer.size)
          if (shortsRead < 0) {
            if (shortsRead == AudioRecord.ERROR_INVALID_OPERATION || shortsRead == AudioRecord.ERROR_DEAD_OBJECT) {
              PauseAudioModule.dispatchError("AudioRecord stopped by system (code=$shortsRead).")
              break
            }
            continue
          }
          if (shortsRead == 0) {
            Thread.sleep(20)
            continue
          }

          var byteIdx = 0
          for (i in 0 until shortsRead) {
            val s = pcmBuffer[i].toInt()
            byteScratch[byteIdx++] = (s and 0xFF).toByte()
            byteScratch[byteIdx++] = ((s ushr 8) and 0xFF).toByte()
            val d = s.toDouble()
            levelSumSq += d * d
            fftRing[fftRingIdx] = d / 32768.0
            fftRingIdx = (fftRingIdx + 1) and (FFT_SIZE - 1)
          }
          levelSamplesCount += shortsRead
          bandSamplesCount += shortsRead

          currentStream.write(byteScratch, 0, byteIdx)
          currentDataBytes += byteIdx

          // Emit RMS dB audio level roughly every 100 ms (10 Hz) for the orb.
          if (levelSamplesCount >= LEVEL_EMIT_SHORTS) {
            val rms = sqrt(levelSumSq / levelSamplesCount.toDouble())
            val db = if (rms <= 0.5) {
              -90.0
            } else {
              (20.0 * log10(rms / 32768.0)).coerceIn(-90.0, 0.0)
            }
            PauseAudioModule.dispatchLevel(db)
            levelSamplesCount = 0
            levelSumSq = 0.0
          }

          // Emit 16 speech frequency bands at ~15 Hz for per-ring orb motion.
          if (bandSamplesCount >= BAND_EMIT_SHORTS) {
            computeSpeechBands16(fftRing, fftRingIdx, fftRe, fftIm, smoothedBands)
            PauseAudioModule.dispatchBands(smoothedBands.toList())
            bandSamplesCount = 0
          }

          val packetSize = if (OverlayCallSession.activeId != null) SAMPLE_RATE_HZ else CHUNK_TARGET_PCM_BYTES
          if (currentDataBytes >= packetSize) {
            finalizeWavFile(currentFile, currentStream, currentDataBytes)
            PauseAudioModule.dispatchChunk(currentFile.absolutePath)

            currentFile = File(chunkDir, "chunk_${System.currentTimeMillis()}.wav")
            currentStream = openWavFileWithPlaceholderHeader(currentFile)
            currentDataBytes = 0
          }
        }

        // Flush remaining speech if at least ~0.8 seconds was captured, otherwise discard cleanly.
        if (currentDataBytes >= MIN_TRAILING_CHUNK_BYTES) {
          finalizeWavFile(currentFile, currentStream, currentDataBytes)
          PauseAudioModule.dispatchChunk(currentFile.absolutePath)
        } else {
          try {
            currentStream.close()
          } catch (_: Exception) {
          }
          currentFile.delete()
        }
      } catch (err: Exception) {
        PauseAudioModule.dispatchError("Audio capture error: ${err.message ?: "unexpected failure"}")
      } finally {
        recordingActive = false
        try {
          if (recorder?.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
            recorder.stop()
          }
        } catch (_: Exception) {
        }
        try {
          recorder?.release()
        } catch (_: Exception) {
        }
      }
    }, "PauseAccessibilityAudioThread")

    audioThread = worker
    worker.start()
  }

  private fun createBestAudioRecord(sampleRate: Int, bufferBytes: Int): AudioRecord? {
    val sources = intArrayOf(
      MediaRecorder.AudioSource.VOICE_RECOGNITION,
      MediaRecorder.AudioSource.MIC
    )
    for (src in sources) {
      val rec = tryInitAudioRecord(src, sampleRate, bufferBytes)
      if (rec != null) return rec
    }
    return null
  }

  private fun createFallbackMicRecord(sampleRate: Int, bufferBytes: Int): AudioRecord? {
    return tryInitAudioRecord(MediaRecorder.AudioSource.MIC, sampleRate, bufferBytes)
  }

  private fun tryInitAudioRecord(source: Int, sampleRate: Int, bufferBytes: Int): AudioRecord? {
    if (!hasMicPermission(applicationContext)) return null
    return try {
      val rec = AudioRecord(
        source,
        sampleRate,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        bufferBytes
      )
      if (rec.state == AudioRecord.STATE_INITIALIZED) {
        rec
      } else {
        rec.release()
        null
      }
    } catch (_: SecurityException) {
      null
    } catch (_: Exception) {
      null
    }
  }

  private fun openWavFileWithPlaceholderHeader(file: File): FileOutputStream {
    val fos = FileOutputStream(file)
    fos.write(ByteArray(44))
    return fos
  }

  private fun finalizeWavFile(file: File, stream: FileOutputStream, pcmDataBytes: Int) {
    try {
      stream.flush()
    } catch (_: Exception) {
    }
    try {
      stream.close()
    } catch (_: Exception) {
    }

    val raf = RandomAccessFile(file, "rw")
    try {
      val header = buildWavHeader(
        pcmDataBytes = pcmDataBytes,
        sampleRate = SAMPLE_RATE_HZ,
        channels = 1,
        bitsPerSample = 16
      )
      raf.seek(0)
      raf.write(header)
    } finally {
      raf.close()
    }
  }

  private fun buildWavHeader(
    pcmDataBytes: Int,
    sampleRate: Int,
    channels: Int,
    bitsPerSample: Int
  ): ByteArray {
    val byteRate = sampleRate * channels * bitsPerSample / 8
    val blockAlign = channels * bitsPerSample / 8
    val totalDataLen = pcmDataBytes + 36
    val h = ByteArray(44)

    // "RIFF"
    h[0] = 'R'.code.toByte()
    h[1] = 'I'.code.toByte()
    h[2] = 'F'.code.toByte()
    h[3] = 'F'.code.toByte()
    writeIntLE(h, 4, totalDataLen)
    // "WAVE"
    h[8] = 'W'.code.toByte()
    h[9] = 'A'.code.toByte()
    h[10] = 'V'.code.toByte()
    h[11] = 'E'.code.toByte()
    // "fmt "
    h[12] = 'f'.code.toByte()
    h[13] = 'm'.code.toByte()
    h[14] = 't'.code.toByte()
    h[15] = ' '.code.toByte()
    writeIntLE(h, 16, 16) // PCM subchunk size
    writeShortLE(h, 20, 1) // AudioFormat = 1 (PCM)
    writeShortLE(h, 22, channels)
    writeIntLE(h, 24, sampleRate)
    writeIntLE(h, 28, byteRate)
    writeShortLE(h, 32, blockAlign)
    writeShortLE(h, 34, bitsPerSample)
    // "data"
    h[36] = 'd'.code.toByte()
    h[37] = 'a'.code.toByte()
    h[38] = 't'.code.toByte()
    h[39] = 'a'.code.toByte()
    writeIntLE(h, 40, pcmDataBytes)
    return h
  }

  private fun writeIntLE(buf: ByteArray, offset: Int, value: Int) {
    buf[offset] = (value and 0xFF).toByte()
    buf[offset + 1] = ((value ushr 8) and 0xFF).toByte()
    buf[offset + 2] = ((value ushr 16) and 0xFF).toByte()
    buf[offset + 3] = ((value ushr 24) and 0xFF).toByte()
  }

  private fun writeShortLE(buf: ByteArray, offset: Int, value: Int) {
    buf[offset] = (value and 0xFF).toByte()
    buf[offset + 1] = ((value ushr 8) and 0xFF).toByte()
  }

  fun showOrUpdateOverlay(label: String, tier: String) {
    val ctx = this
    try {
      val wm = windowManager ?: (getSystemService(Context.WINDOW_SERVICE) as? WindowManager)?.also {
        windowManager = it
      } ?: return

      if (overlayView == null) {
        createOverlay(ctx, wm)
      }
      applyOverlayStyle(ctx, label, tier)
    } catch (_: Exception) {
      // Non-fatal if window token is momentarily unavailable while unbinding.
    }
  }

  private fun dp(context: Context, value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      context.resources.displayMetrics
    ).toInt()
  }

  private fun createOverlay(context: Context, wm: WindowManager) {
    val container = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(context, 12), dp(context, 8), dp(context, 14), dp(context, 8))
      elevation = dp(context, 6).toFloat()
    }

    val dot = TextView(context).apply {
      text = "●"
      textSize = 12f
      setPadding(0, 0, dp(context, 6), 0)
    }

    val text = TextView(context).apply {
      textSize = 13f
      setTextColor(Color.parseColor("#F7F5F0"))
      setSingleLine(true)
    }

    container.addView(dot)
    container.addView(text)

    // AccessibilityService overlay type keeps UI on top during calls without requiring SYSTEM_ALERT_WINDOW.
    val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
      WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.END
      x = dp(context, 16)
      y = dp(context, 32)
    }

    var startX = 0
    var startY = 0
    var touchX = 0f
    var touchY = 0f
    var moved = false

    container.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (touchX - event.rawX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > 10 || abs(dy) > 10) {
            moved = true
          }
          params.x = startX + dx
          params.y = startY + dy
          try {
            wm.updateViewLayout(container, params)
          } catch (_: Exception) {
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
              flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            if (launch != null) {
              startActivity(launch)
            }
          }
          true
        }
        else -> false
      }
    }

    wm.addView(container, params)
    overlayView = container
    overlayDot = dot
    overlayLabel = text
    overlayParams = params
  }

  private fun applyOverlayStyle(context: Context, label: String, tier: String) {
    val container = overlayView ?: return
    val dot = overlayDot ?: return
    val text = overlayLabel ?: return

    val (bgHex, strokeHex, dotHex) = when (tier) {
      "red" -> Triple("#891910", "#E2584D", "#FBEDEB")
      "yellow" -> Triple("#5D3C0C", "#E0A13B", "#FBF3E4")
      else -> Triple("#1A1A18", "#4AA880", "#4AA880")
    }

    val bg = GradientDrawable().apply {
      cornerRadius = dp(context, 999).toFloat()
      setColor(Color.parseColor(bgHex))
      setStroke(dp(context, 1), Color.parseColor(strokeHex))
    }

    container.background = bg
    dot.setTextColor(Color.parseColor(dotHex))
    text.text = label.ifBlank { "Pause • Listening" }
  }

  private fun hideOverlay() {
    val view = overlayView ?: return
    try {
      windowManager?.removeViewImmediate(view)
    } catch (_: Exception) {
    } finally {
      overlayView = null
      overlayDot = null
      overlayLabel = null
      overlayParams = null
    }
  }

  companion object {
    private const val SAMPLE_RATE_HZ = 16000
    private const val FRAME_SHORTS = 1600 // 100ms at 16kHz
    private const val FRAME_BYTES = FRAME_SHORTS * 2
    private const val LEVEL_EMIT_SHORTS = 1600 // ~100ms RMS level cadence
    private const val CHUNK_TARGET_PCM_BYTES = SAMPLE_RATE_HZ * 2 * 5 // 5 seconds (160,000 bytes)
    private const val MIN_TRAILING_CHUNK_BYTES = SAMPLE_RATE_HZ * 2 * 8 / 10 // 0.8 seconds
    private const val CALL_POLL_INTERVAL_MS = 350L
    private const val ROUTE_POLL_INTERVAL_MS = 2000L
    private const val OVERLAY_POLL_INTERVAL_MS = 700L

    fun detectAudioRoute(context: Context): String {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return "earpiece"

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val devType = audio.communicationDevice?.type
        if (devType == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
          return "speaker"
        }
        if (
          devType == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
          devType == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
          devType == AudioDeviceInfo.TYPE_USB_HEADSET ||
          devType == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
          devType == AudioDeviceInfo.TYPE_BLE_HEADSET ||
          devType == AudioDeviceInfo.TYPE_HEARING_AID
        ) {
          return "headset"
        }
        if (devType == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
          return "earpiece"
        }
      }

      @Suppress("DEPRECATION")
      if (audio.isSpeakerphoneOn) {
        return "speaker"
      }

      @Suppress("DEPRECATION")
      if (audio.isBluetoothScoOn || audio.isWiredHeadsetOn) {
        return "headset"
      }

      return "earpiece"
    }

    @Volatile
    var activeInstance: PauseAccessibilityService? = null
      private set

    @Volatile
    private var pendingArmOnConnect = false

    fun hasMicPermission(context: Context): Boolean {
      return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.RECORD_AUDIO
      ) == PackageManager.PERMISSION_GRANTED
    }

    fun isVoiceCallActive(context: Context): Boolean {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      val audioMode = audio?.mode
      if (audioMode == AudioManager.MODE_IN_CALL || audioMode == AudioManager.MODE_IN_COMMUNICATION) {
        return true
      }

      val hasPhonePerm = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_PHONE_STATE
      ) == PackageManager.PERMISSION_GRANTED
      if (hasPhonePerm) {
        val telephony = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        try {
          @Suppress("DEPRECATION")
          if (telephony?.callState == TelephonyManager.CALL_STATE_OFFHOOK) {
            return true
          }
        } catch (_: SecurityException) {
        }
      }
      return false
    }

    const val ACCESSIBILITY_SERVICE_CLASS = "com.tavish.pause.audio.PauseAccessibilityService"

    fun isServiceEnabled(context: Context): Boolean {
      if (activeInstance != null) return true

      val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
      val target = ComponentName(context.packageName, ACCESSIBILITY_SERVICE_CLASS)
      val expectedFull = target.flattenToString()
      val expectedShort = target.flattenToShortString()

      try {
        val enabledServices = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
        if (enabledServices != null) {
          for (info in enabledServices) {
            val id = info.id ?: continue
            if (id.equals(expectedFull, ignoreCase = true) || id.equals(expectedShort, ignoreCase = true)) {
              return true
            }
          }
        }
      } catch (_: Exception) {
      }

      return try {
        val enabledSetting = Settings.Secure.getInt(
          context.contentResolver,
          Settings.Secure.ACCESSIBILITY_ENABLED,
          0
        )
        if (enabledSetting != 1) return false

        val listStr = Settings.Secure.getString(
          context.contentResolver,
          Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false

        val splitter = TextUtils.SimpleStringSplitter(':')
        splitter.setString(listStr)
        while (splitter.hasNext()) {
          val comp = splitter.next()
          if (comp.equals(expectedFull, ignoreCase = true) || comp.equals(expectedShort, ignoreCase = true)) {
            return true
          }
        }
        false
      } catch (_: Exception) {
        false
      }
    }

    fun requestStartCapture(context: Context): Boolean {
      val svc = activeInstance
      if (svc != null) {
        return svc.beginArmedSession()
      }
      if (isServiceEnabled(context)) {
        pendingArmOnConnect = true
        return true
      }
      return false
    }

    fun requestStopCapture() {
      pendingArmOnConnect = false
      activeInstance?.stopArmedSession(reason = "stopped_by_user")
    }

    fun isCapturing(): Boolean {
      return activeInstance?.captureArmed == true
    }

    fun updateOverlayStatus(label: String, tier: String): Boolean {
      val svc = activeInstance ?: return false
      if (!svc.captureArmed) return false
      svc.mainHandler.post {
        // The richer CallOverlayManager card is updated separately via updateCallOverlay().
        // Only fall back to the small accessibility pill when that card is not visible.
        if (!CallOverlayManager.isVisible()) {
          svc.showOrUpdateOverlay(label, tier)
        }
      }
      return true
    }

    fun getChunkCacheDir(context: Context): File {
      val dir = File(context.cacheDir, "pause_audio_chunks")
      if (!dir.exists()) {
        dir.mkdirs()
      }
      return dir
    }

    fun clearChunkCache(context: Context) {
      try {
        val dir = File(context.cacheDir, "pause_audio_chunks")
        if (dir.exists() && dir.isDirectory) {
          dir.listFiles()?.forEach { f ->
            try {
              f.delete()
            } catch (_: Exception) {
            }
          }
        }
      } catch (_: Exception) {
      }
    }

    fun deleteChunkFile(path: String): Boolean {
      return try {
        val normalized = if (path.startsWith("file://")) path.removePrefix("file://") else path
        val f = File(normalized)
        if (f.exists()) f.delete() else true
      } catch (_: Exception) {
        false
      }
    }

    private const val FFT_SIZE = 256
    private const val SPEECH_BAND_COUNT = 16
    private const val BAND_EMIT_SHORTS = 1067 // ~15 Hz at 16 kHz

    private val HANN_WINDOW = DoubleArray(FFT_SIZE) { i ->
      0.5 * (1.0 - cos((2.0 * PI * i) / (FFT_SIZE - 1)))
    }

    private val BAND_BIN_STARTS = IntArray(SPEECH_BAND_COUNT) { b ->
      val hzPerBin = 16000.0 / FFT_SIZE
      val f0 = 80.0 * (4000.0 / 80.0).pow(b.toDouble() / SPEECH_BAND_COUNT)
      (f0 / hzPerBin).toInt().coerceIn(1, FFT_SIZE / 2 - 1)
    }

    private val BAND_BIN_ENDS = IntArray(SPEECH_BAND_COUNT) { b ->
      val hzPerBin = 16000.0 / FFT_SIZE
      val f1 = 80.0 * (4000.0 / 80.0).pow((b + 1).toDouble() / SPEECH_BAND_COUNT)
      (f1 / hzPerBin).toInt().coerceIn(BAND_BIN_STARTS[b], FFT_SIZE / 2 - 1)
    }

    private fun computeSpeechBands16(
      ring: DoubleArray,
      ringStart: Int,
      re: DoubleArray,
      im: DoubleArray,
      out: DoubleArray
    ) {
      for (i in 0 until FFT_SIZE) {
        val sample = ring[(ringStart + i) and (FFT_SIZE - 1)]
        re[i] = sample * HANN_WINDOW[i]
        im[i] = 0.0
      }

      // Bit-reversal permutation
      var j = 0
      for (i in 1 until FFT_SIZE) {
        var bit = FFT_SIZE ushr 1
        while ((j and bit) != 0) {
          j = j xor bit
          bit = bit ushr 1
        }
        j = j xor bit
        if (i < j) {
          val tr = re[i]; re[i] = re[j]; re[j] = tr
          val ti = im[i]; im[i] = im[j]; im[j] = ti
        }
      }

      // In-place Cooley-Tukey radix-2 FFT
      var len = 2
      while (len <= FFT_SIZE) {
        val half = len ushr 1
        val ang = -2.0 * PI / len
        val wLenRe = cos(ang)
        val wLenIm = sin(ang)
        var i = 0
        while (i < FFT_SIZE) {
          var wRe = 1.0
          var wIm = 0.0
          for (k in 0 until half) {
            val uRe = re[i + k]
            val uIm = im[i + k]
            val tRe = re[i + k + half] * wRe - im[i + k + half] * wIm
            val tIm = re[i + k + half] * wIm + im[i + k + half] * wRe
            re[i + k] = uRe + tRe
            im[i + k] = uIm + tIm
            re[i + k + half] = uRe - tRe
            im[i + k + half] = uIm - tIm
            val nextWRe = wRe * wLenRe - wIm * wLenIm
            wIm = wRe * wLenIm + wIm * wLenRe
            wRe = nextWRe
          }
          i += len
        }
        len = len shl 1
      }

      for (b in 0 until SPEECH_BAND_COUNT) {
        val start = BAND_BIN_STARTS[b]
        val end = BAND_BIN_ENDS[b]
        var sum = 0.0
        var count = 0
        for (bin in start..end) {
          val mag = sqrt(re[bin] * re[bin] + im[bin] * im[bin]) / (FFT_SIZE * 0.5)
          sum += mag
          count += 1
        }
        val raw = if (count > 0) ((sum / count) * 4.5).coerceIn(0.0, 1.0) else 0.0
        val prev = out[b]
        val alpha = if (raw > prev) 0.35 else 0.14
        out[b] = prev + (raw - prev) * alpha
      }
    }
  }
}
