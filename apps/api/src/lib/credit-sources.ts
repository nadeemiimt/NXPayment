/**
 * Decides which alerts may confirm a payment without a person.
 *
 * `trusted` can auto-confirm. `hint` is shown on the Confirm screen only, because somebody
 * else can control the text (for example a chat message inside a consumer UPI app).
 */
export type SourceTrust = "trusted" | "hint" | "ignore";

/** `bank.in` is reserved by the RBI for licensed banks, so all of it is safe to trust. */
export const BANK_EMAIL_DOMAINS = [
  "bank.in",
  "hdfcbank.net",
  "hdfcbank.com",
  "icicibank.com",
  "sbi.co.in",
  "axisbank.com",
  "kotak.com",
  "yesbank.in",
  "indusind.com",
  "idfcfirstbank.com",
  "federalbank.co.in",
  "pnb.co.in",
  "bankofbaroda.com",
  "bankofbaroda.co.in",
  "canarabank.com",
  "unionbankofindia.com",
  "rblbank.com",
  "aubank.in",
];

const BANK_SMS_CODES = [
  "HDFCBK", "HDFCBN", "ICICIB", "ICICIT", "SBIINB", "SBIUPI", "SBIPSG", "CBSSBI", "ATMSBI", "SBICRD",
  "AXISBK", "KOTAKB", "YESBNK", "INDUSB", "IDFCFB", "FEDBNK", "PNBSMS", "BOBTXN", "BOBSMS", "CANBNK",
  "UNIONB", "UBOI", "RBLBNK", "AUBANK", "INDBNK", "BOIIND", "CENTBK", "IOBCHN", "UCOBNK", "IDBIBK",
  "MAHABK", "PSBANK", "DBSBNK", "SCBANK", "CITIBK", "HSBCIN", "PAYTMB", "AIRBNK", "IPBMSG", "JIOPBS",
];

/** Merchant apps: they only announce money received, and have no chat. */
const MERCHANT_APPS = [
  "com.phonepe.app.business",
  "com.google.android.apps.nbu.paisa.merchant",
  "com.paytm.business",
  "com.bharatpe.app",
];

const CONSUMER_UPI_APPS = [
  "com.phonepe.app",
  "com.google.android.apps.nbu.paisa.user",
  "net.one97.paytm",
  "in.org.npci.upiapp",
  "in.amazon.mShop.android.shopping",
];

const SMS_APPS = [
  "com.google.android.apps.messaging",
  "com.samsung.android.messaging",
  "com.android.mms",
  "com.android.messaging",
  "com.truecaller",
  "com.microsoft.android.smsorganizer",
];

export function phoneSourceTrust(app: string, sender: string, extraTrusted: string[] = []): SourceTrust {
  if (MERCHANT_APPS.includes(app)) return "trusted";
  if (CONSUMER_UPI_APPS.includes(app)) return "hint";
  if (!SMS_APPS.includes(app)) return "ignore";

  // Registered Indian sender IDs look like "VM-HDFCBK" or "AD-HDFCBK-S". A person's number never does.
  const code = /^[A-Z]{2}-([A-Z0-9]{3,9})(?:-[STPG])?$/.exec(sender.trim().toUpperCase())?.[1];
  if (!code) return "ignore";
  const known = [...BANK_SMS_CODES, ...extraTrusted.map((s) => s.toUpperCase())];
  return known.includes(code) ? "trusted" : "hint";
}

function domainMatches(domain: string, allowed: string[]): boolean {
  return allowed.some((a) => domain === a || domain.endsWith(`.${a}`));
}

export function trustedEmailDomains(extraTrusted: string[] = []): string[] {
  return [...BANK_EMAIL_DOMAINS, ...extraTrusted.filter((s) => s.includes(".")).map((s) => s.toLowerCase())];
}

/**
 * The visible From address can be forged, so Google's own check must also have passed for
 * that same domain. Only the first Authentication-Results header is Google's.
 */
export function isTrustedBankEmail(
  headers: Array<{ name: string; value: string }>,
  extraTrusted: string[] = []
): boolean {
  const all = (name: string) =>
    headers.filter((h) => h.name.toLowerCase() === name).map((h) => h.value);

  const from = all("from");
  if (from.length !== 1) return false;
  const address = /<([^<>]+)>\s*$/.exec(from[0]!)?.[1] ?? from[0]!.trim();
  const domain = /^[^@\s,]+@([a-z0-9.-]+)$/i.exec(address)?.[1]?.toLowerCase();
  if (!domain || !domainMatches(domain, trustedEmailDomains(extraTrusted))) return false;

  const auth = all("authentication-results")[0] ?? "";
  if (!/^\s*mx\.google\.com\s*;/i.test(auth)) return false;
  return auth.split(";").some((part) => {
    if (!/^\s*dmarc=pass\b/i.test(part)) return false;
    const checked = /\bheader\.from=([a-z0-9.-]+)/i.exec(part)?.[1]?.toLowerCase();
    return !!checked && (checked === domain || domain.endsWith(`.${checked}`));
  });
}
