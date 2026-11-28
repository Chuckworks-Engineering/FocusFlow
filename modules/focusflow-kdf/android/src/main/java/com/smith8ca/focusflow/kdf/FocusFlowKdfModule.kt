package com.smith8ca.focusflow.kdf

import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Native PBKDF2 for sync encryption (600,000 iterations is too slow in plain JavaScript on a phone). */
class FocusFlowKdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FocusFlowKdf")

    // Base64 in and out keeps the bridge simple and exact.
    AsyncFunction("pbkdf2Sha256") { passwordBase64: String, saltBase64: String, iterations: Int, length: Int ->
      val password = Base64.decode(passwordBase64, Base64.NO_WRAP)
      val salt = Base64.decode(saltBase64, Base64.NO_WRAP)
      Base64.encodeToString(Pbkdf2.sha256(password, salt, iterations, length), Base64.NO_WRAP)
    }
  }
}
