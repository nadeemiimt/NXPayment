import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { htmlToText, parseCreditAlert } from "../src/lib/credit-parser.js";

const received: Array<[string, number, string | null]> = [
  ["Rs.100.00 credited to HDFC Bank A/c XX1234 on 28-12-26 from VPA rahul@okaxis (UPI 529112345678)", 10000, "529112345678"],
  ["Dear Customer, your A/c XX99 is credited by Rs.1,250.50 on 28Dec26 by asha@ybl. RRN 612345678901. Avl Bal Rs.45,000.00", 125050, "612345678901"],
  ["INR 1,00,000 credited to your account XX12. Available balance: INR 2,50,000.00", 10000000, null],
  ["Balance: Rs 5,000. Rs 100 credited to your a/c.", 10000, null],
  ["You have received ₹240 from Rahul", 24000, null],
  ["Received Rs.1 from asha@ybl. UPI Ref No 512345678901", 100, "512345678901"],
  ["Rs. 1.00 has been successfully credited to your account **1234 by VPA a.b@ybl on 28-12-26. Your UPI transaction reference number is 529987654321.\nNever share your OTP with anyone. For a loan offer visit our site.", 100, "529987654321"],
];

const ignored: Array<[string, string]> = [
  ["money sent", "ICICI Bank Acct XX123 debited for Rs 240.00 on 17-Nov-26; SWIGGY credited. UPI:612345678901"],
  ["money sent to a VPA", "Rs.500 debited from A/c XX12 and credited to rahul@ybl"],
  ["you paid", "You have paid Rs 100 to Rahul. Payment received by merchant."],
  ["request", "Rahul has requested ₹100. Rs 100 will be debited on approval"],
  ["collect request", "Received a payment request of Rs 100 from shop@ybl"],
  ["future", "Rs 100 will be credited to your account in 2 days"],
  ["not credited", "Rs 100 has not been credited to your account"],
  ["failed", "Payment of Rs 100 received has failed"],
  ["refund", "Refund of Rs 100 credited to your account"],
  ["cashback", "Cashback Rs 25 credited to your wallet"],
  ["card bill", "Payment of Rs 5,000 received for your Credit Card XX11"],
  ["two amounts", "Rs 100 credited and Rs 200 credited to your account"],
  ["words after the number", "Rs 1 lakh credited to your account"],
  ["only a balance", "Your available balance is Rs 5,000. Interest credited"],
  ["no money", "Your parcel was received"],
  ["bad decimals", "Rs 100.123 credited to your account"],
  ["empty", ""],
];

describe("bank alert parser", () => {
  for (const [text, amountPaise, utr] of received) {
    it(`reads: ${text.slice(0, 60)}`, () => {
      const credit = parseCreditAlert(text);
      assert.equal(credit?.amountPaise, amountPaise);
      assert.equal(credit?.utr, utr);
    });
  }
  for (const [name, text] of ignored) {
    it(`ignores ${name}`, () => assert.equal(parseCreditAlert(text), null));
  }

  it("finds who paid", () => {
    assert.equal(parseCreditAlert("Rs.100 credited to a/c XX1 from VPA rahul@okaxis")?.payer, "rahul@okaxis");
  });

  it("reads HTML bank emails and skips hidden style text", () => {
    const html = `<style>.x{content:"Rs 999 credited"}</style><p>Dear Customer,</p><td>&#8377;&nbsp;75.00 is credited to your account</td>`;
    assert.equal(parseCreditAlert(htmlToText(html))?.amountPaise, 7500);
  });
});
