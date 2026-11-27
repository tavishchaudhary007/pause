package com.pause.guardian.callstate

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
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

    OnDestroy {
      stopListener()
    }
  }

  private fun hasReadPhoneStatePermission(context: Context): Boolean {
    return ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.READ_PHONE_STATE
    ) == PackageManager.PERMISSION_GRANTED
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

    val granted = hasReadPhoneStatePermission(context)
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
    if (!hasReadPhoneStatePermission(context)) return false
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
