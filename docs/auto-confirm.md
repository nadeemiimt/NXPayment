# Auto-confirm, WhatsApp and saved keys

Everything here is set on one page: **Setup** (`/merchant/onboarding`).

## How a payment is confirmed

1. Your bank says money arrived, by email (Gmail) or SMS (Android phone).
2. NXPayment reads the amount and the UPI reference from that message.
3. If exactly one payment could match, it is confirmed. If two or more could match, nothing is confirmed and **Alerts** asks you to choose.

You can always press **Confirm** yourself. Auto-confirm is off until you turn it on.

A credit can match a payment with the same amount, from when the payment was created until 15 minutes after it expired. An expired payment is never confirmed automatically; you get an alert instead. Repeat alerts for the same money (SMS and email) count once.

**What it cannot know.** Someone who sends you the same amount outside NXPayment while one checkout is waiting looks the same as the customer. For large amounts, check your bank app before handing over goods.

## Gmail

You need a Google Cloud project. It is free.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and turn on the **Gmail API**.
2. Set up the OAuth consent screen and add your own Gmail address as a test user.
3. Create an OAuth client of type **Web application** with this redirect address: `http://127.0.0.1:3847/api/oauth/google/callback`
4. Download its JSON file.
5. In Setup, open **Set up Gmail**, choose the file, then press **Connect Gmail**.

Access is read-only, and only emails that look like credits from known banks are used. While the Google app is in "Testing", Google ends the connection after 7 days and Setup shows **Connect again**. Publishing the Google app removes that limit.

Yahoo is not supported.

## Bank SMS on an Android phone

1. In Setup, type a name for the phone and press **Add phone**. Copy the key; it is shown once.
2. In the phone app, open **Bank SMS auto-confirm**, paste the key and connect.
3. Allow notification access when asked.

The phone must reach the API, so enter your computer's network address (such as `http://192.168.1.10:3847`) as the API URL in the app. On plain `http`, the key crosses your local network unencrypted; use a network you trust, or `https`. Press **Remove** in Setup to stop a lost phone at once.

iPhones do not let apps read SMS. Use Gmail instead.

## WhatsApp

**Without any setup**, WhatsApp on the Confirm page opens your own WhatsApp with the payment message ready to send.

**With a WhatsApp Business (Meta Cloud API) account**, enter its access token and phone number ID in Setup. NXPayment then sends the QR itself, and can check a customer's number with a code before checkout. The code needs an approved authentication template (default name `nxpayment_otp`). Meta delivers the QR message only if the customer wrote to you in the last 24 hours.

## Where keys are kept

Saved keys are encrypted (AES-256-GCM) in the database. The website shows only their last four characters.

The encryption key is `SECRETS_KEY` from `.env`. If that is empty, a random key is created in a file next to the database (`<database>.key`). **Back up that file with the database**: the backup in Storage does not copy it, and without it you must enter the saved keys again.

## Which routes check what

| Routes | Who may call them |
| --- | --- |
| `/api/merchant/…` | The merchant |
| `/api/observer/…` | A paired phone, with its key |
| `/api/oauth/google/callback` | Google, with a one-time state value that lasts 10 minutes |
| `/api/public/…` | Customers at checkout. Sending and checking codes is rate limited |
