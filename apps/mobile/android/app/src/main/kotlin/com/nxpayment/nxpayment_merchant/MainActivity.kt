package com.nxpayment.nxpayment_merchant

import android.content.Intent
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "nxpayment/bank_alerts")
      .setMethodCallHandler { call, result ->
        when (call.method) {
          "status" -> result.success(
            mapOf("paired" to (Pairing.load(this) != null), "hasAccess" to hasNotificationAccess())
          )
          "pair" -> {
            Pairing.save(this, call.argument<String>("apiUrl")!!, call.argument<String>("deviceKey")!!)
            result.success(null)
          }
          "setApiUrl" -> {
            Pairing.load(this)?.let { Pairing.save(this, call.arguments as String, it.deviceKey) }
            result.success(null)
          }
          "unpair" -> {
            Pairing.clear(this)
            result.success(null)
          }
          "openAccessSettings" -> {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            result.success(null)
          }
          else -> result.notImplemented()
        }
      }
  }

  private fun hasNotificationAccess(): Boolean =
    Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
      ?.split(":")
      ?.any { it.startsWith("$packageName/") } == true
}
