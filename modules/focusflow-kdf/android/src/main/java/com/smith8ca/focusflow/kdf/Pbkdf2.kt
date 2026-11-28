package com.smith8ca.focusflow.kdf

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) over raw password bytes, using the platform's
 * HMAC. Written out rather than using SecretKeyFactory so the password bytes
 * are exactly what JavaScript sends (UTF-8), with no char[] conversion.
 */
internal object Pbkdf2 {
  private const val H_LEN = 32

  fun sha256(password: ByteArray, salt: ByteArray, iterations: Int, length: Int): ByteArray {
    require(password.isNotEmpty()) { "password must not be empty" }
    require(iterations >= 1) { "iterations must be at least 1" }
    require(length in 1..1024) { "length out of range" }
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(password, "HmacSHA256"))
    val out = ByteArray(length)
    val blocks = (length + H_LEN - 1) / H_LEN
    for (block in 1..blocks) {
      mac.update(salt)
      mac.update(
        byteArrayOf(
          (block ushr 24).toByte(),
          (block ushr 16).toByte(),
          (block ushr 8).toByte(),
          block.toByte()
        )
      )
      var u = mac.doFinal()
      val t = u.copyOf()
      for (round in 2..iterations) {
        u = mac.doFinal(u)
        for (k in t.indices) {
          t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
        }
      }
      val offset = (block - 1) * H_LEN
      System.arraycopy(t, 0, out, offset, minOf(H_LEN, length - offset))
    }
    return out
  }
}
