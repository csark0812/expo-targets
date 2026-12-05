package expo.modules.targets

import android.content.Context
import org.json.JSONArray

/** Reads `assets/expo_targets_config.json`, written by the config plugin. */
object ExpoTargetsConfig {
  const val ASSET = "expo_targets_config.json"

  /** Raw JSON text, or null when the asset is missing, blank or unreadable. */
  fun readJson(context: Context): String? {
    return try {
      context.assets.open(ASSET).bufferedReader().use { it.readText() }.ifBlank { null }
    } catch (e: Exception) {
      ExpoTargetsLogger.d("Config", "targets config unavailable: ${e.message}")
      null
    }
  }

  /**
   * The app's App Group: the `hostAppGroup` prebuild recorded (on Android it
   * defaults to `group.<android.package>`), else the first target's resolved
   * `appGroup`. Same rule as JS `new AppGroupStorage()`.
   */
  fun defaultAppGroup(context: Context): String? {
    val json = readJson(context) ?: return null
    return try {
      val targets = JSONArray(json)
      val entries = (0 until targets.length()).mapNotNull { targets.optJSONObject(it) }
      entries.map { it.optString("hostAppGroup") }.firstOrNull { it.isNotEmpty() }
        ?: entries.map { it.optString("appGroup") }.firstOrNull { it.isNotEmpty() }
    } catch (e: Exception) {
      null
    }
  }
}
