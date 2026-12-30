# NXPayment

UPI checkout software for a shop. Customers pay the shop's own UPI ID; NXPayment shows the QR, tracks each payment until someone confirms it, keeps stock, points and GST figures, and prints receipts. It is **not** a payment company: money never passes through it, and it does not see your bank account.

| Path | What it is |
| --- | --- |
| `apps/api` | Fastify and SQLite |
| `apps/web` | Next.js merchant pages, customer checkout, counter display |
| `apps/mobile` | Flutter app to confirm payments |
| `packages/shared` | Money and UPI helpers |
| `deploy/` | Docker files and `.env.example` |

## Run a shop

Needs Node 20.12 or newer.

```bash
npm install
npm start
```

Open [http://localhost:4321/merchant](http://localhost:4321/merchant) on the same computer.

1. Set the owner password.
2. In **Setup**, enter your UPI ID and shop name.
3. On **Home**, add items from inventory (search or pick, then set the quantity) or enter an amount when there is no item. For UPI, tap **Show QR**. When your bank shows the money, tap **Money received**. For cash, tap **Cash**, tap each note and coin the customer gave (or type the total), check the change against the bill, and confirm.

No `.env` file is needed. To change ports or the payment time limit, copy `deploy/.env.example` to `.env`.

`npm start` builds the web app and runs it in production mode. Do not run a shop on `npm run dev:up`: the development server is for changing the code, uses about three times the memory and is not made to stay on for weeks.

### Upgrading an older install

Stop NXPayment, update the code, then run `npm install` and `npm start`. The first start copies the database to `<database>.before-v10` and upgrades it; sales, stock and settings are kept. You then set the owner password on that computer. Until you do, other devices cannot set it.

If that database was encrypted with the old `ADMIN_TOKEN`, leave that value in `.env` for this first start only. NXPayment reads the saved secrets once and writes them again under `SECRETS_KEY`, or under the key file next to the database when `SECRETS_KEY` is empty. Remove `ADMIN_TOKEN` after that start. The backup does not include the key file: copy it, or `SECRETS_KEY`, with the database.

### Phones and counter displays

NXPayment answers only on its own computer until you turn on **Devices → Network access**. That opens port 4380 on the shop's Wi-Fi.

- **Phone:** tap **Connect cashier phone** or **Connect my own phone** and scan the QR. It works once and for 10 minutes. The Android app can also read bank SMS with that same login. There is no second key. iPhones cannot read SMS; use Gmail from Setup instead.
- **Counter display:** tap **New display** and scan the QR with the tablet that faces the customer. It needs no login and shows only the amount and the UPI QR.
- **Cashier PIN:** a cashier can sell, confirm and print, but cannot see costs or reports or change the UPI ID, shops or backup.
- Log out a lost phone from the same page.

The connection is plain HTTP, so use a password-protected Wi-Fi that customers do not share. Do not forward the port to the internet.

### Forgotten password

On the shop computer, run `npm run reset-login`, then open the merchant page and set a new one. All devices are logged out. Sales data is kept.

### Backup and restore

In **Backup**, enter a path on a USB drive or another disk. NXPayment then copies the database every 5 minutes, checks each copy, and keeps recent daily copies. Home shows a warning when a backup fails. The copy does not include the encryption key file next to the database. Copy that file, or `SECRETS_KEY`, as well. Without it, a restore cannot read Gmail, WhatsApp or webhook secrets.

To restore, stop NXPayment and run:

```bash
npm run restore -- /path/to/nxpayment-backup.sqlite
```

The current database is kept beside the restored one.

### Docker

```bash
cp deploy/.env.example .env
docker compose -f deploy/docker-compose.yml up --build
```

The web app is on `localhost:4321`. The first login asks for a setup code, which is in the log: `docker compose -f deploy/docker-compose.yml logs api`. Set `LAN_HOST` in `.env` to the computer's network address so the QR codes for phones are right.

## How it behaves

- **Confirming.** You confirm each payment yourself. After Gmail or the phone app is connected, Setup can turn on **Confirm payments automatically**. That runs only when exactly one open payment matches. Two possible matches stay for you to choose. **Mark as paid** on Payments covers money that arrived after a payment closed, and puts stock and points back on that sale.
- **Same amount from outside.** Most bank alerts do not name who paid or include a note. The same amount sent outside NXPayment, while one checkout is waiting, can be taken as that checkout. The UPI note always starts with an NX code. When the alert includes that code, the match is that payment. A different code is not confirmed automatically. Setup says this next to the switch.
- **One payment at a time** is off. Turn it on in Setup when the next sale should wait until the open one is finished.
- **Same amount.** Starting a second open payment of the same amount to the same UPI ID asks first, because the two look alike in bank messages that have no NX code.
- **Time limit.** A payment closes after 5 minutes (`PAYMENT_TTL_MS`), and its stock and points are given back. If the money arrived anyway, use **Mark as paid** in Payments.
- **Stock** is held while a sale is open. A sale below cost is stopped; below your minimum profit it warns or stops.
- **Inventory photos.** The owner can attach an item photo, a batch photo for reference, and the original purchase bill. Each photo can be taken with the camera or uploaded. A PDF bill is uploaded. Photos and bills stay in the shop database. Enter the amount on the bill to check it against what was paid for that lot. The Flutter merchant app has the same inventory add, edit, camera, upload, and bill check.
- **Web price check.** Off until the owner turns it on in Inventory and saves a Gemini key. Then Compare asks for this device’s location and looks up nearby public prices for the same or a similar product. The panel shows the shop selling price, a few public prices with the source name, and whether this shop is higher or lower. If location is denied, Compare still looks up the item by name and says location was not used. The key is stored encrypted and never shown again. With no key, Compare says the check is off. The Flutter inventory has the same Compare action.
- **GST** is fixed on each sale when it is confirmed. Reports use India time and a financial year from April. Shops without GST registration should set the rate to 0.
- **Cash and UPI** are chosen on **Take a payment**. The cashier can add inventory items, set each quantity, and the bill total comes from those items. An amount can still be typed when there is no item. UPI stays the default and still shows the QR. Cash does not show a QR: the cashier taps each note and coin the customer gave, or types the total. Cash given is the sum of those counts. Change uses the item bill total when items are on the bill. The screen shows the change to return, and a sale is refused if that amount is less than the bill. The same cash tender is still on the sale page after a UPI QR is opened. The receipt records the bill, the cash given, and the change. Reports and tally count cash apart from UPI. Cash does not wait for a bank credit. Card at the counter is still a button on the UPI sale. Paying through a card company is not available. Stock, points, GST and the 5-minute limit still apply.

## Shopping agents

Off by default. In **Setup**, turn on **Allow shopping agents** and create a key. The key is shown once and stored as a hash.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/agent/v1/openapi.json` | API description |
| `GET` | `/api/agent/v1/catalog` | Items for sale |
| `POST` | `/api/agent/v1/quote` | Price a cart `{ lines: [{ itemId, qty }] }` |
| `POST` | `/api/agent/v1/payments` | Start a payment |
| `GET` | `/api/agent/v1/payments/:id` | Status of its own payment |

Send `Authorization: Bearer <key>`. An agent can never confirm a payment.

## Webhooks

With a webhook URL in Setup, NXPayment posts each status change, signed with HMAC-SHA256 in `X-NXPayment-Signature`. A failed delivery is logged and not sent again.

## Development

```bash
npm run dev:up        # both, with live reload
npm run test:api
npm run typecheck:api
npm run test:e2e:install && npm run test:e2e
```

Browser tests use their own ports and a temporary database, so they do not touch a running shop.

### Who may call a route

Every API route needs the **owner** login unless it says otherwise. Set the level for a route file, or for one route:

```ts
await app.register(withAccess("staff", paymentRoutes));        // owner or cashier
app.get("/api/thing", { config: { access: "public" } }, handler); // anyone on the network
```

Levels are `owner`, `staff`, `agent` and `public` (`apps/api/src/lib/access.ts`). A `public` or `agent` route must make its own check. Writes that come from another website are refused on every route, whatever its level. `apps/api/test/access.test.ts` lists every route with its level and fails when a new one is missing from the list.

Amounts are whole paise everywhere.
