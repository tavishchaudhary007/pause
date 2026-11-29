package com.pause.guardian.audio

import android.content.Context
import android.os.Handler
import android.os.Looper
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
    if (activeId != null) return true
    if (PauseAccessibilityService.isCapturing()) return false
    val service = PauseAccessibilityService.activeInstance ?: return false
    if (!PauseAccessibilityService.hasMicPermission(context)) return false
    val host = (context.applicationContext as? ReactApplication)?.reactHost ?: return false
    val id = UUID.randomUUID().toString()
    synchronized(this) {
      sessions[id] = Session()
      activeId = id
    }
    val data = Arguments.createMap().apply {
      putString("id", id)
      putString("number", number)
      putDouble("startedAt", System.currentTimeMillis().toDouble())
    }
    val config = HeadlessJsTaskConfig("PauseOverlayCall", data, 0, true)
    fun launch(react: ReactContext) {
      Handler(Looper.getMainLooper()).post {
        if (synchronized(this) { sessions.containsKey(id) }) {
          HeadlessJsTaskContext.getInstance(react).startTask(config)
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
    if (service.beginArmedSession()) return true
    send("end", "capture_failed")
    return false
  }

  @Synchronized fun send(kind: String, value: String = ""): Boolean {
    val session = sessions[activeId] ?: return false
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
}
