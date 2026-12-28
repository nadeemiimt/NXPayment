import 'dart:convert';
import 'dart:io' show Platform;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

/// Controls the Android service that sends bank messages to the shop's API.
/// iPhones do not let an app read SMS, so the shop uses Gmail alerts there.
class BankAlerts {
  static const _channel = MethodChannel('nxpayment/bank_alerts');

  static bool get isSupported => Platform.isAndroid;

  static Future<({bool paired, bool hasAccess})> status() async {
    final s = await _channel.invokeMapMethod<String, bool>('status');
    return (paired: s!['paired']!, hasAccess: s['hasAccess']!);
  }

  /// Saves the key only after the shop's API accepts it. Returns the phone's name.
  static Future<String> pair(String apiUrl, String deviceKey) async {
    final res = await http.get(
      Uri.parse('$apiUrl/api/observer/status'),
      headers: {'Authorization': 'Bearer $deviceKey'},
    ).timeout(const Duration(seconds: 10));
    if (res.statusCode == 401) {
      throw const FormatException('That key is not valid. Add this phone again in Setup.');
    }
    if (res.statusCode != 200) {
      throw FormatException('The shop did not accept the key (HTTP ${res.statusCode}).');
    }
    await _channel.invokeMethod('pair', {'apiUrl': apiUrl, 'deviceKey': deviceKey});
    return (jsonDecode(res.body) as Map<String, dynamic>)['name'] as String;
  }

  static Future<void> setApiUrl(String url) => _channel.invokeMethod('setApiUrl', url);
  static Future<void> unpair() => _channel.invokeMethod('unpair');
  static Future<void> openAccessSettings() => _channel.invokeMethod('openAccessSettings');
}
