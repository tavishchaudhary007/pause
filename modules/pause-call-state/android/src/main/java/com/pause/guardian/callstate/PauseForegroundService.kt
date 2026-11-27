package com.pause.guardian.callstate

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

class PauseForegroundService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    createListeningChannel(this)
    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
    wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Pause::ListeningWakeLock")?.apply {
      setReferenceCounted(false)
      acquire(60 * 60 * 1000L)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopSelf()
      return START_NOT_STICKY
    }

    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Pause ON — Listening"
    val body = intent?.getStringExtra(EXTRA_BODY) ?: "Phone speaker par rakhiye. Suraksha chalu hai."
    val notification = buildNotification(title, body)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      ServiceCompat.startForeground(
        this,
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    return START_STICKY
  }

  override fun onDestroy() {
    try {
      if (wakeLock?.isHeld == true) {
        wakeLock?.release()
      }
    } catch (_: Exception) {}
    wakeLock = null
    super.onDestroy()
  }

  private fun buildNotification(title: String, body: String): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    val pendingIntent = if (launchIntent != null) {
      PendingIntent.getActivity(this, 0, launchIntent, pendingFlags)
    } else null

    return NotificationCompat.Builder(this, CHANNEL_LISTENING_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .apply {
        if (pendingIntent != null) setContentIntent(pendingIntent)
      }
      .build()
  }

  companion object {
    const val CHANNEL_LISTENING_ID = "pause_listening_channel"
    const val CHANNEL_ALERT_ID = "pause_alerts_channel"
    const val NOTIFICATION_ID = 4109
    const val ACTION_STOP = "com.pause.guardian.ACTION_STOP_LISTENING"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"

    fun createListeningChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
          ?: return
        val listening = NotificationChannel(
          CHANNEL_LISTENING_ID,
          "Pause Active Listening",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Shows while Pause is listening to protect a call."
        }
        val alerts = NotificationChannel(
          CHANNEL_ALERT_ID,
          "Pause Family & Scam Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "High-priority alerts when a scam risk is detected."
        }
        manager.createNotificationChannel(listening)
        manager.createNotificationChannel(alerts)
      }
    }
  }
}
