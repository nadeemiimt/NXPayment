package com.nxpayment.nxpayment_merchant

import android.app.Notification
import android.app.Person
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/**
 * Sends "money received" messages from SMS and UPI apps to the shop's NXPayment API.
 * Everything else stays on the phone. The API decides which senders it trusts.
 */
class BankAlertListener : NotificationListenerService() {
  private val sender = Executors.newSingleThreadScheduledExecutor()
  private val handled = LinkedHashSet<String>()

  override fun onListenerConnected() {
    // Picks up alerts that arrived while Android had stopped this service.
    activeNotifications?.forEach(::handle)
  }

  override fun onListenerDisconnected() {
    requestRebind(ComponentName(this, BankAlertListener::class.java))
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) = handle(sbn)

  override fun onDestroy() {
    sender.shutdown()
    super.onDestroy()
  }

  private fun handle(sbn: StatusBarNotification) {
    if (sbn.packageName !in APPS || Pairing.load(this) == null) return
    val extras = sbn.notification?.extras ?: return
    // Anyone can name a group chat after a bank.
    if (extras.getBoolean("android.isGroupConversation")) return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()

    for (message in messagesIn(extras, sbn.postTime)) {
      val age = System.currentTimeMillis() - message.time
      if (age > MAX_AGE_MS || !RECEIVED.containsMatchIn(message.text) || CODE.containsMatchIn(message.text)) continue
      if (!handled.add("${sbn.packageName}:${message.time}:${message.text.hashCode()}")) continue
      if (handled.size > 200) handled.remove(handled.first())
      send(
        JSONObject()
          .put("app", sbn.packageName)
          .put("sender", message.number ?: title)
          .put("text", message.text)
          .put("postedAt", message.time),
        attempt = 0
      )
    }
  }

  private class Message(val text: String, val time: Long, val number: String?)

  /**
   * SMS apps list each message with the time it arrived. That time stays the same when the
   * notification is shown again, so the API can tell a repeat from a second payment.
   */
  @Suppress("DEPRECATION")
  private fun messagesIn(extras: Bundle, postTime: Long): List<Message> {
    val listed = extras.getParcelableArray(Notification.EXTRA_MESSAGES)?.mapNotNull { item: Parcelable? ->
      val bundle = item as? Bundle ?: return@mapNotNull null
      val text = bundle.getCharSequence("text")?.toString() ?: return@mapNotNull null
      Message(text, bundle.getLong("time", postTime), phoneNumberOf(bundle))
    }
    if (!listed.isNullOrEmpty()) return listed
    val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT)
    return listOfNotNull(text?.let { Message(it.toString(), postTime, null) })
  }

  /** A person can pick a display name that looks like a bank, so their real number is used instead. */
  @Suppress("DEPRECATION")
  private fun phoneNumberOf(message: Bundle): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return null
    val uri = message.getParcelable<Person>("sender_person")?.uri ?: return null
    return uri.removePrefix("tel:").takeIf { Regex("^\\+?[\\d\\s-]{7,}$").matches(it) }
  }

  private fun send(alert: JSONObject, attempt: Int) {
    val delay = RETRY_SECONDS.getOrNull(attempt) ?: return
    if (sender.isShutdown) return
    sender.schedule({
      val pairing = Pairing.load(this)
      if (pairing != null && !post(pairing, alert)) send(alert, attempt + 1)
    }, delay, TimeUnit.SECONDS)
  }

  /** Returns false only when trying again may help. */
  private fun post(pairing: Pairing, alert: JSONObject): Boolean {
    var connection: HttpURLConnection? = null
    return try {
      connection = URL("${pairing.apiUrl}/api/merchant/sms").openConnection() as HttpURLConnection
      connection.requestMethod = "POST"
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.instanceFollowRedirects = false
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      connection.setRequestProperty("Authorization", "Bearer ${pairing.token}")
      alert.put("sentAt", System.currentTimeMillis())
      connection.outputStream.use { it.write(alert.toString().toByteArray()) }
      val status = connection.responseCode
      Log.i(TAG, "alert sent, HTTP $status")
      if (status == 401) {
        Pairing.clear(this)
        return true
      }
      status < 500 && status != 429
    } catch (e: Exception) {
      Log.w(TAG, "alert not sent: ${e.javaClass.simpleName}")
      false
    } finally {
      connection?.disconnect()
    }
  }

  companion object {
    private const val TAG = "BankAlertListener"
    private const val MAX_AGE_MS = 15 * 60 * 1000L
    private val RETRY_SECONDS = listOf(0L, 5L, 20L, 60L, 180L)

    private val RECEIVED = Regex("credited|received|deposited|(paid|sent) you", RegexOption.IGNORE_CASE)
    private val CODE = Regex("\\b(otp|one[- ]time|password|verification code)\\b", RegexOption.IGNORE_CASE)

    /** Same apps as `credit-sources.ts` in the API. */
    private val APPS = setOf(
      "com.google.android.apps.messaging",
      "com.samsung.android.messaging",
      "com.android.mms",
      "com.android.messaging",
      "com.truecaller",
      "com.microsoft.android.smsorganizer",
      "com.phonepe.app.business",
      "com.google.android.apps.nbu.paisa.merchant",
      "com.paytm.business",
      "com.bharatpe.app",
      "com.phonepe.app",
      "com.google.android.apps.nbu.paisa.user",
      "net.one97.paytm",
      "in.org.npci.upiapp",
      "in.amazon.mShop.android.shopping"
    )
  }
}

/** The shop's address and this phone's login, kept in the app's private storage. */
class Pairing(val apiUrl: String, val token: String) {
  companion object {
    private fun prefs(context: Context) = context.getSharedPreferences("bank_alerts", Context.MODE_PRIVATE)

    fun load(context: Context): Pairing? {
      val saved = prefs(context)
      val token = saved.getString("token", null) ?: return null
      return Pairing(saved.getString("apiUrl", null) ?: return null, token)
    }

    fun save(context: Context, apiUrl: String, token: String) =
      prefs(context).edit().putString("apiUrl", apiUrl.trimEnd('/')).putString("token", token).remove("deviceKey").apply()

    fun clear(context: Context) = prefs(context).edit().clear().apply()
  }
}
