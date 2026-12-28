# Test with a real ₹1 payment

NXPayment has no sandbox. This test moves real money from your UPI app to your own UPI ID. Use only accounts you control.

The automated tests (`npm run test:api`, `npm run test:e2e`) check the software without money. They cannot tell you that your UPI ID or your bank works.

1. Run `npm run dev:up`.
2. Open [Setup](http://127.0.0.1:4321/merchant/onboarding) and save your real UPI ID.
3. Open [Checkout](http://127.0.0.1:4321/checkout) and create a payment for **₹1**.
4. Scan the QR with a UPI app on your phone. Check that it shows your UPI ID, then pay.
5. Check your bank app: the money should be there.
6. Open [Confirm](http://127.0.0.1:4321/merchant/pending) and press **Confirm**. The checkout page changes to paid.
7. Open Reports: the sale is counted.

To test auto-confirm, turn it on in Setup ([how to connect Gmail or a phone](./auto-confirm.md)) and repeat steps 3 to 5. The payment should confirm itself after the bank message arrives.

Also worth trying:

- **Two payments of the same amount.** Checkout warns you. If you continue, auto-confirm leaves both for you.
- **An expired payment.** It closes after 5 minutes. Money sent after that is still in your bank, and you get an alert if auto-confirm sees it.

**Refunds.** The money goes straight to your bank, so NXPayment cannot return it. Send it back from your UPI app.
