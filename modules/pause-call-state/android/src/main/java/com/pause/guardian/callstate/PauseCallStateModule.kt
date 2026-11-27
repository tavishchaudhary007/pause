package com.pause.guardian.callstate

import android.Manifest
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PauseCallStateModule : Module() {
  private var telephonyCallback: TelephonyCallback? = null
  @Suppress("DEPRECATION")
  private var legacyPhoneStateListener: PhoneStateListener? = null
  private var isListening = false

  override fun definition() = ModuleDefinition {
    Name("PauseCallState")

    Events("onCallStateChanged")

    Function("getSnapshot") {
      buildSnapshot(null)
    }

    Function("startCallStateListener") {
      startListener()
    }

    Function("stopCallStateListener") {
      stopListener()
    }

    Function("startForegroundListening") { title: String, body: String ->
      startForegroundService(title, body)
    }

    Function("stopForegroundListening") {
      stopForegroundService()
    }

    Function("showLocalAlertNotification") { title: String, body: String ->
      postLocalAlertNotification(title, body)
    }

    OnDestroy {
      stopListener()
    }
  }

  private fun hasPermission(context: Context, permission: String): Boolean {
    return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
  }

  private fun startForegroundService(title: String, body: String): Boolean {
    val context = appContext.reactContext ?: return false
    if (!hasPermission(context, Manifest.permission.RECORD_AUDIO)) {
      return false
    }
    return try {
      val intent = Intent(context, PauseForegroundService::class.java).apply {
        putExtra(PauseForegroundService.EXTRA_TITLE, title)
        putExtra(PauseForegroundService.EXTRA_BODY, body)
      }
      ContextCompat.startForegroundService(context, intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun stopForegroundService() {
    val context = appContext.reactContext ?: return
    try {
      context.stopService(Intent(context, PauseForegroundService::class.java))
    } catch (_: Exception) {}
  }

  private fun postLocalAlertNotification(title: String, body: String): Boolean {
    val context = appContext.reactContext ?: return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      !hasPermission(context, Manifest.permission.POST_NOTIFICATIONS)
    ) {
      return false
    }
    return try {
      PauseForegroundService.createListeningChannel(context)
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return false
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      } else {
        PendingIntent.FLAG_UPDATE_CURRENT
      }
      val pendingIntent = if (launchIntent != null) {
        PendingIntent.getActivity(context, 1, launchIntent, pendingFlags)
      } else null

      val notif = NotificationCompat.Builder(context, PauseForegroundService.CHANNEL_ALERT_ID)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setSmallIcon(android.R.drawable.stat_sys_warning)
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .apply {
          if (pendingIntent != null) setContentIntent(pendingIntent)
        }
        .build()

      manager.notify((System.currentTimeMillis() % 100000).toInt() + 5000, notif)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun mapCallState(state: Int?): String {
    return when (state) {
      TelephonyManager.CALL_STATE_RINGING -> "ringing"
      TelephonyManager.CALL_STATE_OFFHOOK -> "offhook"
      TelephonyManager.CALL_STATE_IDLE -> "idle"
      else -> "unknown"
    }
  }

  private fun mapAudioMode(mode: Int?): String {
    return when (mode) {
      AudioManager.MODE_NORMAL -> "NORMAL"
      AudioManager.MODE_RINGTONE -> "RINGTONE"
      AudioManager.MODE_IN_CALL -> "IN_CALL"
      AudioManager.MODE_IN_COMMUNICATION -> "IN_COMMUNICATION"
      else -> "OTHER($mode)"
    }
  }

  private fun buildSnapshot(overrideCallState: Int?): Map<String, Any> {
    val context = appContext.reactContext
      ?: return mapOf(
        "callState" to "unknown",
        "audioMode" to "UNKNOWN",
        "isSpeakerphoneOn" to false,
        "isMicrophoneMute" to false,
        "hasReadPhoneStatePermission" to false
      )

    val granted = hasPermission(context, Manifest.permission.READ_PHONE_STATE)
    val telephony = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager

    val rawCallState = when {
      overrideCallState != null -> overrideCallState
      granted && telephony != null -> {
        try {
          @Suppress("DEPRECATION")
          telephony.callState
        } catch (_: SecurityException) {
          null
        }
      }
      else -> null
    }

    val isSpeaker = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && audio != null) {
        audio.communicationDevice?.type == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER ||
          @Suppress("DEPRECATION") audio.isSpeakerphoneOn
      } else {
        @Suppress("DEPRECATION")
        audio?.isSpeakerphoneOn ?: false
      }
    } catch (_: Exception) {
      false
    }

    return mapOf(
      "callState" to mapCallState(rawCallState),
      "audioMode" to mapAudioMode(audio?.mode),
      "isSpeakerphoneOn" to isSpeaker,
      "isMicrophoneMute" to (audio?.isMicrophoneMute ?: false),
      "hasReadPhoneStatePermission" to granted
    )
  }

  private fun startListener(): Boolean {
    val context = appContext.reactContext ?: return false
    if (!hasPermission(context, Manifest.permission.READ_PHONE_STATE)) return false
    if (isListening) return true

    val telephony = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
      ?: return false

    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val cb = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
          override fun onCallStateChanged(state: Int) {
            emitSnapshot(state)
          }
        }
        telephony.registerTelephonyCallback(context.mainExecutor, cb)
        telephonyCallback = cb
      } else {
        @Suppress("DEPRECATION")
        val listener = object : PhoneStateListener() {
          @Deprecated("Deprecated in Java")
          override fun onCallStateChanged(state: Int, phoneNumber: String?) {
            emitSnapshot(state)
          }
        }
        @Suppress("DEPRECATION")
        telephony.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
        legacyPhoneStateListener = listener
      }
      isListening = true
      true
    } catch (_: SecurityException) {
      false
    }
  }

  private fun stopListener() {
    val context = appContext.reactContext
    val telephony = context?.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    if (telephony != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        telephonyCallback?.let {
          try {
            telephony.unregisterTelephonyCallback(it)
          } catch (_: Exception) {}
        }
        telephonyCallback = null
      } else {
        @Suppress("DEPRECATION")
        legacyPhoneStateListener?.let {
          try {
            telephony.listen(it, PhoneStateListener.LISTEN_NONE)
          } catch (_: Exception) {}
        }
        legacyPhoneStateListener = null
      }
    }
    isListening = false
  }

  private fun emitSnapshot(callState: Int) {
    try {
      sendEvent("onCallStateChanged", buildSnapshot(callState))
    } catch (_: IllegalArgumentException) {
      // Module may have been destroyed.
    }
  }
}
