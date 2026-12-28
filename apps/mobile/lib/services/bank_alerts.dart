import 'dart:convert';
import 'dart:io' show Platform;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

/// Turns the Android bank-SMS reader on for the login from Devices.
/// iPhones cannot read SMS, so those shops use Gmail instead.
class BankAlerts {
  static const _channel = MethodChannel('nxpayment/bank_alerts');

  static bool get isSupported => Platform.isAndroid;

  static Future<({bool paired, bool hasAccess})> status() async {
    final s = await _channel.invokeMapMethod<String, bool>('status');
    return (paired: s!['paired']!, hasAccess: s['hasAccess']!);
  }

  /// Checks the shop accepts this login, then asks Android to read bank SMS.
  static Future<void> enable(String apiUrl, String token) async {
    final res = await http
        .get(Uri.parse('$apiUrl/api/merchant/sms'), headers: {'Authorization': 'Bearer $token'})
        .timeout(const Duration(seconds: 10));
    if (res.statusCode == 401) {
      throw const FormatException('Log in again, then turn bank SMS back on.');
    }
    if (res.statusCode != 200) {
      throw FormatException('The shop did not accept this phone (HTTP ${res.statusCode}).');
    }
    await _channel.invokeMethod('enable', {'apiUrl': apiUrl, 'token': token});
    jsonDecode(res.body);
  }

  static Future<void> disable() => _channel.invokeMethod('disable');
  static Future<void> openAccessSettings() => _channel.invokeMethod('openAccessSettings');
}
