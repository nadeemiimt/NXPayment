# NXPayment Merchant (Flutter)

Merchant till app: log in to the shop computer, confirm or reject payments, keep inventory, basic tally.

## Run

Requires Flutter SDK 3.3+.

```bash
cd apps/mobile
flutter pub get
flutter run
```

On the shop computer open **Devices**, turn on network access, and type the address it shows (port 4380) into the app. Log in with the owner password or the cashier PIN. The owner can log the phone out from **Devices**.

The same app runs on a phone, a tablet, or a computer-sized window. **Inventory** lists items. The owner can add or edit an item, take a photo with the camera or upload one, attach a batch photo, photograph or upload the original purchase bill, and check the bill amount against what was paid for that lot. A PDF bill is upload-only. Compare asks for this device’s location and looks up nearby public prices for that item after the owner turns on web price check and saves a Gemini key. If location is denied, Compare still uses the item name and says location was not used.

**Read bank SMS on this phone** uses that same login. There is no second key. Turning it on asks for notification access, and the app posts bank alerts while the login is valid. Logging the phone out from Devices stops it. iPhones cannot read SMS.

The same screens work in the phone's browser without installing anything: scan the QR on **Devices**.

Buyer checkout stays on the web SimpleCheckout (`/checkout`); this app is the merchant confirm surface.
