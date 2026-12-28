# NXPayment Merchant (Flutter)

Merchant till app: local API URL config, pending Confirm/Reject, basic tally, and bank SMS auto-confirm on Android ([setup](../../docs/auto-confirm.md#bank-sms-on-an-android-phone)).

## Run

Built with Flutter 3.24 and Java 17. Newer Flutter versions need a newer Android Gradle plugin than this app uses.

```bash
cd apps/mobile
flutter pub get
flutter run
```

Point the setup screen at your API (default `http://127.0.0.1:3847`). On a physical device, use your machine LAN IP.

Buyer checkout stays on the web SimpleCheckout (`/checkout`); this app is the merchant confirm surface.

Build an installable app with `flutter build apk --release`.
