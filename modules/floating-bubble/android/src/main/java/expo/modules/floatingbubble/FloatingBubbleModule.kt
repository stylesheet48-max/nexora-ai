package expo.modules.floatingbubble

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs

/**
 * Compact draggable Android `SYSTEM_ALERT_WINDOW` floating bubble showing
 * active NEXORA AI status over other apps and returning to the app on tap.
 */
class FloatingBubbleModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile
  private var bubbleView: TextView? = null

  @Volatile
  private var layoutParams: WindowManager.LayoutParams? = null

  override fun definition() = ModuleDefinition {
    Name("FloatingBubble")

    OnDestroy {
      mainHandler.post { hideInternal() }
    }

    AsyncFunction("hasOverlayPermission") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      Settings.canDrawOverlays(context)
    }

    AsyncFunction("requestOverlayPermission") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (Settings.canDrawOverlays(context)) return@AsyncFunction true
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${context.packageName}"),
      ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
      true
    }

    AsyncFunction("showBubble") { label: String ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      if (!Settings.canDrawOverlays(context)) return@AsyncFunction false
      mainHandler.post { showInternal(context, label) }
      true
    }

    AsyncFunction("updateBubble") { label: String ->
      mainHandler.post { bubbleView?.text = label }
      true
    }

    AsyncFunction("hideBubble") {
      mainHandler.post { hideInternal() }
      true
    }

    AsyncFunction("isShowing") {
      bubbleView != null
    }
  }

  private fun showInternal(context: Context, label: String) {
    val existing = bubbleView
    if (existing != null) {
      existing.text = label
      return
    }
    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      type,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT,
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = 32
      y = 240
    }

    val view = TextView(context).apply {
      text = label.ifBlank { "NEXORA AI" }
      setTextColor(Color.WHITE)
      textSize = 12f
      setPadding(28, 16, 28, 16)
      background = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = 48f
        setColor(Color.parseColor("#1D4ED8"))
        setStroke(2, Color.parseColor("#93C5FD"))
      }
      elevation = 12f
    }

    var startX = 0
    var startY = 0
    var touchX = 0f
    var touchY = 0f
    var moved = false

    view.setOnTouchListener { _, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - touchX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > 8 || abs(dy) > 8) moved = true
          params.x = startX + dx
          params.y = startY + dy
          runCatching { wm.updateViewLayout(view, params) }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            if (launch != null) {
              launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
              context.startActivity(launch)
            }
          }
          true
        }
        else -> false
      }
    }

    runCatching {
      wm.addView(view, params)
      bubbleView = view
      layoutParams = params
    }
  }

  private fun hideInternal() {
    val view: View = bubbleView ?: return
    bubbleView = null
    layoutParams = null
    val wm = view.context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
    runCatching { wm.removeView(view) }
  }
}
