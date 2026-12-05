package expo.modules.targets.liveActivity

import org.json.JSONArray
import org.json.JSONObject

/**
 * Android 16 Live Update spec for one activity.
 *
 * `mapping` comes from `ios.liveActivity.android` in target.config.json (via JS
 * on start) and names contentState keys. `overrides` are literal values from the
 * JS `android` option on start/update. Overrides win over mapped values.
 */
internal data class ExpoTargetsLiveUpdateSpec(
  val title: String?,
  val text: String?,
  /** null = no progress bar; negative = indeterminate. */
  val progress: Int?,
  val progressMax: Int,
  val points: List<Int>,
  val chipText: String?,
  /** Epoch ms the chip counts down to. */
  val countdownTo: Long?,
  val promoted: Boolean,
)

internal object ExpoTargetsLiveUpdate {
  /** Keys under options JSON: `{ android: { mapping: {...}, values: {...} } }`. */
  fun mappingFrom(optionsJson: String?): JSONObject? =
    androidOptions(optionsJson)?.optJSONObject("mapping")

  fun valuesFrom(optionsJson: String?): JSONObject? =
    androidOptions(optionsJson)?.optJSONObject("values")

  private fun androidOptions(optionsJson: String?): JSONObject? {
    if (optionsJson.isNullOrEmpty()) return null
    return try {
      JSONObject(optionsJson).optJSONObject("android")
    } catch (_: Exception) {
      null
    }
  }

  fun resolve(
    mapping: JSONObject?,
    values: JSONObject?,
    attributes: JSONObject?,
    state: JSONObject?,
  ): ExpoTargetsLiveUpdateSpec {
    fun lookup(key: String): Any? {
      val name = mapping?.optString(key, "")?.ifEmpty { null } ?: return null
      if (state != null && state.has(name)) return state.opt(name)
      if (attributes != null && attributes.has(name)) return attributes.opt(name)
      return null
    }
    fun pick(key: String): Any? =
      if (values != null && values.has(key) && !values.isNull(key)) values.opt(key) else lookup(key)

    val max =
      (pick("progressMax") as? Number)?.toInt()
        ?: (mapping?.opt("progressMax") as? Number)?.toInt()
        ?: 100
    val hasProgress =
      (values?.has("progress") == true) || (mapping?.has("progress") == true) ||
        (values?.optBoolean("indeterminate", false) == true)
    val rawProgress = pick("progress") as? Number
    val indeterminate = values?.optBoolean("indeterminate", false) == true
    val progress =
      when {
        !hasProgress -> null
        indeterminate || rawProgress == null -> -1
        else -> rawProgress.toDouble().coerceIn(0.0, max.toDouble()).toInt()
      }

    val points = mutableListOf<Int>()
    val rawPoints: JSONArray? = values?.optJSONArray("points") ?: mapping?.optJSONArray("points")
    if (rawPoints != null) {
      for (i in 0 until rawPoints.length()) {
        val p = rawPoints.optInt(i, -1)
        if (p in 0..max) points.add(p)
      }
    }

    return ExpoTargetsLiveUpdateSpec(
      title = (pick("title") as? String)?.ifEmpty { null },
      text = pick("text")?.toString()?.ifEmpty { null },
      progress = progress,
      progressMax = max,
      points = points,
      chipText = pick("chipText")?.toString()?.ifEmpty { null },
      countdownTo = (pick("countdownTo") as? Number)?.toLong(),
      promoted =
        if (values?.has("promoted") == true) values.optBoolean("promoted", true)
        else mapping?.optBoolean("promoted", true) ?: true,
    )
  }
}
