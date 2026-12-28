import 'package:flutter_test/flutter_test.dart';
import 'package:nxpayment_merchant/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('NXPayment app boots', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const NxPaymentApp());
    await tester.pumpAndSettle();
    expect(find.textContaining('NXPayment'), findsWidgets);
  });
}
