# NXPayment Merchant (Flutter)

Merchant till app: log in to the shop computer, confirm or reject payments, basic tally.

## Run

Requires Flutter SDK 3.3+.

```bash
cd apps/mobile
flutter pub get
flutter run
```

On the shop computer open **Devices**, turn on network access, and type the address it shows (port 4380) into the app. Log in with the owner password or the cashier PIN. The owner can log the phone out from **Devices**.

**Read bank SMS on this phone** uses that same login. There is no second key. Turning it on asks for notification access, and the app posts bank alerts while the login is valid. Logging the phone out from Devices stops it. iPhones cannot read SMS.

The same screens work in the phone's browser without installing anything: scan the QR on **Devices**.

Buyer checkout stays on the web SimpleCheckout (`/checkout`); this app is the merchant confirm surface.
