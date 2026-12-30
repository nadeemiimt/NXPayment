import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nxpayment_merchant/models/inventory.dart';
import 'package:nxpayment_merchant/screens/inventory_form_screen.dart';
import 'package:nxpayment_merchant/screens/inventory_screen.dart';
import 'package:nxpayment_merchant/services/api.dart';
import 'package:nxpayment_merchant/services/location_source.dart';
import 'package:nxpayment_merchant/services/photo_source.dart';

const owner = NxSession(baseUrl: 'http://shop:4380', token: 't0k', role: 'owner');

final png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
);

http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status);

Map<String, dynamic> soap({
  bool photo = false,
  bool bill = false,
  int? billAmount,
  String? billCheck,
}) =>
    {
      'id': 'inv_soap',
      'shopId': 'shop_1',
      'name': 'Neem soap',
      'sku': null,
      'qty': 25,
      'qtyDisplay': null,
      'unitPricePaise': 500,
      'bulkQty': 100,
      'bulkCostPaise': 20000,
      'locationId': null,
      'locationName': null,
      'packSize': null,
      'batchNo': 'B12',
      'expiryDate': null,
      'saleMode': 'unit',
      'weightUnit': null,
      'hasItemImage': photo,
      'hasBatchImage': photo,
      'hasPurchaseBill': bill,
      'itemImageMime': photo ? 'image/png' : null,
      'batchImageMime': photo ? 'image/png' : null,
      'purchaseBillMime': bill ? 'image/png' : null,
      'purchaseBillAmountPaise': billAmount,
      'billCheck': billCheck,
      'createdAt': '2026-12-29T00:00:00.000Z',
      'updatedAt': '2026-12-29T00:00:00.000Z',
    };

class FakeLocation implements LocationSource {
  FakeLocation(this.fix);
  final DeviceFix? fix;
  int asks = 0;

  @override
  Future<DeviceFix?> current() async {
    asks += 1;
    return fix;
  }
}

class FakePhotos implements PhotoSource {
  FakePhotos(this.file);
  final PickedBytes file;
  int camera = 0;
  int uploads = 0;
  int bills = 0;

  @override
  Future<PickedBytes?> takePhoto() async {
    camera += 1;
    return file;
  }

  @override
  Future<PickedBytes?> uploadPhoto() async {
    uploads += 1;
    return file;
  }

  @override
  Future<PickedBytes?> uploadBill() async {
    bills += 1;
    return file;
  }
}

MockClient shopClient({
  required List<Map<String, dynamic>> items,
  void Function(http.Request req)? onPutFile,
  Map<String, dynamic>? created,
}) {
  return MockClient((req) async {
    if (req.url.path == '/api/merchant/shops') {
      return json({
        'shops': [
          {'id': 'shop_1', 'name': 'Main', 'businessType': 'retail'},
        ],
        'activeShopId': 'shop_1',
      });
    }
    if (req.url.path == '/api/merchant/locations') {
      return json({'locations': <Object>[], 'shopId': 'shop_1'});
    }
    if (req.method == 'GET' && req.url.path == '/api/merchant/price-compare/settings') {
      return json({
        'settings': {
          'enabled': false,
          'keySet': false,
          'keyLast4': null,
          'ready': false,
        },
      });
    }
    if (req.method == 'POST' && req.url.path.endsWith('/price-compare')) {
      return json({
        'compare': {
          'state': 'off',
          'message':
              'Web price check is off. Turn it on and save a Gemini key to compare this item with public prices.',
          'itemId': 'inv_soap',
          'itemName': 'Neem soap',
          'shopPricePaise': 500,
          'unitLabel': 'piece',
          'query': 'Neem soap',
          'locationUsed': false,
          'prices': <Object>[],
          'typicalPaise': null,
          'verdict': null,
          'settings': {
            'enabled': false,
            'keySet': false,
            'keyLast4': null,
            'ready': false,
          },
        },
      });
    }
    if (req.method == 'GET' && req.url.path == '/api/merchant/inventory') {
      return json({
        'items': items,
        'shopId': 'shop_1',
        'page': 1,
        'pageSize': 25,
        'total': items.length,
        'totalPages': 1,
      });
    }
    if (req.method == 'POST' && req.url.path == '/api/merchant/inventory') {
      return json({'item': created ?? soap()}, 201);
    }
    if (req.method == 'PUT' && req.url.path.contains('/files/')) {
      onPutFile?.call(req);
      return json({'item': soap(photo: true, bill: true, billAmount: 20000, billCheck: 'match')});
    }
    if (req.method == 'GET' && req.url.path.contains('/files/')) {
      return http.Response.bytes(png, 200, headers: {'content-type': 'image/png'});
    }
    if (req.method == 'PUT' && req.url.path.startsWith('/api/merchant/inventory/')) {
      return json({'item': soap()});
    }
    return json({'message': 'unexpected ${req.method} ${req.url.path}'}, 500);
  });
}

Future<void> setSize(WidgetTester tester, Size size) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

void main() {
  test('bill check compares the bill with the lot cost', () {
    expect(billCheckText('match', 20000, 20000), contains('matches the initial purchase of ₹200.00'));
    expect(
      billCheckText('mismatch', 18000, 20000),
      contains('does not match the initial purchase of ₹200.00'),
    );
  });

  test('sends inventory files as the request body with the login token', () async {
    late http.Request seen;
    final client = MockClient((req) async {
      seen = req;
      return json({'item': soap(photo: true)});
    });
    await NxApi(owner, client: client).putInventoryFile('inv_soap', 'item-image', png, 'image/png');
    expect(seen.headers['Authorization'], 'Bearer t0k');
    expect(seen.headers['Content-Type'], 'image/png');
    expect(seen.bodyBytes, png);
  });

  testWidgets('lists inventory and opens add item on a phone', (tester) async {
    await setSize(tester, const Size(390, 844));
    final photos = FakePhotos(PickedBytes(bytes: png, mime: 'image/png', name: 'item.png'));
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryScreen(
          api: NxApi(owner, client: shopClient(items: [soap()])),
          photos: photos,
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Neem soap'), findsOneWidget);
    expect(find.text('Add item'), findsOneWidget);
    await tester.tap(find.text('Add item'));
    await tester.pumpAndSettle();
    expect(find.text('New item'), findsOneWidget);
    expect(find.text('Take photo'), findsNWidgets(3));
    expect(find.text('Upload photo'), findsNWidgets(2));
    expect(find.text('Upload bill'), findsOneWidget);
  });

  testWidgets('camera and bill check work on a tablet-sized window', (tester) async {
    await setSize(tester, const Size(820, 1180));
    final photos = FakePhotos(PickedBytes(bytes: png, mime: 'image/png', name: 'item.png'));
    final puts = <String>[];
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryFormScreen(
          api: NxApi(
            owner,
            client: shopClient(
              items: const [],
              onPutFile: (req) => puts.add(req.url.path),
            ),
          ),
          shop: const ShopInfo(id: 'shop_1', name: 'Main', businessType: 'retail'),
          locations: const [],
          photos: photos,
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Item name'), 'Neem soap');
    await tester.enterText(find.widgetWithText(TextField, 'Selling price (₹ per piece)'), '5');
    await tester.enterText(find.widgetWithText(TextField, 'In stock now (pieces)'), '25');
    await tester.enterText(find.widgetWithText(TextField, 'Bought in a lot of (pieces)'), '100');
    await tester.enterText(find.widgetWithText(TextField, 'Paid for that lot (₹)'), '200');
    await tester.tap(find.text('Take photo').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Take photo').at(1));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Upload bill'));
    await tester.tap(find.text('Upload bill'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.widgetWithText(TextField, 'Amount on the bill (₹)'));
    await tester.enterText(find.widgetWithText(TextField, 'Amount on the bill (₹)'), '180');
    await tester.pumpAndSettle();
    expect(find.textContaining('does not match the initial purchase of ₹200.00'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Amount on the bill (₹)'), '200');
    await tester.pumpAndSettle();
    expect(find.textContaining('matches the initial purchase of ₹200.00'), findsOneWidget);
    await tester.ensureVisible(find.text('Save item'));
    await tester.tap(find.text('Save item'));
    await tester.pumpAndSettle();
    expect(photos.camera, 2);
    expect(photos.bills, 1);
    expect(puts, [
      '/api/merchant/inventory/inv_soap/files/item-image',
      '/api/merchant/inventory/inv_soap/files/batch-image',
      '/api/merchant/inventory/inv_soap/files/purchase-bill',
    ]);
  });

  testWidgets('check bill sits beside the list on a computer-sized window', (tester) async {
    await setSize(tester, const Size(1280, 800));
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryScreen(
          api: NxApi(
            owner,
            client: shopClient(
              items: [soap(photo: true, bill: true, billAmount: 18000, billCheck: 'mismatch')],
            ),
          ),
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('Bill does not match the initial purchase'), findsOneWidget);
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Check bill'));
    await tester.pumpAndSettle();
    expect(find.text('Check purchase bill for Neem soap'), findsOneWidget);
    expect(find.byKey(const Key('saved-bill-check')), findsOneWidget);
    expect(find.textContaining('does not match the initial purchase of ₹200.00'), findsOneWidget);
    expect(find.text('Batch image'), findsOneWidget);
  });

  testWidgets('compare shows the off state until a key is saved', (tester) async {
    await setSize(tester, const Size(390, 844));
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryScreen(
          api: NxApi(owner, client: shopClient(items: [soap()])),
          location: FakeLocation(null),
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Web price check'), findsOneWidget);
    expect(find.textContaining('Off until this shop turns it on'), findsOneWidget);
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Compare'));
    await tester.pumpAndSettle();
    expect(find.text('Web prices for Neem soap'), findsOneWidget);
    expect(find.byKey(const Key('price-compare-off')), findsOneWidget);
    expect(find.textContaining('Your selling price ₹5.00 per piece'), findsOneWidget);
  });

  testWidgets('compare lists public prices and says the shop is higher', (tester) async {
    await setSize(tester, const Size(820, 1180));
    final client = MockClient((req) async {
      if (req.url.path == '/api/merchant/shops') {
        return json({
          'shops': [
            {'id': 'shop_1', 'name': 'Main', 'businessType': 'retail'},
          ],
          'activeShopId': 'shop_1',
        });
      }
      if (req.url.path == '/api/merchant/locations') {
        return json({'locations': <Object>[], 'shopId': 'shop_1'});
      }
      if (req.method == 'GET' && req.url.path == '/api/merchant/inventory') {
        return json({
          'items': [soap()],
          'shopId': 'shop_1',
          'page': 1,
          'pageSize': 25,
          'total': 1,
          'totalPages': 1,
        });
      }
      if (req.method == 'GET' && req.url.path == '/api/merchant/price-compare/settings') {
        return json({
          'settings': {
            'enabled': true,
            'keySet': true,
            'keyLast4': 'key1',
            'ready': true,
          },
        });
      }
      if (req.method == 'POST' && req.url.path.endsWith('/price-compare')) {
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        expect(body['latitude'], 12.97);
        expect(body['longitude'], 77.59);
        return json({
          'compare': {
            'state': 'live',
            'message': 'Your price is higher than these public prices.',
            'itemId': 'inv_soap',
            'itemName': 'Neem soap',
            'shopPricePaise': 500,
            'unitLabel': 'piece',
            'query': 'Neem soap',
            'locationUsed': true,
            'prices': [
              {'source': 'BigBasket', 'title': 'Neem soap 100g', 'pricePaise': 400, 'url': null},
              {'source': 'Amazon', 'title': 'Neem soap', 'pricePaise': 450, 'url': null},
            ],
            'typicalPaise': 425,
            'verdict': 'higher',
            'settings': {
              'enabled': true,
              'keySet': true,
              'keyLast4': 'key1',
              'ready': true,
            },
          },
        });
      }
      return json({'message': 'unexpected ${req.method} ${req.url.path}'}, 500);
    });
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryScreen(
          api: NxApi(owner, client: client),
          location: FakeLocation(const DeviceFix(latitude: 12.97, longitude: 77.59)),
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Compare'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('price-compare-verdict')), findsOneWidget);
    expect(find.text('Your price is higher than these public prices.'), findsOneWidget);
    expect(find.text('BigBasket'), findsOneWidget);
    expect(find.text('Amazon'), findsOneWidget);
    expect(find.text('₹4.00'), findsOneWidget);
  });

  testWidgets('compare still runs by item name when location is denied', (tester) async {
    await setSize(tester, const Size(390, 844));
    final client = MockClient((req) async {
      if (req.url.path == '/api/merchant/shops') {
        return json({
          'shops': [
            {'id': 'shop_1', 'name': 'Main', 'businessType': 'retail'},
          ],
          'activeShopId': 'shop_1',
        });
      }
      if (req.url.path == '/api/merchant/locations') {
        return json({'locations': <Object>[], 'shopId': 'shop_1'});
      }
      if (req.method == 'GET' && req.url.path == '/api/merchant/inventory') {
        return json({
          'items': [soap()],
          'shopId': 'shop_1',
          'page': 1,
          'pageSize': 25,
          'total': 1,
          'totalPages': 1,
        });
      }
      if (req.method == 'GET' && req.url.path == '/api/merchant/price-compare/settings') {
        return json({
          'settings': {
            'enabled': true,
            'keySet': true,
            'keyLast4': 'key1',
            'ready': true,
          },
        });
      }
      if (req.method == 'POST' && req.url.path.endsWith('/price-compare')) {
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        expect(body.containsKey('latitude'), isFalse);
        return json({
          'compare': {
            'state': 'live',
            'message': 'Your price is higher than these public prices. Location was not used.',
            'itemId': 'inv_soap',
            'itemName': 'Neem soap',
            'shopPricePaise': 500,
            'unitLabel': 'piece',
            'query': 'Neem soap',
            'locationUsed': false,
            'prices': [
              {'source': 'BigBasket', 'title': 'Neem soap 100g', 'pricePaise': 400, 'url': null},
            ],
            'typicalPaise': 400,
            'verdict': 'higher',
            'settings': {
              'enabled': true,
              'keySet': true,
              'keyLast4': 'key1',
              'ready': true,
            },
          },
        });
      }
      return json({'message': 'unexpected ${req.method} ${req.url.path}'}, 500);
    });
    await tester.pumpWidget(
      MaterialApp(
        home: InventoryScreen(
          api: NxApi(owner, client: client),
          location: FakeLocation(null),
          onLoggedOut: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byType(PopupMenuButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Compare'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Location was not used'), findsOneWidget);
    expect(find.text('BigBasket'), findsOneWidget);
  });
}
