package expo.modules.targets.appIntents

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Android side of config-declared App Intents. Launcher shortcuts generated
 * from `intents[].shortcuts` start the main activity with [ACTION]; this module
 * hands the call to the JS handler (`useAppIntent`) and shows its dialog as a
 * toast. Calls made before a handler exists wait in the pending queue
 * (`AppIntents.getPending()`), and calls that launched this process are
 * delivered as soon as their handler registers.
 */
class ExpoTargetsAppIntentsModule : Module() {
  private val launchIds = mutableSetOf<String>()

  override fun definition() = ModuleDefinition {
    Name("ExpoTargetsAppIntents")

    Events("onIntent", "onFocusFilter")

    OnCreate {
      ExpoTargetsAppIntentBridge.attach { callId, name, params ->
        sendEvent("onIntent", mapOf("callId" to callId, "name" to name, "params" to params))
      }
      appContext.currentActivity?.intent?.let { receive(it) }
    }

    OnDestroy {
      ExpoTargetsAppIntentBridge.detach()
    }

    OnNewIntent { intent -> receive(intent) }

    AsyncFunction("registerHandler") { name: String ->
      // The launch intent may not have been visible when the module was created.
      appContext.currentActivity?.intent?.let { receive(it) }
      ExpoTargetsAppIntentBridge.register(name)
      deliverLaunchCalls(name)
    }

    AsyncFunction("unregisterHandler") { name: String ->
      ExpoTargetsAppIntentBridge.unregister(name)
    }

    AsyncFunction("resolve") { callId: String, dialog: String?, value: String?, error: String? ->
      val reply = ExpoTargetsAppIntentReply(dialog, value, error)
      // A waiting AppFunction call takes the reply; a shortcut launch shows it.
      if (ExpoTargetsAppIntentBridge.resolve(callId, reply)) return@AsyncFunction Unit
      val text = error ?: dialog ?: return@AsyncFunction Unit
      val ctx = context() ?: return@AsyncFunction Unit
      Handler(Looper.getMainLooper()).post {
        Toast.makeText(ctx, text, Toast.LENGTH_SHORT).show()
      }
      Unit
    }

    AsyncFunction("getPending") { ->
      context()?.let { ExpoTargetsAppIntentStore.pending(it).toString() } ?: "[]"
    }

    AsyncFunction("clearPending") { ids: List<String>? ->
      context()?.let { ExpoTargetsAppIntentStore.clear(it, ids) }
    }

    AsyncFunction("setEntities") { kind: String, json: String ->
      context()?.let { ExpoTargetsAppIntentStore.setEntities(it, kind, json) }
    }

    AsyncFunction("getEntities") { kind: String ->
      context()?.let { ExpoTargetsAppIntentStore.entities(it, kind) } ?: "[]"
    }
  }

  private fun context(): Context? = appContext.reactContext?.applicationContext

  private fun receive(intent: Intent) {
    if (intent.action != ACTION) return
    val name = intent.getStringExtra(EXTRA_NAME) ?: return
    val params = intent.getStringExtra(EXTRA_PARAMS) ?: "{}"
    // Consume it, so a configuration change does not run the call again.
    intent.action = null
    intent.removeExtra(EXTRA_NAME)
    if (ExpoTargetsAppIntentBridge.isReady(name)) {
      emit(UUID.randomUUID().toString(), name, params)
      return
    }
    val ctx = context() ?: return
    val id = ExpoTargetsAppIntentStore.enqueue(ctx, name, params)
    synchronized(this) { launchIds.add(id) }
  }

  private fun deliverLaunchCalls(name: String) {
    val ctx = context() ?: return
    val waiting = synchronized(this) { launchIds.toSet() }
    if (waiting.isEmpty()) return
    val items = ExpoTargetsAppIntentStore.pending(ctx)
    val delivered = mutableListOf<String>()
    for (i in 0 until items.length()) {
      val item = items.getJSONObject(i)
      val id = item.optString("id")
      if (id in waiting && item.optString("name") == name) {
        emit(id, name, item.optString("params", "{}"))
        delivered.add(id)
      }
    }
    if (delivered.isEmpty()) return
    ExpoTargetsAppIntentStore.clear(ctx, delivered)
    synchronized(this) { launchIds.removeAll(delivered.toSet()) }
  }

  private fun emit(callId: String, name: String, params: String) {
    ExpoTargetsAppIntentBridge.emit(callId, name, params)
  }

  companion object {
    const val ACTION = "expo.modules.targets.APP_INTENT"
    const val EXTRA_NAME = "expoTargetsIntent"
    const val EXTRA_PARAMS = "expoTargetsParams"
  }
}

/** SharedPreferences-backed pending queue and entity catalogs (same JSON as iOS). */
object ExpoTargetsAppIntentStore {
  private const val PREFS = "expo_targets_app_intents"
  private const val PENDING = "pending"
  private const val MAX_PENDING = 100

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Synchronized
  fun pending(ctx: Context): JSONArray =
    runCatching { JSONArray(prefs(ctx).getString(PENDING, "[]")) }.getOrDefault(JSONArray())

  @Synchronized
  fun enqueue(ctx: Context, name: String, params: String): String {
    val id = UUID.randomUUID().toString()
    val items = pending(ctx)
    items.put(
      JSONObject()
        .put("id", id)
        .put("name", name)
        .put("params", params)
        .put("at", System.currentTimeMillis()),
    )
    val start = maxOf(0, items.length() - MAX_PENDING)
    val kept = JSONArray()
    for (i in start until items.length()) kept.put(items.get(i))
    prefs(ctx).edit().putString(PENDING, kept.toString()).apply()
    return id
  }

  @Synchronized
  fun clear(ctx: Context, ids: List<String>?) {
    if (ids == null) {
      prefs(ctx).edit().remove(PENDING).apply()
      return
    }
    val drop = ids.toSet()
    val items = pending(ctx)
    val kept = JSONArray()
    for (i in 0 until items.length()) {
      val item = items.getJSONObject(i)
      if (item.optString("id") !in drop) kept.put(item)
    }
    prefs(ctx).edit().putString(PENDING, kept.toString()).apply()
  }

  fun setEntities(ctx: Context, kind: String, json: String) {
    prefs(ctx).edit().putString("entities.$kind", json).apply()
  }

  fun entities(ctx: Context, kind: String): String =
    prefs(ctx).getString("entities.$kind", "[]") ?: "[]"
}
