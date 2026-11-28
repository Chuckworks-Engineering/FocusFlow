package com.smith8ca.focusflow.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Draws the FocusFlow widget from the JSON the app last saved (see widgetData() in
 * src/domain/widget.ts): Today or the Inbox, chosen per widget with the tabs in its header.
 * The widget can't run app code, so it only shows what it was given; when that's from an
 * earlier day it asks you to open the app instead of showing stale items.
 */
object TodayWidget {
  private const val PREFS = "focusflow_widget"
  private const val KEY_DATA = "data"
  private const val MAX_ROWS = 5
  const val TODAY = "today"
  const val INBOX = "inbox"

  private val rowIds = intArrayOf(R.id.focusflow_widget_row0, R.id.focusflow_widget_row1, R.id.focusflow_widget_row2, R.id.focusflow_widget_row3, R.id.focusflow_widget_row4)
  private val titleIds = intArrayOf(R.id.focusflow_widget_row0_title, R.id.focusflow_widget_row1_title, R.id.focusflow_widget_row2_title, R.id.focusflow_widget_row3_title, R.id.focusflow_widget_row4_title)
  private val detailIds = intArrayOf(R.id.focusflow_widget_row0_detail, R.id.focusflow_widget_row1_detail, R.id.focusflow_widget_row2_detail, R.id.focusflow_widget_row3_detail, R.id.focusflow_widget_row4_detail)

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(context: Context, json: String) {
    // "today" held the data before the widget had an Inbox tab.
    prefs(context).edit().putString(KEY_DATA, json).remove("today").apply()
  }

  /** Which list a widget shows (Today by default). */
  fun mode(context: Context, widgetId: Int): String = if (prefs(context).getString("mode_$widgetId", TODAY) == INBOX) INBOX else TODAY

  fun setMode(context: Context, widgetId: Int, mode: String) {
    prefs(context).edit().putString("mode_$widgetId", if (mode == INBOX) INBOX else TODAY).apply()
  }

  fun forget(context: Context, widgetIds: IntArray) {
    val edit = prefs(context).edit()
    for (id in widgetIds) edit.remove("mode_$id")
    edit.apply()
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
    if (ids.isNotEmpty()) render(context, manager, ids)
  }

  fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val data = try {
      prefs(context).getString(KEY_DATA, null)?.let { JSONObject(it) }?.takeIf { it.optInt("v") >= 2 }
    } catch (e: Exception) {
      null
    }
    for (id in ids) manager.updateAppWidget(id, build(context, id, data))
  }

  private fun build(context: Context, widgetId: Int, data: JSONObject?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.focusflow_widget_today)
    val scheme = data?.optString("scheme")?.takeIf { it.isNotEmpty() } ?: "focusflow"
    val mode = mode(context, widgetId)
    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val current = data != null && data.optString("date") == today
    val lists = mapOf(TODAY to data?.optJSONObject(TODAY), INBOX to data?.optJSONObject(INBOX))

    // Tabs: the other one switches this widget; the selected one opens that list in the app.
    for ((tab, viewId, label) in listOf(Triple(TODAY, R.id.focusflow_widget_tab_today, R.string.focusflow_widget_title), Triple(INBOX, R.id.focusflow_widget_tab_inbox, R.string.focusflow_widget_inbox))) {
      val list = lists[tab]
      val selected = tab == mode
      views.setTextViewText(viewId, tabText(context, context.getString(label), if (current) list?.optInt("count") ?: 0 else 0, current && list?.optBoolean("overdue") == true, selected))
      views.setTextColor(viewId, context.getColor(if (selected) R.color.focusflow_widget_text else R.color.focusflow_widget_text_secondary))
      views.setInt(viewId, "setBackgroundResource", if (selected) R.drawable.focusflow_widget_tab_active else 0)
      views.setOnClickPendingIntent(viewId, if (selected) link(context, "$scheme://$tab", if (tab == TODAY) 0 else 2) else select(context, widgetId, tab))
    }
    views.setOnClickPendingIntent(R.id.focusflow_widget_add, link(context, "$scheme://new", 1))
    views.setOnClickPendingIntent(R.id.focusflow_widget_message, link(context, "$scheme://$mode", if (mode == TODAY) 0 else 2))

    val list = if (current) lists[mode] else null
    val items = list?.optJSONArray("items")
    val count = list?.optInt("count") ?: 0
    val shown = minOf(items?.length() ?: 0, MAX_ROWS)
    for (i in 0 until MAX_ROWS) {
      if (i >= shown) {
        views.setViewVisibility(rowIds[i], View.GONE)
        continue
      }
      val item = items!!.getJSONObject(i)
      val detail = item.optString("detail")
      views.setViewVisibility(rowIds[i], View.VISIBLE)
      views.setTextViewText(titleIds[i], item.optString("title"))
      views.setTextViewText(detailIds[i], detail)
      views.setViewVisibility(detailIds[i], if (detail.isEmpty()) View.GONE else View.VISIBLE)
      views.setTextColor(
        detailIds[i],
        context.getColor(if (item.optBoolean("overdue")) R.color.focusflow_widget_overdue else R.color.focusflow_widget_text_secondary),
      )
      views.setOnClickPendingIntent(rowIds[i], link(context, "$scheme://task/${Uri.encode(item.optString("id"))}", 10 + i))
    }

    val message = when {
      !current -> context.getString(R.string.focusflow_widget_open)
      count == 0 -> context.getString(if (mode == TODAY) R.string.focusflow_widget_empty else R.string.focusflow_widget_inbox_empty)
      count > shown -> "+${count - shown} more"
      else -> null
    }
    views.setViewVisibility(R.id.focusflow_widget_message, if (message == null) View.GONE else View.VISIBLE)
    if (message != null) views.setTextViewText(R.id.focusflow_widget_message, message)
    return views
  }

  /** "Today 7": bold when selected; the count in red when something is overdue. */
  private fun tabText(context: Context, label: String, count: Int, overdue: Boolean, selected: Boolean): CharSequence {
    val text = if (count > 0) "$label  $count" else label
    val span = SpannableString(text)
    if (selected) span.setSpan(StyleSpan(Typeface.BOLD), 0, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    if (count > 0 && overdue) {
      span.setSpan(ForegroundColorSpan(context.getColor(R.color.focusflow_widget_overdue)), label.length, text.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    }
    return span
  }

  /** Opens a FocusFlow link (handled by the app's router). Request codes keep the intents distinct. */
  private fun link(context: Context, url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Switches one widget to a list, without opening the app. */
  private fun select(context: Context, widgetId: Int, mode: String): PendingIntent {
    val intent = Intent(context, TodayWidgetProvider::class.java).apply {
      action = TodayWidgetProvider.ACTION_SELECT
      // The data makes each widget's and each tab's intent distinct (extras alone don't).
      data = Uri.parse("focusflow-widget://select/$widgetId/$mode")
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      putExtra(TodayWidgetProvider.EXTRA_MODE, mode)
    }
    return PendingIntent.getBroadcast(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
