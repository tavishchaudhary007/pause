package com.pause.guardian.callstate

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class PauseNotificationActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    when (intent?.action) {
      ACTION_MARK_SAFE -> {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        manager?.cancel(PauseForegroundService.ALERT_NOTIFICATION_ID)
        PauseCallStateModule.dispatchNotificationAction("mark_safe")
      }
    }
  }

  companion object {
    const val ACTION_MARK_SAFE = "com.pause.guardian.ACTION_NOTIFICATION_MARK_SAFE"
  }
}
