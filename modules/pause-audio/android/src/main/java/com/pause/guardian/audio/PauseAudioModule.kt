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
import android.util.Log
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
      "onBands",
      "onError",
      "onCaptureStopped",
      "onUnknownIncomingCall",
      "onRouteChange",
      "onCallOverlayAction"
    )

    OnCreate {
      activeModuleRef = WeakReference(this@PauseAudioModule)
      appContext.reactContext?.let { ctx ->
        transcriber = VoskOfflineTranscriber(ctx)
        if (!PauseAccessibilityService.isCapturing() && !OverlayCallSession.hasSessions()) PauseAccessibilityService.clearChunkCache(ctx)
      }
    }

    AsyncFunction("nextOverlayEvent") { id: String, promise: Promise ->
      OverlayCallSession.next(id, promise)
    }

    AsyncFunction("decodeOverlayAudio") { id: String, path: String, language: String, promise: Promise ->
      val engine = getOrCreateTranscriber()
      if (engine == null) Log.w("PauseOverlay", "Vosk engine unavailable in this JS context")
      voskExecutor.execute {
        try {
          val result = engine?.stream(id, path, language) ?: mapOf("available" to false)
          val text = result["text"] as? String ?: ""
          val alt = result["altText"] as? String ?: ""
          val format = result["format"] as? Map<*, *>
          if (format != null && format.isNotEmpty()) {
            Log.i(
              "PauseOverlay",
              "format id=$id source=${format["source"]} rate=${format["sampleRate"]}Hz " +
                "ch=${format["channels"]} bits=${format["bitsPerSample"]} rec=${format["recognizerRate"]}Hz"
            )
          }
          if (text.isNotBlank() || alt.isNotBlank() || path.isEmpty()) {
            Log.i(
              "PauseOverlay",
              "vosk id=$id model=${result["modelLang"]} dual=${result["dual"]} final=${result["final"]} text=${text.take(90)} alt=${alt.take(90)}"
            )
          }
          promise.resolve(result)
        } catch (err: Exception) {
          Log.w("PauseOverlay", "vosk decode failed: ${err.message}")
          promise.resolve(mapOf("available" to false))
        }
      }
    }

    Function("releaseOverlaySession") { id: String ->
      OverlayCallSession.release(id)
      voskExecutor.execute { transcriber?.closeStream(id) }
    }

    Function("activeOverlaySession") { OverlayCallSession.activeId ?: "" }

    Function("isServiceEnabled") {
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.isServiceEnabled(ctx)
    }

    Function("isAccessibilityEnabled") {
      val ctx = appContext.reactContext ?: return@Function false
      val enabled = Settings.Secure.getInt(
        ctx.contentResolver,
        Settings.Secure.ACCESSIBILITY_ENABLED,
        0
      ) == 1
      if (!enabled) return@Function false
      val component = "${ctx.packageName}/${PauseAccessibilityService.ACCESSIBILITY_SERVICE_CLASS}"
      val services = Settings.Secure.getString(
        ctx.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ).orEmpty()
      services.split(':').any { it.equals(component, ignoreCase = true) }
    }

    Function("openAccessibilitySettings") {
      openSettingsScreen(Settings.ACTION_ACCESSIBILITY_SETTINGS, includePackage = false)
    }

    Function("openAppInfoSettings") {
      openSettingsScreen(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, includePackage = true)
    }

    Function("startCapture") {
      val ctx = appContext.reactContext ?: return@Function false
      if (OverlayCallSession.activeId != null) return@Function false
      PauseAccessibilityService.requestStartCapture(ctx)
    }

    Function("stopCapture") {
      if (!OverlayCallSession.hasSessions()) {
        PauseAccessibilityService.requestStopCapture()
        appContext.reactContext?.let { PauseAccessibilityService.clearChunkCache(it) }
      }
    }

    Function("isCapturing") {
      PauseAccessibilityService.isCapturing()
    }

    Function("updateOverlayStatus") { label: String, tier: String ->
      PauseAccessibilityService.updateOverlayStatus(label, tier)
    }

    Function("configureCallOverlay") {
      enabled: Boolean,
      unknownOnly: Boolean,
      autoExpand: Boolean,
      simpleMode: Boolean,
      language: String,
      safeNumbersCsv: String,
      vibrationEnabled: Boolean,
      autoListen: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      CallOverlayManager.configure(
        ctx,
        enabled,
        unknownOnly,
        autoExpand,
        simpleMode,
        language,
        safeNumbersCsv,
        vibrationEnabled,
        autoListen
      )
      true
    }

    Function("showCallOverlay") {
      callerLabel: String,
      callerNumber: String,
      riskScore: Int,
      tier: String,
      scamTypeLabel: String,
      topReason: String,
      route: String,
      expanded: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      if (!CallOverlayManager.canDrawOverlays(ctx)) return@Function false
      CallOverlayManager.showListening(
        ctx,
        callerLabel,
        callerNumber,
        riskScore,
        tier,
        scamTypeLabel,
        topReason,
        route,
        expanded
      )
      true
    }

    Function("updateCallOverlay") {
      riskScore: Int,
      tier: String,
      scamTypeLabel: String,
      topReason: String,
      route: String,
      cantHear: Boolean,
      frozen: Boolean,
      level: Double ->
      val ctx = appContext.reactContext ?: return@Function false
      Log.i(
        "PauseOverlay",
        "JS -> native score=$riskScore tier=$tier route=$route cantHear=$cantHear frozen=$frozen level=${String.format("%.2f", level)}"
      )
      mainHandler.post {
        CallOverlayManager.update(
          ctx,
          riskScore,
          tier,
          scamTypeLabel,
          topReason,
          route,
          cantHear,
          frozen,
          level
        )
      }
      true
    }

    Function("injectOverlayTranscript") { text: String ->
      OverlayCallSession.injectTranscript(text)
    }

    Function("showCallOverlaySummary") { riskScore: Int, tier: String, id: String ->
      val ctx = appContext.reactContext ?: return@Function false
      if (!CallOverlayManager.canDrawOverlays(ctx)) return@Function false
      mainHandler.post { CallOverlayManager.showSummary(ctx, riskScore, tier, id) }
      true
    }

    Function("hideCallOverlay") {
      val ctx = appContext.reactContext ?: return@Function Unit
      CallOverlayManager.hide(ctx)
    }

    Function("dismissCallOverlay") {
      val ctx = appContext.reactContext ?: return@Function Unit
      CallOverlayManager.dismissForThisCall(ctx)
    }

    Function("isCallOverlayVisible") {
      CallOverlayManager.isVisible()
    }

    Function("canDrawCallOverlays") {
      val ctx = appContext.reactContext ?: return@Function false
      CallOverlayManager.canDrawOverlays(ctx)
    }

    Function("openCallOverlaySettings") {
      openSettingsScreen(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, includePackage = true)
    }

    Function("setSpeakerphoneOn") { on: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      CallOverlayManager.setSpeakerphoneOn(ctx, on)
    }

    Function("getTelephonyCallState") {
      val ctx = appContext.reactContext ?: return@Function "idle"
      CallOverlayManager.getCallState(ctx)
    }

    Function("getLastIncomingCallInfo") {
      mapOf(
        "number" to PauseCallScreeningService.lastIncomingNumber,
        "isKnown" to PauseCallScreeningService.lastIncomingWasKnown,
        "timestamp" to PauseCallScreeningService.lastIncomingAt.toDouble()
      )
    }

    Function("deleteChunkFile") { path: String ->
      PauseAccessibilityService.deleteChunkFile(path)
    }

    Function("setDebugAudioCapture") { enabled: Boolean ->
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.setDebugAudioCapture(ctx, enabled)
    }

    Function("isDebugAudioCaptureEnabled") {
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.isDebugAudioCaptureEnabled(ctx)
    }

    Function("listDebugAudioFiles") {
      PauseAccessibilityService.listDebugAudioFiles()
    }

    Function("shareDebugAudio") {
      val ctx = appContext.reactContext ?: return@Function false
      PauseAccessibilityService.shareDebugAudio(ctx, appContext.currentActivity)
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
              "altTranscript" to res.altTranscript,
              "confidence" to res.confidence,
              "engine" to "vosk",
              "modelLang" to res.modelLang,
              "keywordHits" to res.keywordHits,
              "format" to (res.format ?: emptyMap<String, Any>())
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
      if (!OverlayCallSession.hasSessions()) {
        PauseAccessibilityService.requestStopCapture()
        appContext.reactContext?.let { PauseAccessibilityService.clearChunkCache(it) }
      }
      val closingTranscriber = transcriber
      transcriber = null
      voskExecutor.execute { closingTranscriber?.release() }
      voskExecutor.shutdown()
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
    val intents = mutableListOf<Intent>()
    intents.add(
      Intent(action).apply {
        if (includePackage) {
          data = Uri.parse("package:${ctx.packageName}")
        }
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
    )
    // Some OEMs hide the package-scoped page; retry with the generic one.
    if (action == Settings.ACTION_MANAGE_OVERLAY_PERMISSION) {
      intents.add(Intent(action).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) })
    }

    for (intent in intents) {
      try {
        val activity = appContext.currentActivity
        if (activity != null && !activity.isFinishing) {
          activity.startActivity(intent)
        } else {
          ctx.startActivity(intent)
        }
        return true
      } catch (_: Exception) {
        // Try the next fallback.
      }
    }
    return false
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
    @Volatile private var activeModuleRef: WeakReference<PauseAudioModule>? = null

    @Volatile
    private var lastDispatchedRoute: String? = null

    fun dispatchChunk(path: String) {
      if (OverlayCallSession.send("chunk", path)) return
      activeModuleRef?.get()?.emitEvent("onChunk", mapOf("path" to path))
    }

    fun dispatchLevel(db: Double) {
      // Queue it for the headless overlay session first (the emitter may be absent in a
      // background React context), then notify any foreground orb listeners.
      OverlayCallSession.sendLevel(db)
      activeModuleRef?.get()?.emitEvent("onLevel", mapOf("db" to db))
    }

    fun dispatchBands(bands: List<Double>) {
      activeModuleRef?.get()?.emitEvent("onBands", mapOf("bands" to bands))
    }

    fun dispatchError(message: String) {
      if (OverlayCallSession.send("error", message)) return
      activeModuleRef?.get()?.emitEvent("onError", mapOf("message" to message))
    }

    fun dispatchCaptureStopped(reason: String) {
      if (OverlayCallSession.send("end", reason)) return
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

    fun dispatchOverlayAction(action: String) {
      if (OverlayCallSession.send(action)) return
      activeModuleRef?.get()?.emitEvent(
        "onCallOverlayAction",
        mapOf("action" to action, "timestamp" to System.currentTimeMillis().toDouble())
      )
    }
  }
}
