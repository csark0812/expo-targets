package expo.modules.targets.liveActivity

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.targets.notification.ExpoTargetsNotificationRouter
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Android Live Activity helper: same JS surface as iOS ActivityKit, backed by an
 * ongoing NotificationCompat. With `ios.liveActivity.android` (or the JS
 * `android` option) it posts an Android 16 Live Update: a promoted ongoing
 * notification with a status-bar chip and ProgressStyle. No push-to-start.
 */
class ExpoTargetsLiveActivityModule : Module() {
  private val activeIds = ConcurrentHashMap<String, String>()

  @Volatile private var hydrated = false

  /**
   * Seed the in-memory map from disk once per process. `persistIds` writes the
   * whole map, so without this the first start/end after a restart would
   * overwrite (and orphan) every activity started by the previous process.
   */
  private fun hydrate(ctx: Context) {
    if (hydrated) return
    synchronized(this) {
      if (hydrated) return
      loadIds(ctx).forEach { (id, name) -> activeIds.putIfAbsent(id, name) }
      hydrated = true
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoTargetsLiveActivity")

    AsyncFunction("start") {
        attributesName: String,
        attributesJson: String,
        contentStateJson: String,
      ->
      startActivity(attributesName, attributesJson, contentStateJson, null)
    }

    AsyncFunction("startWithOptions") {
        attributesName: String,
        attributesJson: String,
        contentStateJson: String,
        optionsJson: String,
      ->
      startActivity(attributesName, attributesJson, contentStateJson, optionsJson)
    }

    AsyncFunction("update") { activityId: String, contentStateJson: String ->
      updateActivity(activityId, contentStateJson, null)
    }

    AsyncFunction("updateWithOptions") {
        activityId: String,
        contentStateJson: String,
        optionsJson: String,
      ->
      updateActivity(activityId, contentStateJson, optionsJson)
    }

    // Android posts no final content: the notification goes away on end.
    AsyncFunction("endWithOptions") { activityId: String, _: String ->
      endActivity(activityId)
    }

    /** Android 16+: true when the user lets this app post Live Updates (promoted chips). */
    AsyncFunction("canPostLiveUpdates") {
      val ctx = appContext.reactContext ?: return@AsyncFunction false
      ExpoTargetsNotificationRouter.canPostPromoted(ctx)
    }

    /** Opens the per-app Live Updates setting (Android 16+), else app notification settings. */
    AsyncFunction("openLiveUpdateSettings") {
      val ctx = appContext.reactContext ?: throw Exception("React context unavailable")
      // Settings.ACTION_MANAGE_APP_PROMOTED_NOTIFICATIONS is newer than the
      // compileSdk Expo ships, so use its value.
      val fallback =
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (Build.VERSION.SDK_INT < 36) {
        ctx.startActivity(fallback)
        return@AsyncFunction
      }
      try {
        ctx.startActivity(
          Intent(ACTION_MANAGE_APP_PROMOTED_NOTIFICATIONS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      } catch (_: ActivityNotFoundException) {
        ctx.startActivity(fallback)
      }
    }

    AsyncFunction("end") { activityId: String -> endActivity(activityId) }

    AsyncFunction("endAll") {
      val ctx =
        appContext.reactContext
          ?: throw Exception("React context unavailable")
      hydrate(ctx)
      val ids = (activeIds.keys + loadIds(ctx).keys).toSet()
      ExpoTargetsNotificationRouter.cancelAllLive(ctx, ids)
      activeIds.clear()
      persistIds(ctx)
      prefs(ctx).edit().remove(KEY_META).commit()
    }

    AsyncFunction("endAllForAttributes") { attributesName: String ->
      val ctx =
        appContext.reactContext
          ?: throw Exception("React context unavailable")
      hydrate(ctx)
      val loaded = loadIds(ctx)
      val toEnd =
        (activeIds.filter { it.value == attributesName }.keys +
          loaded.filter { it.value == attributesName }.keys)
          .toSet()
      for (id in toEnd) {
        ExpoTargetsNotificationRouter.cancelOngoing(ctx, id)
        activeIds.remove(id)
        removeMeta(ctx, id)
      }
      persistIds(ctx)
    }

    AsyncFunction("areActivitiesEnabled") {
      val ctx =
        appContext.reactContext
          ?: throw Exception("React context unavailable")
      hydrate(ctx)
      areEnabled(ctx)
    }
  }

  private fun requireContext(): Context {
    val ctx = appContext.reactContext ?: throw Exception("React context unavailable")
    hydrate(ctx)
    return ctx
  }

  private fun startActivity(
    attributesName: String,
    attributesJson: String,
    contentStateJson: String,
    optionsJson: String?,
  ): String {
    val ctx = requireContext()
    if (!areEnabled(ctx)) {
      throw Exception("Notifications disabled — cannot start Live Activity helper")
    }
    val activityId = UUID.randomUUID().toString()
    val title = titleFrom(attributesName, attributesJson, contentStateJson)
    val mapping = ExpoTargetsLiveUpdate.mappingFrom(optionsJson)
    val meta =
      JSONObject()
        .put("title", title)
        .put("attributes", parse(attributesJson) ?: JSONObject())
    if (mapping != null) meta.put("mapping", mapping)
    activeIds[activityId] = attributesName
    persistIds(ctx)
    saveMeta(ctx, activityId, meta)
    present(ctx, activityId, meta, contentStateJson, optionsJson)
    return activityId
  }

  private fun updateActivity(
    activityId: String,
    contentStateJson: String,
    optionsJson: String?,
  ): Boolean {
    val ctx = requireContext()
    val attributesName = activeIds[activityId] ?: loadIds(ctx)[activityId] ?: return false
    val meta = loadMeta(ctx, activityId) ?: JSONObject().put("title", attributesName)
    present(ctx, activityId, meta, contentStateJson, optionsJson)
    return true
  }

  private fun endActivity(activityId: String) {
    val ctx = requireContext()
    ExpoTargetsNotificationRouter.cancelOngoing(ctx, activityId)
    activeIds.remove(activityId)
    persistIds(ctx)
    removeMeta(ctx, activityId)
  }

  private fun present(
    ctx: Context,
    activityId: String,
    meta: JSONObject,
    contentStateJson: String,
    optionsJson: String?,
  ) {
    val title = meta.optString("title", "")
    val mapping = meta.optJSONObject("mapping")
    val values = ExpoTargetsLiveUpdate.valuesFrom(optionsJson)
    if (mapping == null && values == null) {
      ExpoTargetsNotificationRouter.presentOngoing(
        ctx, activityId, title, bodyFrom(contentStateJson), contentStateJson,
      )
      return
    }
    val spec =
      ExpoTargetsLiveUpdate.resolve(
        mapping, values, meta.optJSONObject("attributes"), parse(contentStateJson),
      )
    ExpoTargetsNotificationRouter.presentLiveUpdate(
      ctx, activityId, title, bodyFrom(contentStateJson), spec,
    )
  }

  private fun parse(json: String): JSONObject? =
    try {
      JSONObject(json)
    } catch (_: Exception) {
      null
    }

  private fun loadAllMeta(ctx: Context): JSONObject =
    parse(prefs(ctx).getString(KEY_META, "") ?: "") ?: JSONObject()

  private fun loadMeta(ctx: Context, activityId: String): JSONObject? =
    loadAllMeta(ctx).optJSONObject(activityId)

  @Synchronized
  private fun saveMeta(ctx: Context, activityId: String, meta: JSONObject) {
    val all = loadAllMeta(ctx).put(activityId, meta)
    prefs(ctx).edit().putString(KEY_META, all.toString()).commit()
  }

  @Synchronized
  private fun removeMeta(ctx: Context, activityId: String) {
    val all = loadAllMeta(ctx)
    if (!all.has(activityId)) return
    all.remove(activityId)
    prefs(ctx).edit().putString(KEY_META, all.toString()).commit()
  }

  private fun areEnabled(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT >= 33) {
      val granted =
        ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
          PackageManager.PERMISSION_GRANTED
      if (!granted) return false
    }
    return ExpoTargetsNotificationRouter.notificationsEnabled(ctx)
  }

  private fun titleFrom(
    attributesName: String,
    attributesJson: String,
    contentStateJson: String,
  ): String {
    try {
      val attrs = JSONObject(attributesJson)
      val t = attrs.optString("title", "")
      if (t.isNotEmpty()) return t
    } catch (_: Exception) {
    }
    try {
      val state = JSONObject(contentStateJson)
      val t = state.optString("title", "")
      if (t.isNotEmpty()) return t
    } catch (_: Exception) {
    }
    return attributesName
  }

  private fun bodyFrom(contentStateJson: String): String {
    return try {
      val state = JSONObject(contentStateJson)
      state.optString("status", state.toString())
    } catch (_: Exception) {
      contentStateJson
    }
  }

  private fun prefs(ctx: Context) =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun persistIds(ctx: Context) {
    val json = JSONObject()
    for ((id, name) in activeIds) {
      json.put(id, name)
    }
    prefs(ctx).edit().putString(KEY_IDS, json.toString()).commit()
  }

  private fun loadIds(ctx: Context): Map<String, String> {
    val raw = prefs(ctx).getString(KEY_IDS, "") ?: ""
    if (raw.isEmpty()) return emptyMap()
    if (raw.startsWith("{")) {
      return try {
        val obj = JSONObject(raw)
        val out = mutableMapOf<String, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
          val id = keys.next()
          out[id] = obj.optString(id, "live")
        }
        out
      } catch (_: Exception) {
        emptyMap()
      }
    }
    return raw.split(',').filter { it.isNotEmpty() }.associateWith { "live" }
  }

  companion object {
    private const val PREFS = "expo_targets_live_activity"
    private const val KEY_IDS = "active_ids"
    private const val KEY_META = "activity_meta"
    private const val ACTION_MANAGE_APP_PROMOTED_NOTIFICATIONS =
      "android.settings.MANAGE_APP_PROMOTED_NOTIFICATIONS"
  }
}
