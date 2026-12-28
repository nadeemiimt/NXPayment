# Auto-confirm, WhatsApp and saved keys

Everything here is set on one page: **Setup** (`/merchant/onboarding`).

## How a payment is confirmed

1. Your bank says money arrived, by email (Gmail) or SMS (Android phone).
2. NXPayment reads the amount and the UPI reference from that message.
3. If exactly one payment could match, it is confirmed. If two or more could match, nothing is confirmed and **Alerts** asks you to choose.

You can always press **Confirm** yourself. Auto-confirm is off until you turn it on.

A credit can match a payment with the same amount, from when the payment was created until 15 minutes after it expired. An expired payment is never confirmed automatically; you get an alert instead. Repeat alerts for the same money (SMS and email) count once.

**What it cannot know.** Most bank alerts do not name who paid or include a note. The same amount sent outside NXPayment, while one checkout is waiting, can be taken as that checkout. Setup says this next to the auto-confirm switch.

The UPI note always starts with a code such as `NX4K7P2MQA`. When the alert includes that code, the match is that payment. When it includes a different code, nothing is confirmed automatically. The payer's name, when the alert has one, is shown on the alert. It is not used to pick a payment, because bank messages often omit it or spell it differently.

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

The phone uses the same login as Devices. There is no second key and no second pairing screen.

1. On the shop computer, open **Devices**, turn on network access, and connect the phone (scan the QR, or type the address into the app and log in).
2. In the app, turn on **Read bank SMS on this phone** and allow notification access.

The phone posts each bank alert to `/api/merchant/sms` with that login. Setup lists phones that have read an alert, and links to Devices. Logging the phone out on Devices stops it at once. A lost login is refused; the app clears the pairing and does not keep retrying.

iPhones do not let apps read SMS. Use Gmail instead.

## WhatsApp

**Without any setup**, WhatsApp on the Confirm page opens your own WhatsApp with the payment message ready to send.

**With a WhatsApp Business (Meta Cloud API) account**, enter its access token and phone number ID in Setup. NXPayment then sends the QR itself, and can check a customer's number with a code before checkout. The code needs an approved authentication template (default name `nxpayment_otp`). Meta delivers the QR message only if the customer wrote to you in the last 24 hours.

## One payment at a time

Off by default. Several checkouts can be open together. Turn on **One payment at a time** in Setup when the next sale should wait until the open one is finished.

## Where keys are kept

Saved keys (Gmail, WhatsApp, the webhook secret) are encrypted (AES-256-GCM) in the database. The website shows only their last four characters. The webhook secret is made, shown and replaced from Setup. An empty or unreadable secret does not sign a webhook.

The encryption key is `SECRETS_KEY` from `.env`. If that is empty, a random key is created in a file next to the database (`<database>.key`, mode 0600). **Back up that file with the database**: the backup in Storage does not copy it, and without it those secrets cannot be read.

An older install may have encrypted secrets with `ADMIN_TOKEN`. That name is not a live key. Leave the old value in `.env` for the first start after upgrading. NXPayment reads the secrets once and writes them again with the current key. Then remove `ADMIN_TOKEN`.

## Which routes check what

Every route needs the owner login unless it is listed here. Writes from another website are refused on every route.

| Who | Routes |
| --- | --- |
| Anyone | `GET /health`, `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/checkout/config`, `POST /api/payments`, `GET /api/payments/:id`, `GET /api/display/:code` |
| The shop computer, once | `POST /api/auth/claim` |
| A one-time pair code | `POST /api/auth/pair/claim` |
| Google, with a one-time state | `GET /api/oauth/google/callback` |
| A customer, rate limited | `POST /api/public/phone-check/send`, `POST /api/public/phone-check/verify` |
| Owner or cashier | Selling, confirming, receipts, loyalty, alerts, the WhatsApp invite, and `GET`/`POST /api/merchant/sms` |
| The owner's login | Setup, Gmail, matching settings, shops, backup, reports, and the rest of `/api/merchant/…` |
| A shopping-agent key | `/api/agent/v1/…`. An agent cannot confirm a payment |

A new public route has to be added to the list in `apps/api/test/access.test.ts` or that test fails.

## Limits

- A visitor who is not logged in can start 30 payments a minute from one address.
- Sending a phone-check code is limited to 10 tries in 10 minutes per address, and checking a code to 30 tries. One number can be sent three codes before further codes are refused, and the shop can send 200 codes an hour.
- Wrong passwords are limited. From the shop network the limit is shared, so one phone cannot lock the till by guessing.
