package com.pause.guardian.callstate

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

object FloatingRiskBubbleManager {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var bubbleView: LinearLayout? = null
  private var labelView: TextView? = null
  private var dotView: TextView? = null
  private var layoutParams: WindowManager.LayoutParams? = null

  fun canDrawOverlays(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      Settings.canDrawOverlays(context)
    } else {
      true
    }
  }

  fun showOrUpdate(context: Context, riskScore: Int, label: String, tier: String): Boolean {
    if (!canDrawOverlays(context)) return false
    val appCtx = context.applicationContext

    mainHandler.post {
      try {
        val wm = appCtx.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return@post
        if (bubbleView == null) {
          createBubble(appCtx, wm)
        }
        applyVisualState(appCtx, riskScore, label, tier)
      } catch (_: Exception) {
        // Gracefully ignore overlay permission race conditions.
      }
    }
    return true
  }

  fun hide(context: Context) {
    val appCtx = context.applicationContext
    mainHandler.post {
      val view = bubbleView ?: return@post
      try {
        val wm = appCtx.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
        wm?.removeViewImmediate(view)
      } catch (_: Exception) {
      } finally {
        bubbleView = null
        labelView = null
        dotView = null
        layoutParams = null
      }
    }
  }

  private fun dp(context: Context, value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      context.resources.displayMetrics
    ).toInt()
  }

  private fun createBubble(context: Context, wm: WindowManager) {
    val container = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(context, 12), dp(context, 8), dp(context, 14), dp(context, 8))
      elevation = dp(context, 6).toFloat()
    }

    val dot = TextView(context).apply {
      text = "●"
      textSize = 13f
      setPadding(0, 0, dp(context, 6), 0)
    }

    val text = TextView(context).apply {
      textSize = 14f
      setTextColor(Color.WHITE)
      setSingleLine(true)
    }

    container.addView(dot)
    container.addView(text)

    val windowType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      windowType,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.END
      x = dp(context, 16)
      y = dp(context, 140)
    }

    var startX = 0
    var startY = 0
    var touchX = 0f
    var touchY = 0f
    var moved = false

    container.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (touchX - event.rawX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > 10 || abs(dy) > 10) {
            moved = true
          }
          params.x = startX + dx
          params.y = startY + dy
          try {
            wm.updateViewLayout(container, params)
          } catch (_: Exception) {}
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
              flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            if (launch != null) {
              context.startActivity(launch)
            }
          }
          true
        }
        else -> false
      }
    }

    wm.addView(container, params)
    bubbleView = container
    labelView = text
    dotView = dot
    layoutParams = params
  }

  private fun applyVisualState(context: Context, riskScore: Int, label: String, tier: String) {
    val container = bubbleView ?: return
    val text = labelView ?: return
    val dot = dotView ?: return

    val (bgHex, strokeHex, dotHex) = when (tier) {
      "red" -> Triple("#7F1D1D", "#F87171", "#FCA5A5")
      "yellow" -> Triple("#713F12", "#FACC15", "#FDE047")
      else -> Triple("#0F172A", "#22C55E", "#4ADE80")
    }

    val bg = GradientDrawable().apply {
      cornerRadius = dp(context, 999).toFloat()
      setColor(Color.parseColor(bgHex))
      setStroke(dp(context, 2), Color.parseColor(strokeHex))
    }

    container.background = bg
    dot.setTextColor(Color.parseColor(dotHex))
    text.text = if (label.isNotBlank()) label else "Pause $riskScore"
  }
}
