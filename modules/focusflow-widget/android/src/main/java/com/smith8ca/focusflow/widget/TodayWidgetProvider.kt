package com.smith8ca.focusflow.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context

/** The home screen widget's receiver: redraws from the saved data (also every 30 minutes, to notice a new day). */
class TodayWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    TodayWidget.render(context, appWidgetManager, appWidgetIds)
  }
}
