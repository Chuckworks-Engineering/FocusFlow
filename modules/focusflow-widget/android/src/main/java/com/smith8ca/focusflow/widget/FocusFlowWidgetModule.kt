package com.smith8ca.focusflow.widget

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app hand the widget its data (JSON from widgetData(): Today and Inbox) and redraw it. */
class FocusFlowWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FocusFlowWidget")

    AsyncFunction("setToday") { json: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      TodayWidget.save(context, json)
      TodayWidget.updateAll(context)
    }

    // Actions ticked in the widget since the last call; the app completes them.
    AsyncFunction("takeCompleted") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      TodayWidget.takeCompleted(context)
    }
  }
}
