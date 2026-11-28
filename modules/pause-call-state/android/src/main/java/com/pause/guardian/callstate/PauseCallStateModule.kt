package com.pause.guardian.callstate

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.ContactsContract
import android.provider.Settings
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class PauseCallStateModule : Module() {
  private var telephonyCallback: TelephonyCallback? = null
  @Suppress("DEPRECATION")
  private var legacyPhoneStateListener: PhoneStateListener? = null
  private var isListening = false
  private var pendingContactPromise: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("PauseCallState")

    Events("onCallStateChanged", "onNotificationAction")

    OnCreate {
      activeModuleRef = WeakReference(this@PauseCallStateModule)
    }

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

    Function("updateForegroundListening") { title: String, body: String, riskScore: Int, tier: String ->
      updateForegroundService(title, body, riskScore, tier)
    }

    Function("stopForegroundListening") {
      stopForegroundService()
    }

    Function("showLocalAlertNotification") { title: String, body: String ->
      postLocalAlertNotification(title, body)
    }

    Function("showScamAlertNotification") {
      title: String,
      body: String,
      tier: String,
      vibrate: Boolean,
      includeActions: Boolean,
      hangupLabel: String,
      safeLabel: String,
      reportLabel: String ->
      postScamAlertNotification(
        title = title,
        body = body,
        tier = tier,
        vibrate = vibrate,
        includeActions = includeActions,
        hangupLabel = hangupLabel,
        safeLabel = safeLabel,
        reportLabel = reportLabel
      )
    }

    Function("cancelScamAlertNotification") {
      val context = appContext.reactContext
      val manager = context?.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancel(PauseForegroundService.ALERT_NOTIFICATION_ID)
    }

    Function("canDrawOverlays") {
      val context = appContext.reactContext ?: return@Function false
      FloatingRiskBubbleManager.canDrawOverlays(context)
    }

    Function("openOverlayPermissionSettings") {
      openOverlaySettings()
    }

    Function("showFloatingRiskBubble") { riskScore: Int, label: String, tier: String ->
      val context = appContext.reactContext ?: return@Function false
      FloatingRiskBubbleManager.showOrUpdate(context, riskScore, label, tier)
    }

    Function("hideFloatingRiskBubble") {
      val context = appContext.reactContext ?: return@Function Unit
      FloatingRiskBubbleManager.hide(context)
    }

    Function("deleteLocalFile") { fileUri: String ->
      deleteFileSafely(fileUri)
    }

    AsyncFunction("pickPhoneContact") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      pendingContactPromise?.resolve(null)
      pendingContactPromise = promise
      try {
        val intent = Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI)
        activity.startActivityForResult(intent, PICK_CONTACT_REQUEST_CODE)
      } catch (_: Exception) {
        pendingContactPromise = null
        promise.resolve(null)
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != PICK_CONTACT_REQUEST_CODE) return@OnActivityResult
      val promise = pendingContactPromise ?: return@OnActivityResult
      pendingContactPromise = null

      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(null)
        return@OnActivityResult
      }

      val uri = payload.data?.data
      val context = appContext.reactContext
      if (uri == null || context == null) {
        promise.resolve(null)
        return@OnActivityResult
      }

      try {
        val projection = arrayOf(
          ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
          ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
          if (cursor.moveToFirst()) {
            val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
            val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
            val name = if (nameIdx >= 0) cursor.getString(nameIdx) ?: "" else ""
            val phone = if (numIdx >= 0) cursor.getString(numIdx) ?: "" else ""
            promise.resolve(mapOf("name" to name.trim(), "phone" to phone.trim()))
            return@OnActivityResult
          }
        }
        promise.resolve(null)
      } catch (_: Exception) {
        promise.resolve(null)
      }
    }

    OnDestroy {
      stopListener()
      appContext.reactContext?.let { FloatingRiskBubbleManager.hide(it) }
      if (activeModuleRef?.get() === this@PauseCallStateModule) {
        activeModuleRef = null
      }
    }
  }

  private fun hasPermission(context: Context, permission: String): Boolean {
    return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
  }

  private fun deleteFileSafely(fileUri: String): Boolean {
    return try {
      val path = if (fileUri.startsWith("file://")) {
        Uri.parse(fileUri).path ?: fileUri.removePrefix("file://")
      } else {
        fileUri
      }
      val target = java.io.File(path)
      if (target.exists()) target.delete() else true
    } catch (_: Exception) {
      false
    }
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
        putExtra(PauseForegroundService.EXTRA_RISK_SCORE, 0)
        putExtra(PauseForegroundService.EXTRA_RISK_TIER, "safe")
      }
      ContextCompat.startForegroundService(context, intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun updateForegroundService(
    title: String,
    body: String,
    riskScore: Int,
    tier: String
  ): Boolean {
    val context = appContext.reactContext ?: return false
    if (!hasPermission(context, Manifest.permission.RECORD_AUDIO)) {
      return false
    }
    return try {
      val intent = Intent(context, PauseForegroundService::class.java).apply {
        action = PauseForegroundService.ACTION_UPDATE
        putExtra(PauseForegroundService.EXTRA_TITLE, title)
        putExtra(PauseForegroundService.EXTRA_BODY, body)
        putExtra(PauseForegroundService.EXTRA_RISK_SCORE, riskScore)
        putExtra(PauseForegroundService.EXTRA_RISK_TIER, tier)
      }
      context.startService(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun stopForegroundService() {
    val context = appContext.reactContext ?: return
    try {
      FloatingRiskBubbleManager.hide(context)
      context.stopService(Intent(context, PauseForegroundService::class.java))
    } catch (_: Exception) {}
  }

  private fun openOverlaySettings(): Boolean {
    val context = appContext.reactContext ?: return false
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    return try {
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${context.packageName}")
      ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun triggerAlertVibration(context: Context, pattern: LongArray) {
    try {
      val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        vm?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
      if (vibrator?.hasVibrator() == true) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
        } else {
          @Suppress("DEPRECATION")
          vibrator.vibrate(pattern, -1)
        }
      }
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

  private fun postScamAlertNotification(
    title: String,
    body: String,
    tier: String,
    vibrate: Boolean,
    includeActions: Boolean,
    hangupLabel: String,
    safeLabel: String,
    reportLabel: String
  ): Boolean {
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

      val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      } else {
        PendingIntent.FLAG_UPDATE_CURRENT
      }

      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val contentPending = if (launchIntent != null) {
        PendingIntent.getActivity(context, 10, launchIntent, pendingFlags)
      } else null

      val channelId = if (tier == "red") {
        PauseForegroundService.CHANNEL_URGENT_ALERTS_ID
      } else {
        PauseForegroundService.CHANNEL_ALERT_ID
      }

      val accentColor = if (tier == "red") Color.parseColor("#DC2626") else Color.parseColor("#CA8A04")
      val builder = NotificationCompat.Builder(context, channelId)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setSmallIcon(android.R.drawable.stat_sys_warning)
        .setColor(accentColor)
        .setAutoCancel(true)
        .setOnlyAlertOnce(false)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setPriority(
          if (tier == "red") NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_HIGH
        )
        .apply {
          if (contentPending != null) setContentIntent(contentPending)
          if (vibrate) {
            val pattern = if (tier == "red") {
              longArrayOf(0, 450, 150, 450, 150, 450)
            } else {
              longArrayOf(0, 200, 100, 200)
            }
            setVibrate(pattern)
            triggerAlertVibration(context, pattern)
          }
        }

      if (includeActions) {
        val hangupIntent = Intent(
          Intent.ACTION_VIEW,
          Uri.parse("pause://alert-action/hangup_guide")
        ).apply {
          `package` = context.packageName
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val hangupPending = PendingIntent.getActivity(context, 101, hangupIntent, pendingFlags)

        val safeIntent = Intent(context, PauseNotificationActionReceiver::class.java).apply {
          action = PauseNotificationActionReceiver.ACTION_MARK_SAFE
        }
        val safePending = PendingIntent.getBroadcast(context, 102, safeIntent, pendingFlags)

        val reportIntent = Intent(
          Intent.ACTION_VIEW,
          Uri.parse("pause://alert-action/report")
        ).apply {
          `package` = context.packageName
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val reportPending = PendingIntent.getActivity(context, 103, reportIntent, pendingFlags)

        builder.addAction(0, hangupLabel, hangupPending)
        builder.addAction(0, safeLabel, safePending)
        builder.addAction(0, reportLabel, reportPending)
      }

      manager.notify(PauseForegroundService.ALERT_NOTIFICATION_ID, builder.build())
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

  private fun emitNotificationAction(action: String) {
    try {
      sendEvent("onNotificationAction", mapOf("action" to action))
    } catch (_: IllegalArgumentException) {
      // Module may have been destroyed.
    }
  }

  companion object {
    private const val PICK_CONTACT_REQUEST_CODE = 4217
    private var activeModuleRef: WeakReference<PauseCallStateModule>? = null

    fun dispatchNotificationAction(action: String) {
      activeModuleRef?.get()?.emitNotificationAction(action)
    }
  }
}
