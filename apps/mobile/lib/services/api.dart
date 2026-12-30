import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../models/inventory.dart';
import '../models/payment.dart';

/// The login ended: a new password, or the owner logged this phone out.
class LoggedOut implements Exception {
  @override
  String toString() => 'Please log in again.';
}

class ApiFailure implements Exception {
  ApiFailure(this.message);

  final String message;

  @override
  String toString() => message;
}

class NxSession {
  const NxSession({required this.baseUrl, required this.token, required this.role});

  final String baseUrl;
  final String token;
  final String role;

  bool get isOwner => role == 'owner';
}

class NxApi {
  NxApi(this.session, {http.Client? client}) : _client = client ?? http.Client();

  static const _timeout = Duration(seconds: 15);

  final NxSession session;
  final http.Client _client;

  /// Swaps the owner password or cashier PIN for a login that the owner can end from Devices.
  static Future<NxSession> login(String baseUrl, String secret, {http.Client? client}) async {
    final body = await _send(
      (client ?? http.Client()).post(
        Uri.parse('$baseUrl/api/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'secret': secret, 'client': 'app'}),
      ),
      loggingIn: true,
    );
    return NxSession(baseUrl: baseUrl, token: body['token'] as String, role: body['role'] as String);
  }

  Future<List<Payment>> pending() async {
    final body = await _get('/api/payments/pending');
    return (body['payments'] as List<dynamic>)
        .map((e) => Payment.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<Payment> confirm(String id) => _close(id, 'confirm', {});

  Future<Payment> reject(String id) =>
      _close(id, 'reject', {'reason': 'Rejected from Flutter merchant app'});

  Future<Tally> tally() async {
    final body = await _get('/api/reports/tally');
    return Tally.fromJson(body['tally'] as Map<String, dynamic>);
  }

  Future<void> logout() => _post('/api/auth/logout', {});

  Future<({List<ShopInfo> shops, String? activeShopId})> shops() async {
    final body = await _get('/api/merchant/shops');
    return (
      shops: (body['shops'] as List<dynamic>)
          .map((e) => ShopInfo.fromJson(e as Map<String, dynamic>))
          .toList(),
      activeShopId: body['activeShopId'] as String?,
    );
  }

  Future<List<LocationInfo>> locations(String shopId) async {
    final body = await _get('/api/merchant/locations?shopId=${Uri.encodeQueryComponent(shopId)}');
    return (body['locations'] as List<dynamic>)
        .map((e) => LocationInfo.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<InventoryPage> inventory({
    String? shopId,
    int page = 1,
    int pageSize = 25,
    String? q,
  }) async {
    final params = <String, String>{
      'page': '$page',
      'pageSize': '$pageSize',
      if (shopId != null) 'shopId': shopId,
      if (q != null && q.isNotEmpty) 'q': q,
    };
    final body = await _get('/api/merchant/inventory?${Uri(queryParameters: params).query}');
    return InventoryPage.fromJson(body);
  }

  Future<InventoryItem> inventoryItem(String id) async {
    final body = await _get('/api/merchant/inventory/$id');
    return InventoryItem.fromJson(body['item'] as Map<String, dynamic>);
  }

  Future<PriceCompareSettings> priceCompareSettings() async {
    final body = await _get('/api/merchant/price-compare/settings');
    return PriceCompareSettings.fromJson(body['settings'] as Map<String, dynamic>);
  }

  Future<PriceCompareSettings> updatePriceCompareSettings(Map<String, dynamic> data) async {
    final body = await _putJson('/api/merchant/price-compare/settings', data);
    return PriceCompareSettings.fromJson(body['settings'] as Map<String, dynamic>);
  }

  Future<PriceCompare> compareItemPrice(String id, {double? latitude, double? longitude}) async {
    final body = await _post(
      '/api/merchant/inventory/$id/price-compare',
      {
        if (latitude != null && longitude != null) 'latitude': latitude,
        if (latitude != null && longitude != null) 'longitude': longitude,
      },
      timeout: const Duration(seconds: 25),
    );
    return PriceCompare.fromJson(body['compare'] as Map<String, dynamic>);
  }

  Future<InventoryItem> createInventory(Map<String, dynamic> data) async {
    final body = await _post('/api/merchant/inventory', data);
    return InventoryItem.fromJson(body['item'] as Map<String, dynamic>);
  }

  Future<InventoryItem> updateInventory(String id, Map<String, dynamic> data) async {
    final body = await _putJson('/api/merchant/inventory/$id', data);
    return InventoryItem.fromJson(body['item'] as Map<String, dynamic>);
  }

  Future<InventoryItem> putInventoryFile(String id, String kind, List<int> bytes, String mime) async {
    final body = await _send(
      _client.put(
        Uri.parse('${session.baseUrl}/api/merchant/inventory/$id/files/$kind'),
        headers: {..._auth, 'Content-Type': mime},
        body: bytes,
      ),
    );
    return InventoryItem.fromJson(body['item'] as Map<String, dynamic>);
  }

  Future<InventoryItem> deleteInventoryFile(String id, String kind) async {
    final body = await _send(
      _client.delete(
        Uri.parse('${session.baseUrl}/api/merchant/inventory/$id/files/$kind'),
        headers: _auth,
      ),
    );
    return InventoryItem.fromJson(body['item'] as Map<String, dynamic>);
  }

  Future<Uint8List?> inventoryFileBytes(String id, String kind) async {
    final http.Response res;
    try {
      res = await _client
          .get(
            Uri.parse('${session.baseUrl}/api/merchant/inventory/$id/files/$kind'),
            headers: _auth,
          )
          .timeout(_timeout);
    } on Exception {
      throw ApiFailure('Could not reach the shop computer. Check the address and the Wi-Fi.');
    }
    if (res.statusCode == 401) throw LoggedOut();
    if (res.statusCode == 404) return null;
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiFailure('Could not load that file.');
    }
    return res.bodyBytes;
  }

  Future<Payment> _close(String id, String action, Map<String, dynamic> data) async {
    final body = await _post('/api/payments/$id/$action', data);
    return Payment.fromJson(body['payment'] as Map<String, dynamic>);
  }

  Map<String, String> get _auth => {'Authorization': 'Bearer ${session.token}'};

  Future<Map<String, dynamic>> _get(String path, {Duration? timeout}) =>
      _send(_client.get(Uri.parse('${session.baseUrl}$path'), headers: _auth), timeout: timeout);

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> data, {Duration? timeout}) => _send(
        _client.post(
          Uri.parse('${session.baseUrl}$path'),
          headers: {..._auth, 'Content-Type': 'application/json'},
          body: jsonEncode(data),
        ),
        timeout: timeout,
      );

  Future<Map<String, dynamic>> _putJson(String path, Map<String, dynamic> data) => _send(
        _client.put(
          Uri.parse('${session.baseUrl}$path'),
          headers: {..._auth, 'Content-Type': 'application/json'},
          body: jsonEncode(data),
        ),
      );

  static Future<Map<String, dynamic>> _send(
    Future<http.Response> request, {
    bool loggingIn = false,
    Duration? timeout,
  }) async {
    final http.Response res;
    try {
      res = await request.timeout(timeout ?? _timeout);
    } on Exception {
      throw ApiFailure('Could not reach the shop computer. Check the address and the Wi-Fi.');
    }
    Map<String, dynamic> body = {};
    try {
      body = jsonDecode(res.body) as Map<String, dynamic>;
    } on Object {
      // An error page instead of JSON; the status below decides what to say.
    }
    if (res.statusCode == 401 && !loggingIn) throw LoggedOut();
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw ApiFailure(body['message'] as String? ?? 'That did not work (error ${res.statusCode}).');
    }
    if (loggingIn && body['token'] is! String) {
      throw ApiFailure('This address does not answer like NXPayment.');
    }
    return body;
  }
}
