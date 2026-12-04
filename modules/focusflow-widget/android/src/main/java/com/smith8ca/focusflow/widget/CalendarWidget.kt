package com.smith8ca.focusflow.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.text.DateFormatSymbols
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Draws the Forecast calendar widget from the JSON the app last saved (see calendarWidgetData() in
 * src/domain/calendarWidget.ts): a month grid where each day lists its items. The arrows page through
 * the months in the data without the app; tapping a day opens Forecast at that day.
 */
object CalendarWidget {
  private const val PREFS = "focusflow_calendar_widget"
  private const val KEY_DATA = "data"
  private const val MAX_CHIPS = 4

  private val weekdayIds = intArrayOf(
    R.id.focusflow_widget_cal_wd0, R.id.focusflow_widget_cal_wd1, R.id.focusflow_widget_cal_wd2, R.id.focusflow_widget_cal_wd3,
    R.id.focusflow_widget_cal_wd4, R.id.focusflow_widget_cal_wd5, R.id.focusflow_widget_cal_wd6,
  )
  private val chipIds = intArrayOf(R.id.focusflow_widget_cal_chip0, R.id.focusflow_widget_cal_chip1, R.id.focusflow_widget_cal_chip2, R.id.focusflow_widget_cal_chip3)

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(context: Context, json: String) {
    prefs(context).edit().putString(KEY_DATA, json).apply()
  }

  /** Months from the current one that a widget shows (0 = this month). */
  private fun offset(context: Context, widgetId: Int) = prefs(context).getInt("offset_$widgetId", 0)

  /** Moves a widget by `delta` months (0 = back to this month). */
  fun navigate(context: Context, widgetId: Int, delta: Int) {
    val next = if (delta == 0) 0 else offset(context, widgetId) + delta
    prefs(context).edit().putInt("offset_$widgetId", next).apply()
  }

  fun forget(context: Context, widgetIds: IntArray) {
    val edit = prefs(context).edit()
    for (id in widgetIds) edit.remove("offset_$id")
    edit.apply()
  }

  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val ids = manager.getAppWidgetIds(ComponentName(context, CalendarWidgetProvider::class.java))
    if (ids.isNotEmpty()) render(context, manager, ids)
  }

  fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val data = try {
      prefs(context).getString(KEY_DATA, null)?.let { JSONObject(it) }?.takeIf { it.optInt("v") >= 1 }
    } catch (e: Exception) {
      null
    }
    for (id in ids) manager.updateAppWidget(id, build(context, manager, id, data))
  }

  private fun build(context: Context, manager: AppWidgetManager, widgetId: Int, data: JSONObject?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.focusflow_widget_calendar)
    val scheme = data?.optString("scheme")?.takeIf { it.isNotEmpty() } ?: "focusflow"
    val dayKey = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    val monthKey = SimpleDateFormat("yyyy-MM", Locale.US)
    val now = Calendar.getInstance()
    val todayKey = dayKey.format(now.time)
    val current = data != null && data.optString("date") == todayKey
    val days = data?.optJSONObject("days")

    // The month shown: this month moved by the widget's offset, kept within the months in the data.
    val thisMonth = monthIndex(now)
    val first = parseMonth(data?.optString("from")) ?: thisMonth
    val last = parseMonth(data?.optString("to")) ?: thisMonth
    val shown = (thisMonth + offset(context, widgetId)).coerceIn(minOf(first, thisMonth), maxOf(last, thisMonth))
    // Keep the stored offset within the data, so the arrows always move from what's on screen.
    if (shown - thisMonth != offset(context, widgetId)) prefs(context).edit().putInt("offset_$widgetId", shown - thisMonth).apply()
    val month = Calendar.getInstance().apply {
      clear()
      set(shown / 12, shown % 12, 1)
    }

    views.setTextViewText(R.id.focusflow_widget_cal_title, SimpleDateFormat("LLLL yyyy", Locale.getDefault()).format(month.time))
    // The title opens Forecast; away from this month it comes back to it first.
    views.setOnClickPendingIntent(
      R.id.focusflow_widget_cal_title,
      if (shown == thisMonth) link(context, "$scheme://forecast", 2) else navigateIntent(context, widgetId, 0),
    )
    setArrow(context, views, R.id.focusflow_widget_cal_prev, shown > minOf(first, thisMonth), navigateIntent(context, widgetId, -1))
    setArrow(context, views, R.id.focusflow_widget_cal_next, shown < maxOf(last, thisMonth), navigateIntent(context, widgetId, 1))
    views.setOnClickPendingIntent(R.id.focusflow_widget_cal_add, link(context, "$scheme://new", 1))

    // Weekday names, starting on the locale's first day of the week.
    val firstDay = now.firstDayOfWeek
    val names = DateFormatSymbols.getInstance(Locale.getDefault()).shortWeekdays
    for (i in 0 until 7) views.setTextViewText(weekdayIds[i], names[(firstDay - 1 + i) % 7 + 1])

    // The grid: from the start of the week holding the 1st, as many weeks as the month needs.
    val start = (month.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, -((get(Calendar.DAY_OF_WEEK) - firstDay + 7) % 7)) }
    val lead = ((month.get(Calendar.DAY_OF_WEEK) - firstDay + 7) % 7)
    val weeks = (lead + month.getActualMaximum(Calendar.DAY_OF_MONTH) + 6) / 7
    val slots = chipSlots(context, manager, widgetId, weeks)
    val day = start.clone() as Calendar
    views.removeAllViews(R.id.focusflow_widget_cal_grid)
    for (w in 0 until weeks) {
      val week = RemoteViews(context.packageName, R.layout.focusflow_widget_calendar_week)
      for (d in 0 until 7) {
        val key = dayKey.format(day.time)
        val inMonth = day.get(Calendar.MONTH) == month.get(Calendar.MONTH)
        week.addView(R.id.focusflow_widget_cal_week, dayCell(context, scheme, key, day.get(Calendar.DAY_OF_MONTH), inMonth, key == todayKey, days?.optJSONObject(key), slots, w * 7 + d))
        day.add(Calendar.DAY_OF_MONTH, 1)
      }
      views.addView(R.id.focusflow_widget_cal_grid, week)
    }

    views.setViewVisibility(R.id.focusflow_widget_cal_message, if (current) View.GONE else View.VISIBLE)
    views.setOnClickPendingIntent(R.id.focusflow_widget_cal_message, link(context, "$scheme://forecast", 2))
    return views
  }

  private fun dayCell(context: Context, scheme: String, key: String, date: Int, inMonth: Boolean, today: Boolean, info: JSONObject?, slots: Int, index: Int): RemoteViews {
    val cell = RemoteViews(context.packageName, R.layout.focusflow_widget_calendar_day)
    cell.setTextViewText(R.id.focusflow_widget_cal_date, date.toString())
    cell.setTextColor(
      R.id.focusflow_widget_cal_date,
      context.getColor(
        when {
          today -> R.color.focusflow_widget_cal_today_text
          inMonth -> R.color.focusflow_widget_text
          else -> R.color.focusflow_widget_text_secondary
        },
      ),
    )
    if (today) cell.setInt(R.id.focusflow_widget_cal_date, "setBackgroundResource", R.drawable.focusflow_widget_cal_today)

    val items = info?.optJSONArray("items")
    val total = info?.optInt("n") ?: 0
    // When more than fit, the last slot says how many more.
    val listed = minOf(items?.length() ?: 0, if (total > slots) slots - 1 else slots).coerceAtLeast(0)
    for (i in 0 until MAX_CHIPS) {
      if (i >= listed) {
        cell.setViewVisibility(chipIds[i], View.GONE)
        continue
      }
      val item = items!!.getJSONObject(i)
      val bg = chipColor(context, item)
      cell.setViewVisibility(chipIds[i], View.VISIBLE)
      cell.setTextViewText(chipIds[i], item.optString("t"))
      cell.setInt(chipIds[i], "setBackgroundColor", bg)
      cell.setTextColor(chipIds[i], if (item.optString("k") == "start") context.getColor(R.color.focusflow_widget_text) else textOn(bg))
    }
    val more = total - listed
    cell.setViewVisibility(R.id.focusflow_widget_cal_more, if (more > 0) View.VISIBLE else View.GONE)
    if (more > 0) cell.setTextViewText(R.id.focusflow_widget_cal_more, "+$more")
    cell.setOnClickPendingIntent(R.id.focusflow_widget_cal_day, link(context, "$scheme://forecast?date=$key", 100 + index))
    return cell
  }

  /** How many items fit in a day, from the widget's current height (at least one, at most four). */
  private fun chipSlots(context: Context, manager: AppWidgetManager, widgetId: Int, weeks: Int): Int {
    val options = manager.getAppWidgetOptions(widgetId)
    val portrait = context.resources.configuration.orientation != android.content.res.Configuration.ORIENTATION_LANDSCAPE
    val height = options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
    if (height <= 0) return 3
    // Header and weekday row (~64dp), then per week: the date (~22dp) and ~15dp per item.
    val perWeek = (height - 64f) / weeks
    return ((perWeek - 22f) / 15f).toInt().coerceIn(1, MAX_CHIPS)
  }

  private fun chipColor(context: Context, item: JSONObject): Int = when (item.optString("k")) {
    "overdue" -> context.getColor(R.color.focusflow_widget_overdue)
    "due" -> context.getColor(R.color.focusflow_widget_cal_due)
    "start" -> context.getColor(R.color.focusflow_widget_tab)
    else -> item.optString("c").takeIf { it.isNotEmpty() }?.let {
      try {
        Color.parseColor(it)
      } catch (e: IllegalArgumentException) {
        null
      }
    } ?: context.getColor(R.color.focusflow_widget_cal_event)
  }

  /** White or near-black text, whichever reads better on `bg`. */
  private fun textOn(bg: Int): Int {
    val luminance = (0.299 * Color.red(bg) + 0.587 * Color.green(bg) + 0.114 * Color.blue(bg)) / 255
    return if (luminance > 0.6) Color.parseColor("#1C1C1E") else Color.WHITE
  }

  /** An arrow that pages, or a dimmed one that does nothing at the end of the data. */
  private fun setArrow(context: Context, views: RemoteViews, id: Int, enabled: Boolean, intent: PendingIntent) {
    views.setTextColor(id, context.getColor(if (enabled) R.color.focusflow_widget_text else R.color.focusflow_widget_cal_grid))
    views.setOnClickPendingIntent(id, if (enabled) intent else null)
  }

  private fun monthIndex(c: Calendar) = c.get(Calendar.YEAR) * 12 + c.get(Calendar.MONTH)

  /** "2026-12" → months since year 0, or null. */
  private fun parseMonth(s: String?): Int? {
    val m = Regex("""^(\d{4})-(\d{2})$""").find(s ?: return null) ?: return null
    return m.groupValues[1].toInt() * 12 + m.groupValues[2].toInt() - 1
  }

  /** Opens a FocusFlow link (handled by the app's router). The URL keeps each day's intent distinct. */
  private fun link(context: Context, url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Pages one widget by `delta` months (0 = back to this month), without opening the app. */
  private fun navigateIntent(context: Context, widgetId: Int, delta: Int): PendingIntent {
    val intent = Intent(context, CalendarWidgetProvider::class.java).apply {
      action = CalendarWidgetProvider.ACTION_NAVIGATE
      // The data makes each widget's and each arrow's intent distinct (extras alone don't).
      data = Uri.parse("focusflow-widget://calendar/$widgetId/$delta")
      putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
      putExtra(CalendarWidgetProvider.EXTRA_DELTA, delta)
    }
    return PendingIntent.getBroadcast(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}
