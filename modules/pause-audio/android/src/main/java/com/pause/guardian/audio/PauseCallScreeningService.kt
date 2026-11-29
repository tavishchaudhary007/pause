package com.pause.guardian.audio

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.speech.tts.TextToSpeech
import android.telecom.Call
import android.telecom.CallScreeningService
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.Locale

@RequiresApi(Build.VERSION_CODES.Q)
class PauseCallScreeningService : CallScreeningService() {

  private var tts: TextToSpeech? = null
  private val mainHandler = Handler(Looper.getMainLooper())

  override fun onScreenCall(callDetails: Call.Details) {
    if (callDetails.callDirection != Call.Details.DIRECTION_INCOMING) {
      respondToCall(callDetails, CallResponse.Builder().setDisallowCall(false).build())
      return
    }

    val rawNumber = extractPhoneNumber(callDetails)
    val isKnownContact = if (!rawNumber.isNullOrBlank()) {
      isPhoneInContacts(rawNumber)
    } else {
      false
    }

    // Always allow call quickly (well under Android's 5-second CallScreeningService limit).
    respondToCall(callDetails, CallResponse.Builder().setDisallowCall(false).build())

    if (!isKnownContact) {
      val display = rawNumber?.takeIf { it.isNotBlank() } ?: "Unknown"
      lastIncomingNumber = display
      lastIncomingWasKnown = false
      lastIncomingAt = System.currentTimeMillis()
      val handled = CallOverlayManager.onIncomingCall(applicationContext, display, false)
      if (!handled) {
        postUnknownCallerNotification(display)
        speakUnknownCallerWarning()
      }
      PauseAudioModule.dispatchUnknownIncomingCall(display)
    } else if (!rawNumber.isNullOrBlank()) {
      lastIncomingNumber = rawNumber
      lastIncomingWasKnown = true
      lastIncomingAt = System.currentTimeMillis()
      CallOverlayManager.onIncomingCall(applicationContext, rawNumber, true)
    }
  }

  override fun onDestroy() {
    try {
      tts?.stop()
      tts?.shutdown()
    } catch (_: Exception) {
    }
    tts = null
    super.onDestroy()
  }

  private fun extractPhoneNumber(callDetails: Call.Details): String? {
    val direct = callDetails.handle?.schemeSpecificPart?.trim()
    if (!direct.isNullOrEmpty()) return direct
    return callDetails.gatewayInfo?.originalAddress?.schemeSpecificPart?.trim()
  }

  private fun isPhoneInContacts(phoneNumber: String): Boolean {
    val granted = ContextCompat.checkSelfPermission(
      applicationContext,
      Manifest.permission.READ_CONTACTS
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) return false

    return try {
      val uri = Uri.withAppendedPath(
        ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
        Uri.encode(phoneNumber)
      )
      contentResolver.query(
        uri,
        arrayOf(ContactsContract.PhoneLookup._ID),
        null,
        null,
        null
      )?.use { cursor ->
        cursor.moveToFirst()
      } ?: false
    } catch (_: Exception) {
      false
    }
  }

  private fun postUnknownCallerNotification(numberText: String) {
    val hasNotifPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ContextCompat.checkSelfPermission(
        applicationContext,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
    } else {
      true
    }
    if (!hasNotifPerm) return

    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_SCREENING_ID,
        "Pause Unknown Call Screening",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Alerts you when an incoming call is not in your contacts."
      }
      manager.createNotificationChannel(channel)
    }

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val pendingIntent = launchIntent?.let {
      PendingIntent.getActivity(this, 4201, it, pendingFlags)
    }

    val masked = maskPhoneNumber(numberText)
    val title = "Pause • Anjaan number ($masked)"
    val body = ANNOUNCEMENT_TEXT

    val notification = NotificationCompat.Builder(this, CHANNEL_SCREENING_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setSmallIcon(android.R.drawable.stat_sys_warning)
      .setColor(Color.parseColor("#B7791F"))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setAutoCancel(true)
      .apply {
        if (pendingIntent != null) setContentIntent(pendingIntent)
      }
      .build()

    manager.notify(SCREENING_NOTIFICATION_ID, notification)
  }

  private fun speakUnknownCallerWarning() {
    mainHandler.post {
      try {
        tts?.shutdown()
      } catch (_: Exception) {
      }
      var engine: TextToSpeech? = null
      engine = TextToSpeech(applicationContext) { status ->
        if (status == TextToSpeech.SUCCESS) {
          try {
            val active = engine ?: return@TextToSpeech
            active.language = Locale("hi", "IN")
            active.setSpeechRate(0.92f)
            active.setAudioAttributes(
              AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            )
            // Never inspect or pass active.voices (avoids NPE on some OEM Android TTS engines).
            active.speak(ANNOUNCEMENT_TEXT, TextToSpeech.QUEUE_FLUSH, null, "pause_call_screen")
          } catch (_: Exception) {
          }
        }
      }
      tts = engine
    }
  }

  private fun maskPhoneNumber(phone: String): String {
    val digits = phone.filter { it.isDigit() }
    if (digits.length < 5) return phone
    val last10 = digits.takeLast(10)
    return "${last10.take(2)}XXX-${last10.takeLast(3)}"
  }

  companion object {
    const val CHANNEL_SCREENING_ID = "pause_call_screening_channel"
    const val SCREENING_NOTIFICATION_ID = 4115
    const val ANNOUNCEMENT_TEXT = "Anjaan number. Speaker par daal ke Pause chalu kijiye."

    @Volatile
    var lastIncomingNumber: String = ""

    @Volatile
    var lastIncomingWasKnown: Boolean = false

    @Volatile
    var lastIncomingAt: Long = 0L

  }
}
