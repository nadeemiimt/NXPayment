import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nxpayment_merchant/main.dart';
import 'package:nxpayment_merchant/screens/home_screen.dart';
import 'package:nxpayment_merchant/screens/setup_screen.dart';
import 'package:nxpayment_merchant/services/api.dart';
import 'package:shared_preferences/shared_preferences.dart';

const cashier = NxSession(baseUrl: 'http://shop:4380', token: 't0k', role: 'cashier');

http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status);

void main() {
  testWidgets('asks for an address and a login first', (tester) async {
    SharedPreferences.setMockInitialValues({'configured': true, 'apiUrl': 'http://192.168.1.5:3847'});
    await tester.pumpWidget(const NxPaymentApp());
    await tester.pumpAndSettle();
    expect(find.text('Owner password or cashier PIN'), findsOneWidget);
    expect(find.text('http://192.168.1.5:3847'), findsOneWidget);
  });

  test('an address without http:// still works', () {
    expect(normalizeAddress(' 192.168.1.20:4380/ '), 'http://192.168.1.20:4380');
    expect(normalizeAddress('http://shop:4380'), 'http://shop:4380');
  });

  test('logs in and sends the token with later requests', () async {
    final client = MockClient((req) async {
      if (req.url.path == '/api/auth/login') {
        expect(jsonDecode(req.body), {'secret': '482913', 'client': 'app'});
        return json({'role': 'cashier', 'token': 't0k'});
      }
      expect(req.headers['Authorization'], 'Bearer t0k');
      return json({'payments': <Object>[]});
    });
    final session = await NxApi.login('http://shop:4380', '482913', client: client);
    expect(session.isOwner, isFalse);
    expect(await NxApi(session, client: client).pending(), isEmpty);
  });

  test('shows the reason a login failed', () async {
    final client = MockClient(
      (_) async => json({'error': 'wrong_password', 'message': 'That password or PIN is not right.'}, 401),
    );
    await expectLater(
      NxApi.login('http://shop:4380', 'nope', client: client),
      throwsA(isA<ApiFailure>().having((e) => e.message, 'message', contains('not right'))),
    );
  });

  testWidgets('a cashier sees no tally', (tester) async {
    final paths = <String>[];
    final client = MockClient((req) async {
      paths.add(req.url.path);
      return json({'payments': <Object>[]});
    });
    await tester.pumpWidget(
      MaterialApp(home: HomeScreen(api: NxApi(cashier, client: client), onLoggedOut: () {})),
    );
    await tester.pumpAndSettle();
    expect(paths, ['/api/payments/pending']);
    expect(find.text('Open tally'), findsNothing);
    expect(find.text('Inventory'), findsOneWidget);
  });

  testWidgets('goes back to the login when the owner logs the phone out', (tester) async {
    var out = false;
    final client = MockClient((_) async => json({'error': 'login_required'}, 401));
    await tester.pumpWidget(
      MaterialApp(home: HomeScreen(api: NxApi(cashier, client: client), onLoggedOut: () => out = true)),
    );
    await tester.pumpAndSettle();
    expect(out, isTrue);
  });
}
