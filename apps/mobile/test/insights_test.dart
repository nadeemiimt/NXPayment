import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nxpayment_merchant/screens/home_screen.dart';
import 'package:nxpayment_merchant/screens/insights_screen.dart';
import 'package:nxpayment_merchant/services/api.dart';

const owner = NxSession(baseUrl: 'http://shop:4380', token: 't0k', role: 'owner');
const cashier = NxSession(baseUrl: 'http://shop:4380', token: 't0k', role: 'cashier');

http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status);

Map<String, dynamic> offInsights() => {
      'from': '2026-12-01T00:00:00.000Z',
      'to': '2026-12-29T00:00:00.000Z',
      'shopId': 'shop_1',
      'patterns': [
        {'id': 'no_data', 'title': 'Not enough payments yet', 'detail': 'Patterns appear later.', 'metric': '2 so far'},
      ],
      'recommendations': <Object>[],
      'settings': {
        'enabled': false,
        'provider': 'openai',
        'model': 'gpt-4o-mini',
        'keySet': false,
        'keyLast4': null,
        'ready': false,
      },
      'ai': {
        'state': 'off',
        'message':
            "AI insights are off. Turn them on and add a provider and key to get live suggestions from this shop's sales and stock.",
        'generatedAt': null,
        'items': <Object>[],
      },
    };

void main() {
  testWidgets('owner sees insights and the off state', (tester) async {
    final client = MockClient((req) async {
      if (req.url.path == '/api/payments/pending') return json({'payments': <Object>[]});
      if (req.url.path == '/api/reports/tally') {
        return json({
          'tally': {'successCount': 1, 'failedCount': 0, 'totalSalesPaise': 500},
        });
      }
      if (req.url.path == '/api/merchant/insights') return json({'insights': offInsights()});
      return json({'message': 'unexpected ${req.url.path}'}, 500);
    });
    await tester.pumpWidget(
      MaterialApp(home: HomeScreen(api: NxApi(owner, client: client), onLoggedOut: () {})),
    );
    await tester.pumpAndSettle();
    expect(find.text('Insights'), findsOneWidget);
    await tester.tap(find.text('Insights'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('ai-insights-off')), findsOneWidget);
    expect(find.textContaining('AI insights are off'), findsOneWidget);
    expect(find.text('Use live AI insights'), findsOneWidget);
  });

  testWidgets('a cashier does not see insights', (tester) async {
    final client = MockClient((_) async => json({'payments': <Object>[]}));
    await tester.pumpWidget(
      MaterialApp(home: HomeScreen(api: NxApi(cashier, client: client), onLoggedOut: () {})),
    );
    await tester.pumpAndSettle();
    expect(find.text('Insights'), findsNothing);
  });

  testWidgets('insights screen can stay off without a key', (tester) async {
    var puts = 0;
    final client = MockClient((req) async {
      if (req.method == 'GET' && req.url.path == '/api/merchant/insights') {
        return json({'insights': offInsights()});
      }
      if (req.method == 'PUT' && req.url.path == '/api/merchant/insights/settings') {
        puts += 1;
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        expect(body['enabled'], isFalse);
        expect(body.containsKey('apiKey'), isFalse);
        return json({
          'settings': offInsights()['settings'],
        });
      }
      return json({'message': 'unexpected ${req.method} ${req.url.path}'}, 500);
    });
    await tester.pumpWidget(
      MaterialApp(home: InsightsScreen(api: NxApi(owner, client: client), onLoggedOut: () {})),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(puts, 1);
    expect(find.textContaining('AI insights are off'), findsOneWidget);
  });
}
