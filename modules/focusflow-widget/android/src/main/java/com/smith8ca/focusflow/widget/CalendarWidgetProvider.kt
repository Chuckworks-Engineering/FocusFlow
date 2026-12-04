package com.smith8ca.focusflow.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/** The Forecast calendar widget's receiver: redraws from the saved data (also every 30 minutes, to notice a new day). */
class CalendarWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    CalendarWidget.render(context, appWidgetManager, appWidgetIds)
  }

  // Resized: a different number of items fits in each day.
  override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
    CalendarWidget.render(context, appWidgetManager, intArrayOf(appWidgetId))
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_NAVIGATE) {
      val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
      if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
      CalendarWidget.navigate(context, id, intent.getIntExtra(EXTRA_DELTA, 0))
      CalendarWidget.render(context, AppWidgetManager.getInstance(context), intArrayOf(id))
      return
    }
    super.onReceive(context, intent)
  }

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    CalendarWidget.forget(context, appWidgetIds)
  }

  companion object {
    const val ACTION_NAVIGATE = "com.smith8ca.focusflow.widget.CALENDAR_NAVIGATE"
    const val EXTRA_DELTA = "delta"
  }
}
