package com.tavish.pause.audio

import android.util.Log
import android.view.accessibility.AccessibilityEvent
import com.pause.guardian.audio.PauseAccessibilityService as CorePauseAccessibilityService

/**
 * Accessibility service that Android can bind (it is declared in the module manifest).
 *
 * The audio capture, call watchers and call card live in the shared
 * [CorePauseAccessibilityService]; this class only adds the lifecycle signal and
 * foreground package tracking on top so the service is discoverable under
 * Settings > Accessibility > Installed apps.
 */
class PauseAccessibilityService : CorePauseAccessibilityService() {

  override fun onServiceConnected() {
    super.onServiceConnected()
    isRunning = true
    Log.i(TAG, "Pause accessibility connected")
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    super.onAccessibilityEvent(event)
    if (event?.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      event.packageName?.toString()?.takeIf { it.isNotBlank() }?.let { foregroundPackage = it }
    }
  }

  override fun onInterrupt() {
    isRunning = false
    super.onInterrupt()
  }

  override fun onDestroy() {
    isRunning = false
    super.onDestroy()
  }

  companion object {
    private const val TAG = "PauseAccessibility"

    /** True while Android has this accessibility service bound. */
    @Volatile
    var isRunning: Boolean = false

    /** Package of the last foreground window, used by Payment Pause. */
    @Volatile
    var foregroundPackage: String? = null
  }
}
