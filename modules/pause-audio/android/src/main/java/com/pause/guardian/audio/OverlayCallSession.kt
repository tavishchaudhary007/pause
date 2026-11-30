package com.pause.guardian.audio

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.Promise
import java.io.File
import java.util.ArrayDeque
import java.util.UUID

/** One consumer per protected call. The accessibility service owns recording even without an Activity. */
object OverlayCallSession {
  private class Session {
    val events = ArrayDeque<Map<String, String>>()
    var waiting: Promise? = null
  }

  private val sessions = mutableMapOf<String, Session>()
  @Volatile var activeId: String? = null
    private set

  fun begin(context: Context, number: String): Boolean {
    if (activeId != null) {
      Log.i(TAG, "call event received: reusing active overlay session id=$activeId")
      return true
    }
    val service = PauseAccessibilityService.activeInstance ?: run {
      Log.i(TAG, "call event received but accessibility service is not connected")
      return false
    }
    if (!PauseAccessibilityService.hasMicPermission(context)) {
      Log.i(TAG, "call event received but RECORD_AUDIO is not granted")
      return false
    }
    // Audio has exactly one consumer: the overlay takes over from a foreground capture
    // instead of being silently blocked by it (the old isCapturing() early-return bug).
    if (PauseAccessibilityService.isCapturing()) {
      Log.i(TAG, "ownership: foreground capture active, handing audio over to overlay")
      service.handOverCaptureToOverlay()
    } else {
      Log.i(TAG, "ownership: overlay owns call audio")
    }
    val host = (context.applicationContext as? ReactApplication)?.reactHost ?: run {
      Log.i(TAG, "headless task cannot start: no ReactHost")
      return false
    }
    val id = UUID.randomUUID().toString()
    synchronized(this) {
      sessions[id] = Session()
      activeId = id
    }
    Log.i(TAG, "call event received id=$id number=${if (number.isBlank()) "unknown" else "present"}")
    val data = Arguments.createMap().apply {
      putString("id", id)
      putString("number", number)
      putDouble("startedAt", System.currentTimeMillis().toDouble())
    }
    val config = HeadlessJsTaskConfig("PauseOverlayCall", data, 0, true)
    fun launch(react: ReactContext) {
      Handler(Looper.getMainLooper()).post {
        if (synchronized(this) { sessions.containsKey(id) }) {
          val taskId = HeadlessJsTaskContext.getInstance(react).startTask(config)
          Log.i(TAG, "headless task PauseOverlayCall started id=$id taskId=$taskId")
        }
      }
    }
    val react = host.currentReactContext
    if (react != null) launch(react) else {
      host.addReactInstanceEventListener(object : ReactInstanceEventListener {
        override fun onReactContextInitialized(context: ReactContext) {
          host.removeReactInstanceEventListener(this)
          launch(context)
        }
      })
      host.start()
    }
    if (service.beginArmedSession()) {
      Log.i(TAG, "audio source armed id=$id")
      return true
    }
    Log.i(TAG, "audio source failed to arm id=$id")
    send("end", "capture_failed")
    return false
  }

  /** Developer-panel hook: push text through the exact same headless scoring path. */
  fun injectTranscript(text: String): Boolean {
    val clean = text.trim()
    if (clean.isEmpty()) return false
    Log.i(TAG, "injected transcript for session=${activeId ?: "none"}")
    return send("transcript", clean)
  }

  private var lastLevelSentAt = 0L

  /**
   * Coalesced RMS heartbeat for the headless task. The JS event emitter is not reliable
   * in a background React context, so levels are also queued with the audio events. At
   * most one is queued at a time, and at most one every 500 ms.
   */
  @Synchronized fun sendLevel(db: Double): Boolean {
    val session = sessions[activeId] ?: return false
    val nowMs = System.currentTimeMillis()
    if (nowMs - lastLevelSentAt < LEVEL_INTERVAL_MS) return true
    lastLevelSentAt = nowMs
    val event = mapOf("kind" to "level", "value" to db.toString())
    val pending = session.waiting
    session.waiting = null
    if (pending != null) {
      pending.resolve(event)
    } else {
      // Keep only the freshest heartbeat and never let levels crowd out audio chunks.
      session.events.removeAll { it["kind"] == "level" }
      if (session.events.size < 4) session.events.add(event)
    }
    return true
  }

  @Synchronized fun send(kind: String, value: String = ""): Boolean {
    val session = sessions[activeId] ?: return false
    if (kind != "level") Log.i(TAG, "event -> headless kind=$kind session=$activeId")
    val event = mapOf("kind" to kind, "value" to value)
    val pending = session.waiting
    session.waiting = null
    if (pending != null) pending.resolve(event) else {
      // Bound the raw audio backlog on slow devices and during a cold JS start.
      if (kind == "chunk" && session.events.size >= 16) {
        val oldest = session.events.firstOrNull { it["kind"] == "chunk" }
        if (oldest != null) {
          session.events.remove(oldest)
          oldest["value"]?.let { File(it).delete() }
        }
      }
      session.events.add(event)
    }
    if (kind == "end") activeId = null
    return true
  }

  @Synchronized fun hasSessions() = sessions.isNotEmpty()

  @Synchronized fun next(id: String, promise: Promise) {
    val session = sessions[id]
    if (session == null) {
      promise.resolve(mapOf("kind" to "end", "value" to ""))
      return
    }
    val event = session.events.poll()
    if (event == null) session.waiting = promise else promise.resolve(event)
  }

  @Synchronized fun release(id: String) {
    if (activeId == id) activeId = null
    sessions.remove(id)?.events?.filter { it["kind"] == "chunk" }?.forEach {
      it["value"]?.let { path -> File(path).delete() }
    }
  }

  private const val TAG = "PauseOverlay"
  private const val LEVEL_INTERVAL_MS = 500L
}
