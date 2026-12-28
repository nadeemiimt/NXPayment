import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isTrustedBankEmail, phoneSourceTrust } from "../src/lib/credit-sources.js";

const SMS = "com.google.android.apps.messaging";

describe("which phone alerts are trusted", () => {
  it("trusts registered bank senders and merchant apps", () => {
    assert.equal(phoneSourceTrust(SMS, "VM-HDFCBK"), "trusted");
    assert.equal(phoneSourceTrust(SMS, "AD-SBIINB-S"), "trusted");
    assert.equal(phoneSourceTrust("com.phonepe.app.business", "PhonePe Business"), "trusted");
  });
  it("ignores people texting a fake credit", () => {
    assert.equal(phoneSourceTrust(SMS, "+919876543210"), "ignore");
    assert.equal(phoneSourceTrust(SMS, "HDFC Bank"), "ignore");
    assert.equal(phoneSourceTrust("com.whatsapp", "VM-HDFCBK"), "ignore");
  });
  it("only shows a hint for apps with chat and for unknown sender codes", () => {
    assert.equal(phoneSourceTrust("com.google.android.apps.nbu.paisa.user", "Rahul"), "hint");
    assert.equal(phoneSourceTrust(SMS, "VM-MYBANK"), "hint");
    assert.equal(phoneSourceTrust(SMS, "VM-MYBANK", ["mybank"]), "trusted");
  });
});

describe("which emails are trusted", () => {
  const mail = (from: string, auth: string) => [
    { name: "Authentication-Results", value: auth },
    { name: "From", value: from },
  ];
  const pass = (domain: string) => `mx.google.com; spf=pass; dmarc=pass (p=REJECT) header.from=${domain}`;

  it("needs a bank domain that Google verified", () => {
    assert.ok(isTrustedBankEmail(mail("HDFC <alerts@hdfcbank.net>", pass("hdfcbank.net"))));
    assert.ok(isTrustedBankEmail(mail("alerts@mail.icici.bank.in", pass("icici.bank.in"))));
    assert.ok(isTrustedBankEmail(mail("a@mybank.example", pass("mybank.example")), ["mybank.example"]));
  });
  it("rejects forged and look-alike senders", () => {
    assert.ok(!isTrustedBankEmail(mail("HDFC <alerts@hdfcbank.net>", "mx.google.com; dmarc=fail header.from=hdfcbank.net")));
    assert.ok(!isTrustedBankEmail(mail("HDFC <alerts@hdfcbank.net>", pass("evil.example"))));
    assert.ok(!isTrustedBankEmail(mail("alerts@hdfcbank.net <x@evil.example>", pass("evil.example"))));
    assert.ok(!isTrustedBankEmail(mail("a@fakehdfcbank.net", pass("fakehdfcbank.net"))));
    assert.ok(!isTrustedBankEmail(mail("a@hdfcbank.net", "evil.example; dmarc=pass header.from=hdfcbank.net")));
    assert.ok(!isTrustedBankEmail([...mail("a@hdfcbank.net", pass("hdfcbank.net")), { name: "From", value: "b@evil.example" }]));
  });
  it("believes only the first result, which is the one Google adds", () => {
    const headers = [
      { name: "Authentication-Results", value: "mx.google.com; dmarc=fail header.from=hdfcbank.net" },
      ...mail("a@hdfcbank.net", pass("hdfcbank.net")),
    ];
    assert.ok(!isTrustedBankEmail(headers));
  });
});
