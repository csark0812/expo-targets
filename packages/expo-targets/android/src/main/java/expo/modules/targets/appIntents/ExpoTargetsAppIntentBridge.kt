package expo.modules.targets.appIntents

import android.content.Context
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** What a JS intent handler returned. */
data class ExpoTargetsAppIntentReply(
  val dialog: String? = null,
  val value: String? = null,
  val error: String? = null,
)

/**
 * Routes config App Intents to the JS handlers registered through
 * `ExpoTargetsAppIntentsModule`. Launcher shortcuts and generated AppFunctions
 * (`android.appFunctions`) both call it. When JS is not running the call waits
 * briefly, then goes to the pending queue (`AppIntents.getPending()`).
 */
object ExpoTargetsAppIntentBridge {
  private const val BOOT_WAIT_MS = 2_000L
  private const val POLL_MS = 100L

  private val handlers = ConcurrentHashMap.newKeySet<String>()
  private val waiting = ConcurrentHashMap<String, CompletableDeferred<ExpoTargetsAppIntentReply>>()

  @Volatile private var emitter: ((String, String, String) -> Unit)? = null

  fun attach(emit: (callId: String, name: String, paramsJson: String) -> Unit) {
    emitter = emit
  }

  fun detach() {
    emitter = null
    handlers.clear()
    waiting.values.forEach { it.complete(ExpoTargetsAppIntentReply()) }
    waiting.clear()
  }

  fun register(name: String) {
    handlers.add(name)
  }

  fun unregister(name: String) {
    handlers.remove(name)
  }

  fun isReady(name: String): Boolean = emitter != null && handlers.contains(name)

  /** Emits without waiting for a reply (launcher shortcuts). */
  fun emit(callId: String, name: String, paramsJson: String) {
    emitter?.invoke(callId, name, paramsJson)
  }

  /** True when a waiting call took the reply. */
  fun resolve(callId: String, reply: ExpoTargetsAppIntentReply): Boolean =
    waiting.remove(callId)?.complete(reply) ?: false

  /**
   * Runs the JS handler for [name] and returns its dialog (or value). Returns
   * null when no handler registered in time; the call is then queued.
   */
  suspend fun perform(
    context: Context,
    name: String,
    params: JSONObject,
    timeoutMs: Long,
  ): String? {
    var waited = 0L
    while (!isReady(name) && waited < BOOT_WAIT_MS) {
      delay(POLL_MS)
      waited += POLL_MS
    }
    if (!isReady(name)) {
      ExpoTargetsAppIntentStore.enqueue(context, name, params.toString())
      return null
    }
    val callId = UUID.randomUUID().toString()
    val deferred = CompletableDeferred<ExpoTargetsAppIntentReply>()
    waiting[callId] = deferred
    emit(callId, name, params.toString())
    val reply = withTimeoutOrNull(timeoutMs) { deferred.await() }
    waiting.remove(callId)
    reply?.error?.let { throw IllegalStateException(it) }
    return reply?.dialog ?: reply?.value ?: ""
  }
}
