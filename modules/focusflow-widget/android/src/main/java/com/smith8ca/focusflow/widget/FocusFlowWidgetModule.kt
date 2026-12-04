package com.smith8ca.focusflow.widget

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lets the app hand the widgets their data and redraw them: the list widget (JSON from widgetData():
 * Today, Inbox, Someday) and the Forecast calendar widget (JSON from calendarWidgetData()).
 */
class FocusFlowWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FocusFlowWidget")

    AsyncFunction("setToday") { json: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      TodayWidget.save(context, json)
      TodayWidget.updateAll(context)
    }

    AsyncFunction("setCalendar") { json: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      CalendarWidget.save(context, json)
      CalendarWidget.updateAll(context)
    }

    // Actions ticked in the widget since the last call; the app completes them.
    AsyncFunction("takeCompleted") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      TodayWidget.takeCompleted(context)
    }
  }
}
