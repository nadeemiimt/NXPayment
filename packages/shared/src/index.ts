export type PaymentStatus =
  | "INITIATED"
  | "ACTIVE"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

export const TERMINAL_STATUSES: PaymentStatus[] = [
  "SUCCESS",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
];

export const IN_PROGRESS_STATUSES: PaymentStatus[] = [
  "INITIATED",
  "ACTIVE",
  "PROCESSING",
];

export interface MoneyPaise {
  amountPaise: number;
  currency: "INR";
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}

/** Build a UPI intent URI targeting the merchant VPA. */
export function buildUpiUri(opts: {
  pa: string;
  pn: string;
  amRupees: string;
  tn?: string;
  tr?: string;
  cu?: string;
}): string {
  const params: Array<[string, string | undefined]> = [
    ["pa", opts.pa],
    ["pn", opts.pn],
    ["am", opts.amRupees],
    ["cu", opts.cu ?? "INR"],
    ["tn", opts.tn?.slice(0, 80)],
    ["tr", opts.tr],
  ];
  // URLSearchParams writes a space as "+", which is only a space in web forms, not in a UPI link.
  const query = params
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!).replace(/%40/g, "@")}`)
    .join("&");
  return `upi://pay?${query}`;
}

export interface PaymentDto {
  id: string;
  merchantOrderId: string | null;
  amountPaise: number;
  currency: "INR";
  status: PaymentStatus;
  note: string | null;
  upiUri: string;
  receivingVpa: string;
  receivingName: string;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  confirmedAt: string | null;
  /** Payment provider / rail id (default upi_direct). */
  providerId?: string;
  /** How the customer paid. Cash and card are taken at the counter. */
  method?: "upi" | "cash" | "card_counter";
  /** Cash the customer handed over. Set when a cash sale is confirmed. */
  cashTenderedPaise?: number | null;
  /** Change given back. Set when a cash sale is confirmed. */
  changePaise?: number | null;
  /** 0 to 100, scored when the payment is created. */
  riskScore?: number;
  /** Code placed in the UPI note so a bank alert can name this payment. */
  payCode?: string | null;
  /** Loyalty points discount already taken off amountPaise. */
  discountPaise?: number;
}

export interface TallyReport {
  from: string;
  to: string;
  successCount: number;
  failedCount: number;
  expiredCount: number;
  cancelledCount: number;
  paymentCount: number;
  totalSalesPaise: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  cashCount: number;
  upiCount: number;
  cardCount: number;
}

export interface MerchantConfigDto {
  primaryVpa: string;
  secondaryVpa: string | null;
  displayName: string;
  brandName: string;
  accentColor: string;
  logoUrl: string | null;
  webhookUrl: string | null;
  paymentTtlMs: number;
}
