package com.pause.guardian.audio

import android.app.Activity
import android.app.role.RoleManager
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference
import java.util.Locale
import java.util.concurrent.Executors

class PauseAudioModule : Module() {

  private val voskExecutor = Executors.newSingleThreadExecutor()
  private val mainHandler = Handler(Looper.getMainLooper())
  private var transcriber: VoskOfflineTranscriber? = null
  private var pendingRolePromise: Promise? = null
  private var routePollRunnable: Runnable? = null
  private var callStreamTts: TextToSpeech? = null

  override fun definition() = ModuleDefinition {
    Name("PauseAudio")

    Events(
      "onChunk",
      "onLevel",
      "onError",
      "onCaptureStopped",
      "onUnknownIncomingCall",
      "onRouteChange"
    )

    OnCreate {
      activeModuleRef = WeakReference(this@PauseAudioModule)
      appContext.reactContext?.let { ctx ->
        transcriber = VoskOfflineTranscriber(ctx)
        PauseAccessibilityService.clearChunkCache(ctx)
      }
    }

    Function("isServiceEnabled") {
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.isServiceEnabled(ctx)
    }

    Function("openAccessibilitySettings") {
      openSettingsScreen(Settings.ACTION_ACCESSIBILITY_SETTINGS, includePackage = false)
    }

    Function("openAppInfoSettings") {
      openSettingsScreen(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, includePackage = true)
    }

    Function("startCapture") {
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.requestStartCapture(ctx)
    }

    Function("stopCapture") {
      PauseAccessibilityService.requestStopCapture()
      appContext.reactContext?.let { PauseAccessibilityService.clearChunkCache(it) }
    }

    Function("isCapturing") {
      PauseAccessibilityService.isCapturing()
    }

    Function("updateOverlayStatus") { label: String, tier: String ->
      PauseAccessibilityService.updateOverlayStatus(label, tier)
    }

    Function("deleteChunkFile") { path: String ->
      PauseAccessibilityService.deleteChunkFile(path)
    }

    Function("getAudioRoute") {
      val ctx = appContext.reactContext ?: return@Function "earpiece"
      PauseAccessibilityService.detectAudioRoute(ctx)
    }

    Function("startRouteMonitor") {
      startModuleRoutePolling()
    }

    Function("stopRouteMonitor") {
      stopModuleRoutePolling()
    }

    Function("speakThroughCallStream") { text: String, lang: String ->
      speakOverCallStream(text, lang)
    }

    Function("isCallScreeningRoleAvailable") {
      val ctx = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@Function false
      val rm = ctx.getSystemService(RoleManager::class.java)
      rm?.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING) == true
    }

    Function("isCallScreeningRoleHeld") {
      val ctx = appContext.reactContext ?: return@Function false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@Function false
      val rm = ctx.getSystemService(RoleManager::class.java)
      rm?.isRoleHeld(RoleManager.ROLE_CALL_SCREENING) == true
    }

    AsyncFunction("requestCallScreeningRole") { promise: Promise ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      val ctx = appContext.reactContext
      if (activity == null || ctx == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val rm = ctx.getSystemService(RoleManager::class.java)
      if (rm == null || !rm.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)) {
        promise.resolve(false)
        return@AsyncFunction
      }
      if (rm.isRoleHeld(RoleManager.ROLE_CALL_SCREENING)) {
        promise.resolve(true)
        return@AsyncFunction
      }

      pendingRolePromise?.resolve(false)
      pendingRolePromise = promise
      try {
        val intent = rm.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING)
        activity.startActivityForResult(intent, REQUEST_CALL_SCREENING_CODE)
      } catch (_: Exception) {
        pendingRolePromise = null
        promise.resolve(false)
      }
    }

    AsyncFunction("ensureVoskModelsReady") { promise: Promise ->
      val engine = getOrCreateTranscriber()
      if (engine == null) {
        promise.resolve(mapOf("ready" to false, "hiReady" to false, "enInReady" to false))
        return@AsyncFunction
      }
      voskExecutor.execute {
        try {
          val status = engine.ensureModelsPrepared()
          promise.resolve(
            mapOf(
              "ready" to status.ready,
              "hiReady" to status.hiReady,
              "enInReady" to status.enInReady
            )
          )
        } catch (_: Exception) {
          promise.resolve(mapOf("ready" to false, "hiReady" to false, "enInReady" to false))
        }
      }
    }

    AsyncFunction("transcribeChunkOffline") { wavPath: String, preferredLang: String, promise: Promise ->
      val engine = getOrCreateTranscriber()
      if (engine == null) {
        promise.resolve(mapOf("transcript" to "", "engine" to "vosk", "modelLang" to "none"))
        return@AsyncFunction
      }
      voskExecutor.execute {
        try {
          val res = engine.transcribeWavChunk(wavPath, preferredLang)
          promise.resolve(
            mapOf(
              "transcript" to res.transcript,
              "engine" to "vosk",
              "modelLang" to res.modelLang
            )
          )
        } catch (err: Exception) {
          promise.resolve(
            mapOf(
              "transcript" to "",
              "engine" to "vosk",
              "modelLang" to "error:${err.message ?: "unknown"}"
            )
          )
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CALL_SCREENING_CODE) return@OnActivityResult
      val promise = pendingRolePromise ?: return@OnActivityResult
      pendingRolePromise = null

      val ctx = appContext.reactContext
      val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && ctx != null) {
        val rm = ctx.getSystemService(RoleManager::class.java)
        payload.resultCode == Activity.RESULT_OK || rm?.isRoleHeld(RoleManager.ROLE_CALL_SCREENING) == true
      } else {
        false
      }
      promise.resolve(granted)
    }

    OnDestroy {
      stopModuleRoutePolling()
      try {
        callStreamTts?.stop()
        callStreamTts?.shutdown()
      } catch (_: Exception) {
      }
      callStreamTts = null
      PauseAccessibilityService.requestStopCapture()
      appContext.reactContext?.let { PauseAccessibilityService.clearChunkCache(it) }
      transcriber?.release()
      transcriber = null
      voskExecutor.shutdownNow()
      if (activeModuleRef?.get() === this@PauseAudioModule) {
        activeModuleRef = null
      }
    }
  }

  private fun startModuleRoutePolling(): Boolean {
    val ctx = appContext.reactContext ?: return false
    stopModuleRoutePolling()

    val pollNow = {
      if (PauseAccessibilityService.isVoiceCallActive(ctx)) {
        dispatchRouteChange(PauseAccessibilityService.detectAudioRoute(ctx))
      } else {
        lastDispatchedRoute = null
      }
    }
    pollNow()

    val runnable = object : Runnable {
      override fun run() {
        pollNow()
        mainHandler.postDelayed(this, 2000L)
      }
    }
    routePollRunnable = runnable
    mainHandler.postDelayed(runnable, 2000L)
    return true
  }

  private fun stopModuleRoutePolling() {
    routePollRunnable?.let { mainHandler.removeCallbacks(it) }
    routePollRunnable = null
    if (!PauseAccessibilityService.isCapturing()) {
      lastDispatchedRoute = null
    }
  }

  private fun speakOverCallStream(text: String, lang: String): Boolean {
    val clean = text.trim()
    val ctx = appContext.reactContext ?: return false
    if (clean.isEmpty()) return false

    mainHandler.post {
      try {
        callStreamTts?.stop()
        callStreamTts?.shutdown()
      } catch (_: Exception) {
      }
      var engine: TextToSpeech? = null
      engine = TextToSpeech(ctx) { status ->
        if (status == TextToSpeech.SUCCESS) {
          try {
            val active = engine ?: return@TextToSpeech
            active.language = if (lang.startsWith("en", ignoreCase = true)) Locale("en", "IN") else Locale("hi", "IN")
            active.setSpeechRate(0.95f)
            active.setAudioAttributes(
              AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            )
            val params = Bundle().apply {
              putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_VOICE_CALL)
            }
            active.speak(clean, TextToSpeech.QUEUE_FLUSH, params, "pause_call_stream_warn")
          } catch (_: Exception) {
          }
        }
      }
      callStreamTts = engine
    }
    return true
  }

  private fun getOrCreateTranscriber(): VoskOfflineTranscriber? {
    transcriber?.let { return it }
    val ctx = appContext.reactContext ?: return null
    return VoskOfflineTranscriber(ctx).also { transcriber = it }
  }

  private fun openSettingsScreen(action: String, includePackage: Boolean): Boolean {
    val ctx = appContext.reactContext ?: return false
    return try {
      val intent = Intent(action).apply {
        if (includePackage) {
          data = Uri.parse("package:${ctx.packageName}")
        }
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun emitEvent(name: String, body: Map<String, Any>) {
    try {
      sendEvent(name, body)
    } catch (_: IllegalArgumentException) {
      // Module may already be torn down.
    }
  }

  companion object {
    private const val REQUEST_CALL_SCREENING_CODE = 4291
    private var activeModuleRef: WeakReference<PauseAudioModule>? = null

    @Volatile
    private var lastDispatchedRoute: String? = null

    fun dispatchChunk(path: String) {
      activeModuleRef?.get()?.emitEvent("onChunk", mapOf("path" to path))
    }

    fun dispatchLevel(db: Double) {
      activeModuleRef?.get()?.emitEvent("onLevel", mapOf("db" to db))
    }

    fun dispatchError(message: String) {
      activeModuleRef?.get()?.emitEvent("onError", mapOf("message" to message))
    }

    fun dispatchCaptureStopped(reason: String) {
      lastDispatchedRoute = null
      activeModuleRef?.get()?.emitEvent("onCaptureStopped", mapOf("reason" to reason))
    }

    fun dispatchRouteChange(route: String) {
      if (route == lastDispatchedRoute) return
      lastDispatchedRoute = route
      activeModuleRef?.get()?.emitEvent("onRouteChange", mapOf("route" to route))
    }

    fun dispatchUnknownIncomingCall(phoneNumber: String) {
      activeModuleRef?.get()?.emitEvent(
        "onUnknownIncomingCall",
        mapOf("phoneNumber" to phoneNumber, "timestamp" to System.currentTimeMillis().toDouble())
      )
    }
  }
}
