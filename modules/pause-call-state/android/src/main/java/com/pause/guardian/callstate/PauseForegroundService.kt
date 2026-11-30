package com.pause.guardian.callstate

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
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
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Pause ON — Listening"
    val body = intent?.getStringExtra(EXTRA_BODY) ?: "Monitoring active call safely."
    val riskScore = intent?.getIntExtra(EXTRA_RISK_SCORE, -1) ?: -1
    val tier = intent?.getStringExtra(EXTRA_RISK_TIER) ?: "safe"
    val notification = buildNotification(title, body, riskScore, tier)

    // Android requires startForeground() after every startForegroundService(),
    // including for update and stop intents, or the app crashes.
    try {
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
    } catch (_: Exception) {
      stopSelf()
      return START_NOT_STICKY
    }

    if (intent?.action == ACTION_STOP) {
      FloatingRiskBubbleManager.hide(this)
      stopForeground(true)
      stopSelf()
      return START_NOT_STICKY
    }

    return START_STICKY
  }

  override fun onDestroy() {
    FloatingRiskBubbleManager.hide(this)
    try {
      if (wakeLock?.isHeld == true) {
        wakeLock?.release()
      }
    } catch (_: Exception) {}
    wakeLock = null
    super.onDestroy()
  }

  private fun buildNotification(
    title: String,
    body: String,
    riskScore: Int,
    tier: String
  ): Notification {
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

    val accentColor = when (tier) {
      "red" -> Color.parseColor("#DC2626")
      "yellow" -> Color.parseColor("#CA8A04")
      else -> Color.parseColor("#16A34A")
    }

    val builder = NotificationCompat.Builder(this, CHANNEL_LISTENING_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setColor(accentColor)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .apply {
        if (riskScore in 0..100) {
          setProgress(100, riskScore, false)
        }
        if (pendingIntent != null) setContentIntent(pendingIntent)
      }

    return builder.build()
  }

  companion object {
    const val CHANNEL_LISTENING_ID = "pause_listening_channel"
    const val CHANNEL_ALERT_ID = "pause_alerts_channel"
    const val CHANNEL_URGENT_ALERTS_ID = "pause_urgent_alerts_channel"
    const val NOTIFICATION_ID = 4109
    const val ALERT_NOTIFICATION_ID = 4110
    const val ACTION_STOP = "com.pause.guardian.ACTION_STOP_LISTENING"
    const val ACTION_UPDATE = "com.pause.guardian.ACTION_UPDATE_LISTENING"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_RISK_SCORE = "riskScore"
    const val EXTRA_RISK_TIER = "riskTier"

    fun createListeningChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
          ?: return
        val listening = NotificationChannel(
          CHANNEL_LISTENING_ID,
          "Pause Active Listening",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Shows live call risk level while Pause is listening."
        }
        val alerts = NotificationChannel(
          CHANNEL_ALERT_ID,
          "Pause Family & Caution Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Heads-up alerts for caution warnings and family notifications."
          enableVibration(true)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        val urgentAlerts = NotificationChannel(
          CHANNEL_URGENT_ALERTS_ID,
          "Pause Urgent Scam Warnings",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Urgent heads-up warnings when high scam risk is detected."
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 450, 150, 450, 150, 450)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(listening)
        manager.createNotificationChannel(alerts)
        manager.createNotificationChannel(urgentAlerts)
      }
    }
  }
}
