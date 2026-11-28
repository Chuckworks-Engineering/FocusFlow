package com.smith8ca.focusflow.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Draws the Today widget from the JSON the app last saved (see todayWidgetData() in
 * src/domain/widget.ts). The widget can't run app code, so it only shows what it was given;
 * when that's from an earlier day it asks you to open the app instead of showing stale items.
 */
object TodayWidget {
  private const val PREFS = "focusflow_widget"
  private const val KEY = "today"
  private const val MAX_ROWS = 5

  private val rowIds = intArrayOf(R.id.focusflow_widget_row0, R.id.focusflow_widget_row1, R.id.focusflow_widget_row2, R.id.focusflow_widget_row3, R.id.focusflow_widget_row4)
  private val titleIds = intArrayOf(R.id.focusflow_widget_row0_title, R.id.focusflow_widget_row1_title, R.id.focusflow_widget_row2_title, R.id.focusflow_widget_row3_title, R.id.focusflow_widget_row4_title)
  private val detailIds = intArrayOf(R.id.focusflow_widget_row0_detail, R.id.focusflow_widget_row1_detail, R.id.focusflow_widget_row2_detail, R.id.focusflow_widget_row3_detail, R.id.focusflow_widget_row4_detail)

  fun save(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
    if (ids.isNotEmpty()) render(context, manager, ids)
  }

  fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = build(context)
    for (id in ids) manager.updateAppWidget(id, views)
  }

  private fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.focusflow_widget_today)
    val data = try {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)?.let { JSONObject(it) }
    } catch (e: Exception) {
      null
    }
    val scheme = data?.optString("scheme")?.takeIf { it.isNotEmpty() } ?: "focusflow"

    views.setOnClickPendingIntent(R.id.focusflow_widget_header, link(context, "$scheme://today", 0))
    views.setOnClickPendingIntent(R.id.focusflow_widget_add, link(context, "$scheme://new", 1))
    views.setOnClickPendingIntent(R.id.focusflow_widget_message, link(context, "$scheme://today", 0))

    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val current = data != null && data.optString("date") == today
    val items = if (current) data!!.optJSONArray("items") else null
    val count = if (current) data!!.optInt("count") else 0

    views.setTextViewText(R.id.focusflow_widget_count, if (current && count > 0) count.toString() else "")
    if (current && data!!.optBoolean("overdue")) {
      views.setTextColor(R.id.focusflow_widget_count, context.getColor(R.color.focusflow_widget_overdue))
    } else {
      views.setTextColor(R.id.focusflow_widget_count, context.getColor(R.color.focusflow_widget_accent))
    }

    val shown = minOf(items?.length() ?: 0, MAX_ROWS)
    for (i in 0 until MAX_ROWS) {
      if (i >= shown) {
        views.setViewVisibility(rowIds[i], View.GONE)
        continue
      }
      val item = items!!.getJSONObject(i)
      views.setViewVisibility(rowIds[i], View.VISIBLE)
      views.setTextViewText(titleIds[i], item.optString("title"))
      views.setTextViewText(detailIds[i], item.optString("detail"))
      views.setTextColor(
        detailIds[i],
        context.getColor(if (item.optBoolean("overdue")) R.color.focusflow_widget_overdue else R.color.focusflow_widget_text_secondary),
      )
      views.setOnClickPendingIntent(rowIds[i], link(context, "$scheme://task/${Uri.encode(item.optString("id"))}", 10 + i))
    }

    val message = when {
      !current -> context.getString(R.string.focusflow_widget_open)
      count == 0 -> context.getString(R.string.focusflow_widget_empty)
      count > shown -> "+${count - shown} more"
      else -> null
    }
    views.setViewVisibility(R.id.focusflow_widget_message, if (message == null) View.GONE else View.VISIBLE)
    if (message != null) views.setTextViewText(R.id.focusflow_widget_message, message)
    return views
  }

  /** Opens a FocusFlow link (handled by the app's router). Request codes keep the intents distinct. */
  private fun link(context: Context, url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
