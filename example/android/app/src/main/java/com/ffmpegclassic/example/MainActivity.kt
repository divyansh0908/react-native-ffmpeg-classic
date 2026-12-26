package com.ffmpegclassic.example

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "FFmpegClassicExample"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName) {
        override fun getLaunchOptions(): android.os.Bundle {
          val wav = java.io.File(this@MainActivity.cacheDir, "fixture.wav")
          val header = android.util.Base64.decode("UklGRqQ+AABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YYA+AAA=", android.util.Base64.DEFAULT)
          wav.writeBytes(header + ByteArray(16000))
          val video = java.io.File(this@MainActivity.cacheDir, "fixture.mp4")
          this@MainActivity.assets.open("fixture.mp4").use { input ->
            video.outputStream().use { output -> input.copyTo(output) }
          }
          val reliability = intent?.getBooleanExtra("reliability", false) == true
          if (reliability) {
            // Inputs for the expected-failure checks in reliability.ts.
            val bytes = video.readBytes()
            java.io.File(this@MainActivity.cacheDir, "truncated.mp4")
              .writeBytes(bytes.copyOf(bytes.size / 3))
            java.io.File(this@MainActivity.cacheDir, "corrupt.mp4")
              .writeBytes(ByteArray(64 * 1024) { (it * 31 + 7).toByte() })
          }
          return android.os.Bundle().apply {
            putString("fixture", wav.absolutePath)
            putString("video", video.absolutePath)
            putBoolean("reliability", reliability)
          }
        }
      }
}
