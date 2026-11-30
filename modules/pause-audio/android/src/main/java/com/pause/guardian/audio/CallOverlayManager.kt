package com.pause.guardian.audio

import android.animation.ValueAnimator
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import android.content.Context
import android.content.SharedPreferences
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.telephony.TelephonyManager
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.View.MeasureSpec
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Truecaller-style floating call card drawn with WindowManager.
 *
 * It is deliberately built from plain native views (not a React screen) so it appears
 * immediately, works while the app is closed, and can keep the Accessibility overlay
 * on top during a cellular call.
 */
object CallOverlayManager {
  private enum class CardState { HIDDEN, RINGING, LISTENING, EXPANDED, SUMMARY }

  private const val PREFS_NAME = "pause_call_overlay"
  private const val KEY_ENABLED = "enabled"
  private const val KEY_UNKNOWN_ONLY = "unknown_only"
  private const val KEY_AUTO_EXPAND = "auto_expand"
  private const val KEY_SIMPLE = "simple_mode"
  private const val KEY_LANGUAGE = "language"
  private const val KEY_SAFE_NUMBERS = "safe_numbers"
  private const val KEY_VIBRATION = "vibration"
  private const val KEY_X = "card_x"
  private const val KEY_Y = "card_y"

  private val mainHandler = Handler(Looper.getMainLooper())

  private var appContext: Context? = null
  private var windowManager: WindowManager? = null
  @Volatile private var cardView: LinearLayout? = null
  private var cardParams: WindowManager.LayoutParams? = null
  private var dismissView: TextView? = null
  private var breathingAnimator: ValueAnimator? = null
  private var summaryRunnable: Runnable? = null
  private var tts: TextToSpeech? = null

  private var state = CardState.HIDDEN
  private var callerLabel = ""
  private var callerNumber = ""
  private var riskScore = 0
  private var tier = "safe"
  private var scamTypeLabel = ""
  private var topReason = ""
  private var route = "speaker"
  private var summaryText = ""
  private var cantHear = false
  private var frozen = false
  private var level = 0.0

  private var summaryId = ""
  private var guideVisible = false
  private var screenedCall = false
  private var observedActive = false
  private val watchCall = object : Runnable {
    override fun run() {
      val ctx = appContext ?: return
      val call = getCallState(ctx)
      if (call != "idle") observedActive = true
      if (call == "offhook" && state == CardState.RINGING && !lastIncomingWasKnown &&
        !dismissedForCall && prefs(ctx).getBoolean("auto_listen", false)) startProtection(ctx, false)
      if (call == "idle" && (observedActive || System.currentTimeMillis() - lastIncomingAt > 8000)) {
        onCallStateChanged(ctx, "idle")
      } else {
        mainHandler.postDelayed(this, 500)
      }
    }
  }

  private var dismissedForCall = false
  private var lastSpokenTier = "safe"
  private var lastRingingSpokenAt = 0L
  private var lastIncomingAt = 0L
  private var lastIncomingWasKnown = false

  private var dragging = false
  private var longPressTriggered = false
  private var downRawX = 0f
  private var downRawY = 0f
  private var dragStartX = 0
  private var dragStartY = 0
  private var longPressRunnable: Runnable? = null

  // ---------------------------------------------------------------------------
  // Public API used by the Expo module and the Accessibility service.
  // ---------------------------------------------------------------------------

  fun canDrawOverlays(context: Context): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)
  }

  fun isEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_ENABLED, true)

  fun configure(
    context: Context,
    enabled: Boolean,
    unknownOnly: Boolean,
    autoExpand: Boolean,
    simpleMode: Boolean,
    language: String,
    safeNumbersCsv: String,
    vibrationEnabled: Boolean,
    autoListen: Boolean
  ) {
    appContext = context.applicationContext
    prefs(context).edit()
      .putBoolean("auto_listen", autoListen)
      .putBoolean(KEY_ENABLED, enabled)
      .putBoolean(KEY_UNKNOWN_ONLY, unknownOnly)
      .putBoolean(KEY_AUTO_EXPAND, autoExpand)
      .putBoolean(KEY_SIMPLE, simpleMode)
      .putString(KEY_LANGUAGE, language)
      .putString(KEY_SAFE_NUMBERS, safeNumbersCsv)
      .putBoolean(KEY_VIBRATION, vibrationEnabled)
      .apply()

    if (!enabled) {
      mainHandler.post { hideNow() }
    }
  }

  /** Called by the CallScreeningService (best path) or the accessibility poll fallback. */
  fun onIncomingCall(context: Context, number: String, isKnownContact: Boolean): Boolean {
    appContext = context.applicationContext
    if (dismissedForCall) return true
    val eligible = !isSafeNumber(context, number) && (!unknownOnly(context) || !isKnownContact)
    screenedCall = true
    lastIncomingAt = System.currentTimeMillis()
    lastIncomingWasKnown = isKnownContact
    mainHandler.removeCallbacks(watchCall)
    mainHandler.postDelayed(watchCall, 500)
    if (!eligible || !isEnabled(context) || !canDrawOverlays(context)) {
      if (state == CardState.RINGING) hideNow()
      return !eligible
    }
    if ((state == CardState.LISTENING || state == CardState.EXPANDED) && observedActive) return true
    summaryRunnable?.let { mainHandler.removeCallbacks(it) }
    summaryId = ""
    guideVisible = false
    val cleanNumber = if (number.equals("Unknown", ignoreCase = true)) "" else number.trim()
    callerNumber = cleanNumber
    callerLabel = if (cleanNumber.isBlank()) "" else maskNumber(cleanNumber)
    riskScore = 0
    tier = "safe"
    scamTypeLabel = ""
    topReason = ""
    cantHear = false
    frozen = false
    level = 0.0
    route = PauseAccessibilityService.detectAudioRoute(context)
    state = CardState.RINGING

    ensureWindow(context)
    if (cardView == null) return false
    render()
    maybeSpeakRinging(context)
    return true
  }

  fun onCallStateChanged(context: Context, callState: String) {
    appContext = context.applicationContext
    when (callState) {
      "ringing", "offhook" -> {
        observedActive = true
        // Without a screening result Android has supplied no caller identity.
        if (!screenedCall && !unknownOnly(context) && !dismissedForCall && cardView == null) {
          onIncomingCall(context, "", false)
        }
      }
      "idle" -> {
        if (screenedCall && !observedActive && System.currentTimeMillis() - lastIncomingAt < 8000) return
        mainHandler.removeCallbacks(watchCall)
        val backgroundId = OverlayCallSession.activeId
        if (backgroundId != null) {
          summaryId = backgroundId
          PauseAccessibilityService.activeInstance?.stopArmedSession("call_ended")
        }
        when (state) {
          CardState.LISTENING, CardState.EXPANDED -> {
            // JS publishes the summary after committing this call's history. Remove stale UI if it stops.
            summaryRunnable?.let { mainHandler.removeCallbacks(it) }
            summaryRunnable = Runnable { hideNow() }.also { mainHandler.postDelayed(it, 5000L) }
          }
          CardState.RINGING -> hideNow()
          else -> Unit
        }
        screenedCall = false
        observedActive = false
        lastRingingSpokenAt = 0L
        PauseCallScreeningService.lastIncomingNumber = ""
        PauseCallScreeningService.lastIncomingWasKnown = false
        PauseCallScreeningService.lastIncomingAt = 0L
        lastIncomingAt = 0L
        lastIncomingWasKnown = false
        dismissedForCall = false
      }
    }
  }

  fun showListening(
    context: Context,
    callerLabelText: String,
    callerNumberText: String,
    initialRisk: Int,
    initialTier: String,
    initialScamType: String,
    initialReason: String,
    currentRoute: String,
    expandNow: Boolean
  ) {
    appContext = context.applicationContext
    if (dismissedForCall || !isEnabled(context)) return
    summaryRunnable?.let { mainHandler.removeCallbacks(it) }
    summaryId = OverlayCallSession.activeId.orEmpty()
    guideVisible = false
    callerLabel = callerLabelText
    callerNumber = callerNumberText
    riskScore = initialRisk
    tier = initialTier
    scamTypeLabel = initialScamType
    topReason = initialReason
    route = currentRoute
    cantHear = false
    frozen = false
    level = 0.0
    lastSpokenTier = initialTier
    state = if (expandNow) CardState.EXPANDED else CardState.LISTENING

    mainHandler.post {
      ensureWindow(context)
      render()
    }
  }

  fun update(
    context: Context,
    newRisk: Int,
    newTier: String,
    newScamType: String,
    newReason: String,
    currentRoute: String,
    newCantHear: Boolean,
    newFrozen: Boolean,
    newLevel: Double
  ) {
    appContext = context.applicationContext
    if (state != CardState.LISTENING && state != CardState.EXPANDED) {
      Log.w("PauseOverlay", "card update ignored: state=$state (not listening)")
      return
    }
    val levelBucket = Math.round(newLevel * 20) / 20.0
    if (riskScore == newRisk && tier == newTier && scamTypeLabel == newScamType &&
      topReason == newReason && route == currentRoute && cantHear == newCantHear &&
      frozen == newFrozen && level == levelBucket
    ) {
      return
    }
    val scoreChanged = riskScore != newRisk
    riskScore = newRisk
    tier = newTier
    scamTypeLabel = newScamType
    topReason = newReason
    route = currentRoute
    cantHear = newCantHear
    frozen = newFrozen
    level = levelBucket
    if (scoreChanged) {
      Log.i("PauseOverlay", "native card received update score=$newRisk tier=$newTier")
    }

    if (cardView == null) return

    val autoExpand = prefs(context).getBoolean(KEY_AUTO_EXPAND, true)
    if (newTier == "red" && lastSpokenTier != "red" && autoExpand) {
      state = CardState.EXPANDED
    }

    if (newTier == "red" && lastSpokenTier != "red") {
      lastSpokenTier = "red"
      if (prefs(context).getBoolean(KEY_VIBRATION, true)) {
        vibrateDanger(context)
      }
      speak(
        context,
        label(
          context,
          "यह धोखाधड़ी लग रहा है। बैंक और पुलिस कभी ओटीपी या पैसे फोन पर नहीं मांगते। फोन काट दीजिए।",
          "This looks like fraud. Banks and police never ask for an OTP or money on the phone. Please hang up."
        )
      )
    } else if (newTier != "red" && newTier != "yellow") {
      lastSpokenTier = "safe"
    }

    mainHandler.post { render() }
  }

  fun onRouteChanged(currentRoute: String) {
    mainHandler.post {
      if (route != currentRoute && (state == CardState.LISTENING || state == CardState.EXPANDED)) {
        route = currentRoute
        render()
      }
    }
  }

  fun showSummary(context: Context, finalRisk: Int, finalTier: String, id: String = summaryId) {
    if (dismissedForCall || cardView == null || !isEnabled(context)) return
    if (summaryId.isNotEmpty() && summaryId != id) return
    if (state == CardState.RINGING || state == CardState.HIDDEN) return
    summaryId = id
    appContext = context.applicationContext
    riskScore = finalRisk
    tier = finalTier
    summaryText = when {
      finalTier == "red" -> label(
        context,
        "संभावित धोखाधड़ी, रिस्क $finalRisk",
        "Likely scam, risk $finalRisk"
      )
      finalTier == "yellow" -> label(context, "सावधानी, रिस्क $finalRisk", "Caution, risk $finalRisk")
      finalRisk == 0 -> label(context, "कॉल समाप्त, रिस्क 0", "Call ended, risk 0")
      else -> label(context, "कम रिस्क, $finalRisk", "Low risk, $finalRisk")
    }
    state = CardState.SUMMARY
    mainHandler.post {
      ensureWindow(context)
      render()
      summaryRunnable?.let { mainHandler.removeCallbacks(it) }
      summaryRunnable = Runnable { hideNow() }.also {
        mainHandler.postDelayed(it, 5_000L)
      }
    }
  }

  fun hide(context: Context) {
    appContext = context.applicationContext
    mainHandler.post { hideNow() }
  }

  fun dismissForThisCall(context: Context) {
    appContext = context.applicationContext
    dismissedForCall = true
    mainHandler.post { hideNow() }
  }

  fun isVisible(): Boolean = cardView != null

  fun setSpeakerphoneOn(context: Context, on: Boolean): Boolean {
    return try {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (on) {
          val speaker = audio.availableCommunicationDevices.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
          }
          if (speaker != null) {
            return audio.setCommunicationDevice(speaker)
          } else {
            @Suppress("DEPRECATION")
            return false
          }
        } else {
          audio.clearCommunicationDevice()
          @Suppress("DEPRECATION")
          audio.isSpeakerphoneOn = false
        }
      } else {
        @Suppress("DEPRECATION")
        audio.isSpeakerphoneOn = on
      }
      detectSpeaker(context) == on
    } catch (_: Exception) {
      false
    }
  }

  private fun detectSpeaker(context: Context) = PauseAccessibilityService.detectAudioRoute(context) == "speaker"

  fun getCallState(context: Context): String {
    val telephony = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    val hasPhonePermission = ContextCompat.checkSelfPermission(
      context,
      android.Manifest.permission.READ_PHONE_STATE
    ) == android.content.pm.PackageManager.PERMISSION_GRANTED

    if (hasPhonePermission && telephony != null) {
      try {
        @Suppress("DEPRECATION")
        when (telephony.callState) {
          TelephonyManager.CALL_STATE_RINGING -> return "ringing"
          TelephonyManager.CALL_STATE_OFFHOOK -> return "offhook"
          TelephonyManager.CALL_STATE_IDLE -> {
            val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            if (audio?.mode == AudioManager.MODE_IN_CALL ||
              audio?.mode == AudioManager.MODE_IN_COMMUNICATION
            ) {
              return "offhook"
            }
            return "idle"
          }
        }
      } catch (_: SecurityException) {
      }
    }

    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    return if (audio?.mode == AudioManager.MODE_IN_CALL || audio?.mode == AudioManager.MODE_IN_COMMUNICATION) {
      "offhook"
    } else {
      "idle"
    }
  }

  // ---------------------------------------------------------------------------
  // Window lifecycle
  // ---------------------------------------------------------------------------

  private fun prefs(context: Context): SharedPreferences {
    return context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  }

  private fun unknownOnly(context: Context): Boolean {
    return prefs(context).getBoolean(KEY_UNKNOWN_ONLY, true)
  }

  private fun simpleMode(context: Context): Boolean {
    return prefs(context).getBoolean(KEY_SIMPLE, false)
  }

  private fun language(context: Context): String {
    return prefs(context).getString(KEY_LANGUAGE, "hi") ?: "hi"
  }

  private fun label(context: Context, hi: String, en: String): String {
    return if (language(context).startsWith("hi", ignoreCase = true)) hi else en
  }

  fun isSafeNumber(context: Context, number: String): Boolean {
    if (number.isBlank()) return false
    val target = number.filter { it.isDigit() }.takeLast(10)
    if (target.length < 7) return false
    val raw = prefs(context).getString(KEY_SAFE_NUMBERS, "") ?: ""
    return raw.split(',', ';', '\n').any { entry ->
      val digits = entry.filter { it.isDigit() }.takeLast(10)
      digits.isNotEmpty() && digits == target
    }
  }

  private fun maskNumber(number: String): String {
    val digits = number.filter { it.isDigit() }
    if (digits.length < 5) return number
    val last10 = digits.takeLast(10)
    return "${last10.take(2)}XXX-${last10.takeLast(3)}"
  }

  private fun dp(context: Context, value: Float): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value,
      context.resources.displayMetrics
    ).toInt()
  }

  private fun ensureWindow(context: Context) {
    if (cardView != null) return
    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
    val root = LinearLayout(context.applicationContext).apply {
      orientation = LinearLayout.VERTICAL
      elevation = dp(context, 12f).toFloat()
    }

    val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    val savedX = prefs(context).getInt(KEY_X, dp(context, 16f))
    val savedY = prefs(context).getInt(KEY_Y, dp(context, 92f))

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = savedX
      y = savedY
    }

    try {
      wm.addView(root, params)
    } catch (_: Exception) {
      return
    }

    windowManager = wm
    cardView = root
    cardParams = params
  }

  private fun hideNow() {
    summaryRunnable?.let { mainHandler.removeCallbacks(it) }
    summaryRunnable = null
    cancelBreathing()
    cancelLongPress()
    hideDismissTarget()
    tts?.stop()
    tts?.shutdown()
    tts = null
    val view = cardView
    cardView = null
    cardParams = null
    state = CardState.HIDDEN
    if (view != null) {
      try {
        windowManager?.removeViewImmediate(view)
      } catch (_: Exception) {
      }
    }
  }

  private fun clampPosition(context: Context) {
    val params = cardParams ?: return
    val screenW = context.resources.displayMetrics.widthPixels
    val screenH = context.resources.displayMetrics.heightPixels
    val width = if (params.width > 0) params.width else cardView?.measuredWidth ?: 0
    val height = if (params.height > 0) params.height else cardView?.height ?: 0
    params.x = params.x.coerceIn(-dp(context, 4f), max(0, screenW - width - dp(context, 4f)))
    params.y = params.y.coerceIn(dp(context, 40f), max(dp(context, 40f), screenH - height - dp(context, 130f)))
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  private data class Palette(
    val dark: Boolean,
    val surface: String,
    val bg: String,
    val ink: String,
    val onInk: String,
    val muted: String,
    val hairline: String,
    val safe: String,
    val safeSoft: String,
    val careful: String,
    val carefulSoft: String,
    val danger: String,
    val dangerBg: String,
    val onDanger: String
  )

  private fun palette(context: Context): Palette {
    val night = (context.resources.configuration.uiMode and
      Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    return if (night) {
      Palette(
        dark = true,
        surface = "#1C1C1A",
        bg = "#121211",
        ink = "#F2EFE8",
        onInk = "#121211",
        muted = "#9A968D",
        hairline = "#2A2926",
        safe = "#4AA880",
        safeSoft = "#162720",
        careful = "#E0A13B",
        carefulSoft = "#282013",
        danger = "#E2584D",
        dangerBg = "#271413",
        onDanger = "#F7F5F0"
      )
    } else {
      Palette(
        dark = false,
        surface = "#FFFFFF",
        bg = "#F7F5F0",
        ink = "#1A1A18",
        onInk = "#F7F5F0",
        muted = "#6E6B64",
        hairline = "#E7E3DA",
        safe = "#1F5C45",
        safeSoft = "#ECF4F0",
        careful = "#B7791F",
        carefulSoft = "#FBF3E4",
        danger = "#B42318",
        dangerBg = "#FBEDEB",
        onDanger = "#F7F5F0"
      )
    }
  }

  private fun riskAccent(pal: Palette, tierName: String): String = when (tierName) {
    "red" -> pal.danger
    "yellow" -> pal.careful
    else -> pal.safe
  }

  private fun riskSoft(pal: Palette, tierName: String): String = when (tierName) {
    "red" -> pal.dangerBg
    "yellow" -> pal.carefulSoft
    else -> pal.safeSoft
  }

  private fun riskLabel(context: Context, tierName: String): String = when (tierName) {
    "red" -> label(context, "खतरा", "High risk")
    "yellow" -> label(context, "सावधान", "Caution")
    else -> label(context, "सुरक्षित", "Safe")
  }

  private fun roundedBackground(context: Context, colorHex: String, strokeHex: String?, radiusDp: Float): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(context, radiusDp).toFloat()
      setColor(Color.parseColor(colorHex))
      if (strokeHex != null) {
        setStroke(dp(context, 1f), Color.parseColor(strokeHex))
      }
    }
  }

  private fun serif(): Typeface = Typeface.create("serif", Typeface.NORMAL)

  private fun textView(
    context: Context,
    text: String,
    sizeSp: Float,
    colorHex: String,
    typeface: Typeface? = null
  ): TextView {
    return TextView(context.applicationContext).apply {
      this.text = text
      setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
      setTextColor(Color.parseColor(colorHex))
      if (typeface != null) setTypeface(typeface)
      includeFontPadding = false
    }
  }

  private fun button(
    context: Context,
    text: String,
    filled: Boolean,
    danger: Boolean,
    big: Boolean,
    onClick: () -> Unit
  ): TextView {
    val pal = palette(context)
    val view = TextView(context.applicationContext).apply {
      this.text = text
      gravity = Gravity.CENTER
      setTextSize(TypedValue.COMPLEX_UNIT_SP, if (big) 18f else 12.5f)
      setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL))
      setPadding(dp(context, 12f), dp(context, if (big) 15f else 10f), dp(context, 12f), dp(context, if (big) 15f else 10f))
      isClickable = true
      isFocusable = true
      contentDescription = text
      if (filled) {
        setTextColor(Color.parseColor(if (danger) pal.onDanger else pal.onInk))
        background = roundedBackground(
          context,
          if (danger) pal.danger else pal.ink,
          null,
          999f
        )
      } else {
        setTextColor(Color.parseColor(if (danger) pal.danger else pal.ink))
        background = roundedBackground(context, pal.surface, if (danger) pal.danger else pal.hairline, 999f)
      }
      setOnClickListener { onClick() }
    }
    return view
  }

  private fun row(context: Context): LinearLayout {
    return LinearLayout(context.applicationContext).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
  }

  private fun addButtonRow(context: Context, parent: LinearLayout, buttons: List<TextView>, gapDp: Float) {
    val row = row(context)
    buttons.forEachIndexed { index, button ->
      val lp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
      if (index > 0) lp.marginStart = dp(context, gapDp)
      row.addView(button, lp)
    }
    parent.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
  }

  private fun render() {
    val context = appContext ?: return
    val root = cardView ?: return
    val params = cardParams ?: return
    val wm = windowManager ?: return
    val pal = palette(context)
    val simple = simpleMode(context)
    val isDanger = tier == "red"

    cancelBreathing()
    root.removeAllViews()
    root.setOnTouchListener(null)

    val screenW = context.resources.displayMetrics.widthPixels
    val maxWidth = min((screenW * 0.90f).toInt(), dp(context, 420f))
    val cardWidth = if (state == CardState.LISTENING) {
      WindowManager.LayoutParams.WRAP_CONTENT
    } else {
      maxWidth
    }
    params.width = cardWidth
    params.height = WindowManager.LayoutParams.WRAP_CONTENT

    root.setPadding(
      dp(context, if (state == CardState.LISTENING) 14f else 18f),
      dp(context, if (state == CardState.LISTENING) 10f else 16f),
      dp(context, if (state == CardState.LISTENING) 16f else 18f),
      dp(context, if (state == CardState.LISTENING) 10f else 16f)
    )

    val radius = if (state == CardState.LISTENING) 999f else 20f
    root.background = roundedBackground(
      context,
      if (isDanger) pal.dangerBg else pal.bg,
      if (isDanger) pal.danger else pal.hairline,
      radius
    )

    when (state) {
      CardState.RINGING -> renderRinging(context, root, pal, simple)
      CardState.LISTENING -> renderListening(context, root, pal)
      CardState.EXPANDED -> renderExpanded(context, root, pal, simple)
      CardState.SUMMARY -> renderSummary(context, root, pal, simple)
      CardState.HIDDEN -> Unit
    }

    val maxHeight = max(dp(context, 80f), context.resources.displayMetrics.heightPixels - dp(context, 170f))
    root.measure(MeasureSpec.makeMeasureSpec(maxWidth, if (cardWidth > 0) MeasureSpec.EXACTLY else MeasureSpec.AT_MOST), MeasureSpec.UNSPECIFIED)
    if (root.measuredHeight > maxHeight) {
      val content = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }
      while (root.childCount > 0) {
        val child = root.getChildAt(0)
        root.removeViewAt(0)
        content.addView(child)
      }
      root.addView(android.widget.ScrollView(context).apply { addView(content) })
      params.height = maxHeight
    } else params.height = root.measuredHeight
    clampPosition(context)
    try {
      wm.updateViewLayout(root, params)
    } catch (_: Exception) {
    }
  }

  private fun buildLogo(context: Context, pal: Palette): TextView {
    return TextView(context.applicationContext).apply {
      text = "P"
      gravity = Gravity.CENTER
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      setTypeface(serif(), Typeface.BOLD)
      setTextColor(Color.parseColor(pal.onInk))
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor(pal.ink))
      }
      val size = dp(context, 26f)
      layoutParams = LinearLayout.LayoutParams(size, size).apply {
        marginEnd = dp(context, 8f)
      }
    }
  }

  private fun startProtection(context: Context, userInitiated: Boolean) {
    if (OverlayCallSession.begin(context, callerNumber)) {
      summaryId = OverlayCallSession.activeId.orEmpty()
      showListening(context, callerLabel, callerNumber, 0, "safe", "", "", PauseAccessibilityService.detectAudioRoute(context), false)
    } else if (userInitiated) {
      Toast.makeText(context, label(context, "Pause में माइक्रोफ़ोन और Accessibility चालू करें।", "Enable microphone and accessibility in Pause."), Toast.LENGTH_LONG).show()
      openPause(context, "setup")
    }
  }

  private fun renderRinging(context: Context, root: LinearLayout, pal: Palette, simple: Boolean) {
    val header = row(context)
    header.addView(buildLogo(context, pal))
    val title = textView(context, "Pause", 17f, pal.ink, serif())
    header.addView(title, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    attachDrag(header, null)
    root.addView(header, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

    val headline = textView(
      context,
      if (lastIncomingWasKnown) label(context, "संपर्क", "Known contact") else label(context, "अनजान नंबर", "Unknown number"),
      if (simple) 24f else 21f,
      pal.ink,
      serif()
    )
    root.addView(headline, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
      topMargin = dp(context, 12f)
    })

    if (callerLabel.isNotBlank()) {
      val sub = textView(context, callerLabel, if (simple) 15f else 13f, pal.muted)
      root.addView(sub, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 4f)
      })
    }

    val protect = button(
      context,
      label(context, "इस कॉल को सुरक्षित करें", "Protect this call"),
      filled = true,
      danger = false,
      big = simple
    ) {
      startProtection(context, true)
    }
    val ignore = button(
      context,
      label(context, "नज़रअंदाज़ करें", "Ignore"),
      filled = false,
      danger = false,
      big = simple
    ) {
      PauseAudioModule.dispatchOverlayAction("ignore")
      dismissedForCall = true
      hideNow()
    }

    if (simple) {
      val column = LinearLayout(context.applicationContext).apply {
        orientation = LinearLayout.VERTICAL
      }
      column.addView(protect, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
      column.addView(ignore, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 8f)
      })
      root.addView(column, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 14f)
      })
    } else {
      addButtonRow(context, root, listOf(protect, ignore), 8f)
      root.getChildAt(root.childCount - 1).let {
        (it.layoutParams as LinearLayout.LayoutParams).topMargin = dp(context, 14f)
      }
    }
  }

  private fun renderListening(context: Context, root: LinearLayout, pal: Palette) {
    val accent = riskAccent(pal, tier)
    val pillRow = row(context)
    val dot = textView(context, "●", 13f, accent)
    pillRow.addView(dot, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
      marginEnd = dp(context, 8f)
    })

    val labelView = textView(context, "Pause", 13f, pal.ink)
    labelView.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL))
    pillRow.addView(labelView, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))

    val risk = textView(context, "· ${riskLabel(context, tier)} $riskScore", 13f, accent)
    risk.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL))
    risk.setPadding(dp(context, 6f), 0, 0, 0)
    pillRow.addView(risk, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))

    // Heartbeat: a small live level bar so "no scam words yet" looks different from
    // "not hearing anything at all".
    val meter = RiskBarView(
      context.applicationContext,
      Color.parseColor(pal.hairline),
      Color.parseColor(if (cantHear) pal.muted else accent),
      dp(context, 4f)
    )
    meter.score = if (cantHear) 0 else (level * 100).toInt()
    pillRow.addView(meter, LinearLayout.LayoutParams(dp(context, 42f), dp(context, 4f)).apply {
      marginStart = dp(context, 8f)
    })

    root.addView(pillRow, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    if (frozen) {
      root.addView(textView(context, label(context, "फ़्रोज़न · आवाज़ साफ़ नहीं", "Frozen · unclear audio"), 11f, pal.muted))
    }
    if (topReason.isNotBlank() && riskScore == 0) root.addView(textView(context, topReason, 12f, pal.muted))

    if (cantHear) {
      root.addView(
        textView(
          context,
          label(
            context,
            "कॉलर की आवाज़ नहीं आ रही। स्पीकर चालू करें।",
            "Can't hear the caller. Turn on speaker."
          ),
          12f,
          pal.ink
        ),
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(context, 6f)
        }
      )
      val speaker = button(
        context,
        label(context, "स्पीकर ऑन", "Speaker on"),
        filled = true,
        danger = false,
        big = false
      ) {
        val accepted = setSpeakerphoneOn(context, true)
        onRouteChanged(PauseAccessibilityService.detectAudioRoute(context))
        if (!accepted) {
          Toast.makeText(context, label(context, "फ़ोन स्क्रीन पर स्पीकर चालू करें।", "Turn on Speaker in your phone dialer."), Toast.LENGTH_LONG).show()
        }
      }
      root.addView(speaker, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 6f)
      })
    } else if (route == "earpiece") {
      root.addView(textView(context, label(context, "सिर्फ़ आपकी आवाज़। स्पीकर चालू करें।", "Hearing only you. Tap Speaker on."), 12f, pal.muted))
    }
    startBreathing(dot)

    attachDrag(root, tap = {
      state = CardState.EXPANDED
      render()
    })
  }

  private fun renderExpanded(context: Context, root: LinearLayout, pal: Palette, simple: Boolean) {
    val accent = riskAccent(pal, tier)

    val header = row(context)
    header.addView(buildLogo(context, pal))
    val title = textView(context, "Pause", 18f, pal.ink, serif())
    header.addView(title, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    val badge = textView(context, riskScore.toString(), if (simple) 24f else 20f, accent)
    badge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD))
    header.addView(badge, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    val collapse = textView(context, "⌄", 20f, pal.muted)
    collapse.setPadding(dp(context, 8f), 0, 0, 0)
    header.addView(collapse, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    attachDrag(header, tap = {
      state = CardState.LISTENING
      render()
    })
    root.addView(header, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

    val bar = RiskBarView(context.applicationContext, Color.parseColor(pal.hairline), Color.parseColor(accent), dp(context, 8f))
    bar.score = riskScore
    root.addView(bar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(context, 8f)).apply {
      topMargin = dp(context, 12f)
    })

    val riskLine = textView(context, "${riskLabel(context, tier)} · $riskScore/100", if (simple) 16f else 13f, accent)
    riskLine.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL))
    root.addView(riskLine, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
      topMargin = dp(context, 6f)
    })

    if (scamTypeLabel.isNotBlank()) {
      val type = textView(context, scamTypeLabel, if (simple) 19f else 16f, pal.ink, serif())
      root.addView(type, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 8f)
      })
    }

    if (topReason.isNotBlank()) {
      val reason = textView(context, topReason, if (simple) 15f else 13f, pal.muted)
      reason.maxLines = 2
      root.addView(reason, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 4f)
      })
    }

    if (guideVisible) {
      root.addView(textView(context, label(context, "कॉल काटने के लिए फ़ोन का लाल बटन दबाएं। ↓", "Press the red end-call button on your phone screen. ↓"), 16f, pal.danger))
    }
    if (frozen) {
      root.addView(textView(context, label(context, "फ़्रोज़न · आवाज़ साफ़ नहीं मिल रही", "Frozen · audio is unclear"), 12f, pal.muted))
    }
    if (cantHear) {
      root.addView(
        textView(
          context,
          label(context, "कॉलर की आवाज़ नहीं आ रही। स्पीकर चालू करें।", "Can't hear the caller. Turn on speaker."),
          if (simple) 15f else 13f,
          pal.ink
        )
      )
    }
    if (route != "speaker") {
      val ear = textView(
        context,
        label(
          context,
          "केवल आपकी आवाज़ सुनाई दे रही है। स्पीकर ऑन दबाएं।",
          "Hearing only you. Tap Speaker on."
        ),
        if (simple) 15f else 13f,
        pal.ink
      )
      ear.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL))
      root.addView(ear, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 10f)
      })
    }

    val speaker = button(
      context,
      label(context, "स्पीकर ऑन", "Speaker on"),
      filled = false,
      danger = false,
      big = simple
    ) {
      val accepted = setSpeakerphoneOn(context, true)
      onRouteChanged(PauseAccessibilityService.detectAudioRoute(context))
      if (!accepted) Toast.makeText(context, label(context, "फ़ोन स्क्रीन पर स्पीकर चालू करें।", "Turn on Speaker in your phone dialer."), Toast.LENGTH_LONG).show()
    }
    val safe = button(
      context,
      label(context, "यह सुरक्षित है", "It's safe"),
      filled = false,
      danger = false,
      big = simple
    ) {
      PauseAudioModule.dispatchOverlayAction("safe")
      guideVisible = false
      state = CardState.LISTENING
      render()
    }
    val report = button(
      context,
      label(context, "रिपोर्ट", "Report"),
      filled = false,
      danger = false,
      big = simple
    ) {
      PauseAudioModule.dispatchOverlayAction("report")
      if (OverlayCallSession.activeId == null) openPause(context, "report")
    }
    val hangup = button(
      context,
      if (simple) {
        label(context, "काट दो", "Hang up")
      } else if (tier == "red") {
        label(context, "कॉल काटें", "Hang up")
      } else {
        label(context, "कॉल काटने की गाइड", "Hang up guide")
      },
      filled = true,
      danger = tier == "red",
      big = simple
    ) {
      guideVisible = true
      render()
      PauseAudioModule.dispatchOverlayAction("hangup_guide")
    }
    val family = button(
      context,
      if (simple) label(context, "परिवार", "Family") else label(context, "परिवार को अलर्ट", "Alert family"),
      filled = false,
      danger = false,
      big = simple
    ) {
      PauseAudioModule.dispatchOverlayAction("family")
    }

    if (simple) {
      val column = LinearLayout(context.applicationContext).apply { orientation = LinearLayout.VERTICAL }
      column.addView(speaker, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
      column.addView(hangup, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 8f)
      })
      column.addView(family, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 8f)
      })
      root.addView(column, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
        topMargin = dp(context, 14f)
      })
    } else {
      addButtonRow(context, root, listOf(speaker, safe, report), 8f)
      root.getChildAt(root.childCount - 1).let {
        (it.layoutParams as LinearLayout.LayoutParams).topMargin = dp(context, 14f)
      }
      addButtonRow(context, root, listOf(hangup, family), 8f)
      root.getChildAt(root.childCount - 1).let {
        (it.layoutParams as LinearLayout.LayoutParams).topMargin = dp(context, 8f)
      }
    }
  }

  private fun openPause(context: Context, path: String): Boolean {
    return try {
      context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("pause://call-card/$path")).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      })
      true
    } catch (_: android.content.ActivityNotFoundException) {
      false
    }
  }

  private fun renderSummary(context: Context, root: LinearLayout, pal: Palette, simple: Boolean) {
    val headline = textView(
      context,
      summaryText.ifBlank {
        label(context, "कॉल खत्म, रिस्क $riskScore", "Call ended, risk $riskScore")
      },
      if (simple) 23f else 19f,
      if (tier == "red") pal.danger else pal.ink,
      serif()
    )
    root.addView(headline, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

    val details = button(
      context,
      label(context, "विवरण देखें", "Details"),
      filled = true,
      danger = false,
      big = simple
    ) {
      if (openPause(context, "details/" + Uri.encode(summaryId))) hideNow()
    }
    root.addView(details, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
      topMargin = dp(context, 12f)
    })
  }

  private fun startBreathing(dot: TextView) {
    cancelBreathing()
    val animator = ValueAnimator.ofFloat(0.35f, 1f).apply {
      duration = 900L
      repeatMode = ValueAnimator.REVERSE
      repeatCount = ValueAnimator.INFINITE
      addUpdateListener { dot.alpha = it.animatedValue as Float }
    }
    animator.start()
    breathingAnimator = animator
  }

  private fun cancelBreathing() {
    try {
      breathingAnimator?.cancel()
    } catch (_: Exception) {
    }
    breathingAnimator = null
  }

  // ---------------------------------------------------------------------------
  // Drag, snap, dismiss target
  // ---------------------------------------------------------------------------

  private fun attachDrag(view: View, tap: (() -> Unit)?) {
    view.setOnTouchListener { _, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          downRawX = event.rawX
          downRawY = event.rawY
          dragStartX = cardParams?.x ?: 0
          dragStartY = cardParams?.y ?: 0
          dragging = false
          longPressTriggered = false
          longPressRunnable?.let { mainHandler.removeCallbacks(it) }
          longPressRunnable = Runnable {
            longPressTriggered = true
            beginDrag(dismissMode = true)
          }.also { mainHandler.postDelayed(it, 380L) }
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = event.rawX - downRawX
          val dy = event.rawY - downRawY
          if (!dragging && (abs(dx) > dp(view.context, 6f) || abs(dy) > dp(view.context, 6f))) {
            dragging = true
            cancelLongPress()
            beginDrag(dismissMode = false)
          }
          if (dragging) {
            moveCard(dx, dy)
          }
          true
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          cancelLongPress()
          if (dragging) {
            endDrag(event.rawX, event.rawY)
          } else if (event.actionMasked == MotionEvent.ACTION_UP && !longPressTriggered) {
            tap?.invoke()
          }
          true
        }
        else -> false
      }
    }
  }

  private fun cancelLongPress() {
    longPressRunnable?.let { mainHandler.removeCallbacks(it) }
    longPressRunnable = null
  }

  private fun beginDrag(dismissMode: Boolean) {
    dragging = true
    if (dismissMode) {
      showDismissTarget()
    }
    cardView?.alpha = 0.96f
  }

  private fun moveCard(dx: Float, dy: Float) {
    val context = appContext ?: return
    val params = cardParams ?: return
    val root = cardView ?: return
    val wm = windowManager ?: return
    params.x = dragStartX + dx.toInt()
    params.y = dragStartY + dy.toInt()
    clampPosition(context)
    try {
      wm.updateViewLayout(root, params)
    } catch (_: Exception) {
    }
  }

  private fun endDrag(rawX: Float, rawY: Float) {
    val context = appContext ?: return
    dragging = false
    cardView?.alpha = 1f
    val dropOnTarget = longPressTriggered && isOverDismiss(context, rawX, rawY)
    hideDismissTarget()

    if (dropOnTarget) {
      dismissedForCall = true
      hideNow()
      PauseAudioModule.dispatchOverlayAction("dismissed")
      return
    }

    val params = cardParams ?: return
    val wm = windowManager ?: return
    val root = cardView ?: return
    val screenW = context.resources.displayMetrics.widthPixels
    val screenH = context.resources.displayMetrics.heightPixels
    val width = if (params.width > 0) params.width else root.width
    val height = if (root.height > 0) root.height else dp(context, 120f)

    params.x = if (params.x + width / 2 < screenW / 2) {
      dp(context, 8f)
    } else {
      max(dp(context, 8f), screenW - width - dp(context, 8f))
    }
    params.y = params.y.coerceIn(
      dp(context, 40f),
      max(dp(context, 40f), screenH - height - dp(context, 140f))
    )
    try {
      wm.updateViewLayout(root, params)
    } catch (_: Exception) {
    }
    prefs(context).edit().putInt(KEY_X, params.x).putInt(KEY_Y, params.y).apply()
  }

  private fun showDismissTarget() {
    if (dismissView != null) return
    val context = appContext ?: return
    val wm = windowManager ?: return
    val target = TextView(context.applicationContext).apply {
      text = "✕"
      gravity = Gravity.CENTER
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
      setTextColor(Color.parseColor("#F7F5F0"))
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#B42318"))
      }
    }
    val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }
    val size = dp(context, 62f)
    val params = WindowManager.LayoutParams(
      size,
      size,
      overlayType,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
      y = dp(context, 110f)
    }
    try {
      wm.addView(target, params)
      dismissView = target
    } catch (_: Exception) {
    }
  }

  private fun hideDismissTarget() {
    val target = dismissView ?: return
    dismissView = null
    try {
      windowManager?.removeViewImmediate(target)
    } catch (_: Exception) {
    }
  }

  private fun isOverDismiss(context: Context, rawX: Float, rawY: Float): Boolean {
    val target = dismissView ?: return false
    val origin = IntArray(2)
    target.getLocationOnScreen(origin)
    val centerX = origin[0] + target.width / 2f
    val centerY = origin[1] + target.height / 2f
    val dx = rawX - centerX
    val dy = rawY - centerY
    return dx * dx + dy * dy <= (dp(context, 80f) * dp(context, 80f))
  }

  // ---------------------------------------------------------------------------
  // Speech & vibration
  // ---------------------------------------------------------------------------

  private fun maybeSpeakRinging(context: Context) {
    if (!simpleMode(context) || lastIncomingWasKnown || lastRingingSpokenAt != 0L) return
    lastRingingSpokenAt = System.currentTimeMillis()
    speak(
      context,
      label(
        context,
        "अनजान नंबर। उठाने के बाद स्पीकर ऑन कीजिए।",
        "Unknown number. Turn on speaker after answering."
      )
    )
  }

  private fun speak(context: Context, text: String) {
    if (text.isBlank()) return
    mainHandler.post {
      try {
        tts?.stop()
        tts?.shutdown()
      } catch (_: Exception) {
      }
      var engine: TextToSpeech? = null
      engine = TextToSpeech(context.applicationContext) { status ->
        if (status == TextToSpeech.SUCCESS) {
          try {
            val active = engine ?: return@TextToSpeech
            active.language = if (language(context).startsWith("hi", ignoreCase = true)) {
              Locale("hi", "IN")
            } else {
              Locale("en", "IN")
            }
            active.setSpeechRate(0.95f)
            active.setAudioAttributes(
              AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            )
            active.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pause_call_overlay")
          } catch (_: Exception) {
          }
        }
      }
      tts = engine
    }
  }

  private fun vibrateDanger(context: Context) {
    try {
      val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        vm?.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
      }
      if (vibrator?.hasVibrator() == true) {
        val pattern = longArrayOf(0, 450, 150, 450, 150, 450)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
        } else {
          @Suppress("DEPRECATION")
          vibrator.vibrate(pattern, -1)
        }
      }
    } catch (_: Exception) {
    }
  }

  /** Small rounded risk meter used inside the expanded card. */
  private class RiskBarView(
    context: Context,
    trackColor: Int,
    fillColor: Int,
    private val barHeight: Int
  ) : View(context) {
    var score: Int = 0
      set(value) {
        field = value.coerceIn(0, 100)
        invalidate()
      }

    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = trackColor
      style = Paint.Style.FILL
    }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = fillColor
      style = Paint.Style.FILL
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
      val width = MeasureSpec.getSize(widthMeasureSpec)
      setMeasuredDimension(width, barHeight)
    }

    override fun onDraw(canvas: Canvas) {
      val radius = barHeight / 2f
      canvas.drawRoundRect(RectF(0f, 0f, width.toFloat(), barHeight.toFloat()), radius, radius, trackPaint)
      val fillWidth = width * (score / 100f)
      if (fillWidth > 0f) {
        canvas.drawRoundRect(RectF(0f, 0f, fillWidth, barHeight.toFloat()), radius, radius, fillPaint)
      }
    }
  }
}
