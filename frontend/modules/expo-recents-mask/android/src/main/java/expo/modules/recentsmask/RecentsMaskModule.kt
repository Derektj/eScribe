package expo.modules.recentsmask

import android.app.Activity
import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android 13 and up can leave the picture out of the recent-apps screen
 * and nothing else. Older versions only offer FLAG_SECURE, which also
 * blocks screenshots while it is on.
 */
class RecentsMaskModule : Module() {
  private var hidden = false

  override fun definition() = ModuleDefinition {
    Name("RecentsMask")

    AsyncFunction("setHidden") { value: Boolean ->
      hidden = value
      appContext.currentActivity?.let { apply(it) }
      Unit
    }.runOnQueue(Queues.MAIN)

    // Android may have made a new activity since, which starts unmasked.
    OnActivityEntersForeground {
      appContext.currentActivity?.let { apply(it) }
    }
  }

  private fun apply(activity: Activity) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      activity.setRecentsScreenshotEnabled(!hidden)
    } else if (hidden) {
      activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    } else {
      activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
  }
}
