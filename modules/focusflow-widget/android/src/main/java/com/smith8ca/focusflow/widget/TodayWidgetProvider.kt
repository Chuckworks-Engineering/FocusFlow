package com.smith8ca.focusflow.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/** The home screen widget's receiver: redraws from the saved data (also every 30 minutes, to notice a new day). */
class TodayWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    TodayWidget.render(context, appWidgetManager, appWidgetIds)
  }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_COMPLETE) {
      intent.getStringExtra(EXTRA_TASK_ID)?.takeIf { it.isNotEmpty() }?.let { TodayWidget.markCompleted(context, it) }
      return
    }
    if (intent.action == ACTION_SELECT) {
      val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
      val mode = intent.getStringExtra(EXTRA_MODE) ?: return
      if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
      TodayWidget.setMode(context, id, mode)
      TodayWidget.render(context, AppWidgetManager.getInstance(context), intArrayOf(id))
      return
    }
    super.onReceive(context, intent)
  }

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    TodayWidget.forget(context, appWidgetIds)
  }

  companion object {
    const val ACTION_SELECT = "com.smith8ca.focusflow.widget.SELECT"
    const val EXTRA_MODE = "mode"
    const val ACTION_COMPLETE = "com.smith8ca.focusflow.widget.COMPLETE"
    const val EXTRA_TASK_ID = "taskId"
  }
}
