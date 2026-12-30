export type PaymentStatus =
  | "INITIATED"
  | "ACTIVE"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

export type BusinessType =
  | "retail"
  | "restaurant"
  | "pharmacy"
  | "mall_kiosk"
  | "supermarket";
export type StorageMode = "local_only" | "local_replica";
export type SaleMode = "unit" | "weight";
export type WeightUnit = "kg" | "g" | "L" | "ml";
export type Role = "owner" | "cashier";

export interface Payment {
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
  method?: "upi" | "cash" | "card_counter";
  cashTenderedPaise?: number | null;
  changePaise?: number | null;
  riskScore?: number;
  payCode?: string | null;
  discountPaise?: number;
}

export interface MerchantConfig {
  primaryVpa: string;
  displayName: string;
  brandName: string;
  webhookUrl: string | null;
  webhookSecretIsExample: boolean;
  webhookSecretUnreadable?: boolean;
  /** False while the install still has the example UPI ID. */
  upiIdReady: boolean;
  paymentTtlMs: number;
  updatedAt: string;
}

export interface CheckoutConfig {
  shopName: string;
  brandName: string;
  receivingVpa: string;
  ready: boolean;
  logoUrl?: string | null;
  hideNxChrome?: boolean;
  phoneCheckRequired?: boolean;
}

export interface AuthStatus {
  claimed: boolean;
  role: Role | null;
  canClaim: boolean;
  needsSetupCode: boolean;
}

export interface Device {
  id: string;
  role: Role;
  label: string;
  createdAt: string;
  lastSeenAt: string;
  smsLastSeenAt?: string | null;
  current: boolean;
}

export interface NetworkStatus {
  enabled: boolean;
  running: boolean;
  port: number;
  urls: string[];
}

export interface AgentKeyPublic {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  revokedAt: string | null;
  active: boolean;
}

export interface Tally {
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

export interface Shop {
  id: string;
  name: string;
  businessType: BusinessType;
  vpaOverride: string | null;
  isActive: boolean;
  minMarginPercent: number;
  underMarginMode: "warn" | "block";
  createdAt: string;
  updatedAt: string;
}

export interface ConfirmAssist {
  paymentId: string;
  creditId: string | null;
  confidence: "high" | "medium" | "none";
  message: string;
  sameAmountCount: number;
  recommendConfirm: boolean;
}

export interface MerchantAlert {
  id: string;
  kind: string;
  severity: "info" | "warning" | "critical";
  title: string;
  body: string | null;
  paymentId: string | null;
  createdAt: string;
}

export interface AutoConfirmStatus {
  settings: {
    autoConfirm: boolean;
    trustedSenders: string[];
    onePaymentAtATime: boolean;
    hideNxChrome: boolean;
    phoneCheck: boolean;
  };
  gmail: {
    appReady: boolean;
    clientIdLast4: string | null;
    redirectUri: string;
    connected: boolean;
    email: string | null;
    lastCheckedAt: string | null;
    error: string | null;
  };
  phones: Array<{ id: string; name: string; lastSeenAt: string | null }>;
  whatsapp: {
    connected: boolean;
    tokenLast4: string | null;
    templateName: string;
    templateLang: string;
  };
  webhookSecret: { set: boolean; last4: string | null; source: string };
}

export interface PendingAssistRow {
  payment: Payment;
  assist: ConfirmAssist;
}

export interface NextBestOffer {
  id: string;
  customerId: string;
  kind: "discount_paise" | "points_bonus";
  discountPaise: number;
  pointsBonus: number;
  title: string;
  reason: string;
}

export interface Location {
  id: string;
  shopId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface PricingBreakdown {
  bulkQty: number;
  bulkCostPaise: number;
  unitPricePaise: number;
  costPerUnitPaise: number;
  costPerUnitPaiseExact: number;
  profitPerUnitPaise: number;
  profitPerUnitPaiseExact: number;
}

export interface ProjectedProfit {
  sellQty: number;
  profitPaise: number;
  profitPaiseExact: number;
  revenuePaise: number;
  costPaise: number;
}

export interface InventoryItem {
  id: string;
  shopId: string;
  locationId: string | null;
  locationName: string | null;
  name: string;
  sku: string | null;
  qty: number;
  qtyDisplay: number | null;
  unitPricePaise: number | null;
  bulkQty: number | null;
  bulkCostPaise: number | null;
  packSize: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  saleMode: SaleMode;
  weightUnit: WeightUnit | null;
  pricing: PricingBreakdown | null;
  projectedProfit: ProjectedProfit | null;
  hasItemImage: boolean;
  hasBatchImage: boolean;
  hasPurchaseBill: boolean;
  itemImageMime: string | null;
  batchImageMime: string | null;
  purchaseBillMime: string | null;
  purchaseBillAmountPaise: number | null;
  billCheck: "match" | "mismatch" | "need_amount" | null;
  createdAt: string;
  updatedAt: string;
}

export type InventoryFileKind = "item-image" | "batch-image" | "purchase-bill";

export function inventoryFileUrl(itemId: string, kind: InventoryFileKind, stamp?: string) {
  const qs = stamp ? `?t=${encodeURIComponent(stamp)}` : "";
  return `/api/merchant/inventory/${itemId}/files/${kind}${qs}`;
}

export interface InventoryPage {
  items: InventoryItem[];
  shopId: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PriceCompareSettings {
  enabled: boolean;
  keySet: boolean;
  keyLast4: string | null;
  ready: boolean;
}

export interface PublicPrice {
  source: string;
  title: string;
  pricePaise: number;
  url: string | null;
}

export interface PriceCompare {
  state: "off" | "live" | "error";
  message: string;
  itemId: string;
  itemName: string;
  shopPricePaise: number | null;
  unitLabel: string;
  query: string;
  locationUsed: boolean;
  prices: PublicPrice[];
  typicalPaise: number | null;
  verdict: "higher" | "lower" | "same" | null;
  settings: PriceCompareSettings;
}

export interface StorageSettings {
  mode: StorageMode;
  secondaryPath: string | null;
  primaryPath: string;
  primarySizeBytes: number | null;
  secondarySizeBytes: number | null;
  dailyCopies: string[];
  lastBackupAt: string | null;
  lastBackupError: string | null;
  backupIntervalMs: number;
  updatedAt: string;
}

export interface LoyaltyRules {
  pointsPerRupee: number;
  paisePerPointRedeem: number;
  silverThresholdPaise: number;
  goldThresholdPaise: number;
  stampVisitsRequired: number;
  stampRewardPaise: number;
  updatedAt: string;
}

export interface LoyaltyCustomer {
  id: string;
  phone: string;
  name: string | null;
  points: number;
  lifetimeSpendPaise: number;
  visitCount: number;
  lastPurchaseAt: string | null;
  tier: string;
  stamp: { visits: number; required: number; rewardReady: boolean };
  daysSinceLastPurchase: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyNudge {
  id: string;
  kind: string;
  title: string;
  reason: string;
  customerId: string;
  phone: string;
  message: string;
}

export interface GstSettings {
  ratePercent: number;
  splitMode: "cgst_sgst" | "igst";
  priceMode: "inclusive" | "exclusive";
  hsnCode: string | null;
  fyStartMonth: number;
  updatedAt: string;
}

export interface ReportTotals {
  from: string;
  to: string;
  period: string;
  label: string;
  shopId: string | null;
  successCount: number;
  failedCount: number;
  expiredCount: number;
  cancelledCount: number;
  paymentCount: number;
  totalSalesPaise: number;
  avgTicketPaise: number;
  gstCollectedPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxablePaise: number;
  refundsPaise: number;
  cashSalesPaise: number;
  upiSalesPaise: number;
  cardSalesPaise: number;
  cashCount: number;
  upiCount: number;
  cardCount: number;
}

export interface ChartPoint {
  key: string;
  label: string;
  value: number;
  secondary?: number;
}

export interface DisplaySession {
  code: string;
  shopId: string | null;
  label: string | null;
  createdAt: string;
  updatedAt: string;
  urlPath: string;
}

export interface DisplayState {
  code: string;
  merchantName: string;
  brandName: string;
  shopName: string | null;
  status: "idle" | "waiting" | "paid" | "expired" | "failed";
  amountPaise: number | null;
  payment: { upiUri: string } | null;
  updatedAt: string;
}

export interface Insights {
  from: string;
  to: string;
  shopId: string | null;
  patterns: Array<{ id: string; title: string; detail: string; metric?: string }>;
  recommendations: Array<{
    id: string;
    kind: "focus" | "deprioritize";
    title: string;
    reason: string;
  }>;
}

export type ApiError = Error & { status: number; code: string; body: Record<string, unknown> };

/** Sent when the login has ended, so the merchant pages can show the login screen again. */
export const LOGIN_REQUIRED = "nx-login-required";

const FIELD_NAMES: Record<string, string> = {
  primaryVpa: "UPI ID",
  vpaOverride: "UPI ID",
  displayName: "shop name",
  brandName: "brand name",
  webhookUrl: "webhook address",
  amountPaise: "amount",
  unitPricePaise: "selling price",
  bulkQty: "quantity bought",
  bulkCostPaise: "cost",
  qty: "stock",
  qtyDisplay: "stock",
  expiryDate: "expiry date",
  minMarginPercent: "minimum margin",
  ratePercent: "GST rate",
};

function errorMessage(data: Record<string, unknown>, status: number): string {
  if (typeof data.message === "string") return data.message;
  const fields = Object.keys(
    (data.details as { fieldErrors?: Record<string, unknown> } | undefined)?.fieldErrors ?? {}
  );
  if (fields.length) return `Check the ${fields.map((f) => FIELD_NAMES[f] ?? f).join(", ")}.`;
  return status >= 500 ? "NXPayment is not answering. Is it running?" : `Something went wrong (${status}).`;
}

/** Calls go to the same address as the page; Next.js passes `/api` on to the API. */
let clockOffset = 0;
/** The shop computer's time. A phone with a wrong clock would otherwise show a wrong countdown. */
export const serverNow = () => Date.now() + clockOffset;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    cache: "no-store",
    signal: init?.signal ?? AbortSignal.timeout(20_000),
  }).catch(() => {
    throw new Error("Could not reach NXPayment. Check that it is running.");
  });
  const serverTime = Date.parse(res.headers.get("date") ?? "");
  if (serverTime) clockOffset = serverTime - Date.now();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === "login_required") window.dispatchEvent(new Event(LOGIN_REQUIRED));
    throw Object.assign(new Error(errorMessage(data, res.status)), {
      status: res.status,
      code: data.error,
      body: data,
    }) as ApiError;
  }
  return data as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const put = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "PUT", body: JSON.stringify(body) });

export const api = {
  authStatus: () => request<AuthStatus>("/api/auth/status"),
  claim: (body: { password: string; setupCode?: string }) => post<{ role: Role }>("/api/auth/claim", body),
  login: (secret: string) => post<{ role: Role }>("/api/auth/login", { secret }),
  logout: () => post<{ ok: boolean }>("/api/auth/logout"),
  createPairCode: (role: Role) => post<{ code: string; expiresAt: string }>("/api/auth/pair", { role }),
  claimPairCode: (code: string) => post<{ role: Role }>("/api/auth/pair/claim", { code }),
  listDevices: () => request<{ devices: Device[]; hasCashierPin: boolean }>("/api/auth/devices"),
  removeDevice: (id: string) => request<{ ok: boolean }>(`/api/auth/devices/${id}`, { method: "DELETE" }),
  changePassword: (current: string, next: string) =>
    put<{ ok: boolean }>("/api/auth/owner-password", { current, next }),
  setCashierPin: (pin: string | null) => put<{ hasCashierPin: boolean }>("/api/auth/cashier-pin", { pin }),
  getNetwork: () => request<{ network: NetworkStatus }>("/api/network"),
  setNetwork: (enabled: boolean) => put<{ network: NetworkStatus }>("/api/network", { enabled }),

  checkoutConfig: () => request<CheckoutConfig>("/api/checkout/config"),
  getConfig: () => request<{ config: MerchantConfig }>("/api/merchant/config"),
  updateConfig: (body: Partial<MerchantConfig>) =>
    request<{ config: MerchantConfig }>("/api/merchant/config", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  setAgentsEnabled: (agentsEnabled: boolean) =>
    put<{ providers: { agentsEnabled: boolean } }>("/api/merchant/providers", { agentsEnabled }),
  getAgents: () =>
    request<{
      agentsEnabled: boolean;
      hasActiveKey: boolean;
      keys: AgentKeyPublic[];
    }>("/api/merchant/agents"),
  createAgentKey: (name?: string) =>
    request<{
      key: AgentKeyPublic;
      apiKey: string;
      warning: string;
    }>("/api/merchant/agents/keys", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  revokeAgentKey: (id: string) =>
    request<{ key: AgentKeyPublic }>(`/api/merchant/agents/keys/${id}/revoke`, {
      method: "POST",
    }),
  revokeAllAgentKeys: () =>
    request<{
      revoked: number;
      agentsEnabled: boolean;
      hasActiveKey: boolean;
      keys: AgentKeyPublic[];
    }>("/api/merchant/agents/revoke-all", { method: "POST" }),
  createPayment: (body: {
    amountPaise: number;
    merchantOrderId?: string;
    note?: string;
    idempotencyKey?: string;
    confirmDuplicate?: boolean;
    shopId?: string;
    phonePass?: string;
    method?: "upi" | "cash";
  }) =>
    request<{ payment: Payment }>("/api/payments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getPayment: (id: string) => request<{ payment: Payment }>(`/api/payments/${id}`),
  listPayments: (status?: string) =>
    request<{ payments: Payment[] }>(
      `/api/payments${status ? `?status=${status}` : ""}`
    ),
  pending: () => request<{ payments: Payment[] }>("/api/payments/pending"),
  pendingAssist: () =>
    request<{
      payments: PendingAssistRow[];
    }>("/api/payments/pending/assist"),
  recordObservedCredit: (body: {
    amountPaise: number;
    observedAt?: string;
    utr?: string | null;
    source?: string | null;
    note?: string | null;
  }) =>
    request<{
      credit: { id: string; amountPaise: number; observedAt: string; utr: string | null };
      assist: { payments: PendingAssistRow[] };
    }>("/api/payments/observed-credits", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirm: (id: string, body?: { creditId?: string; late?: boolean }) =>
    request<{ payment: Payment }>(`/api/payments/${id}/confirm`, {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
  reject: (id: string, reason?: string) =>
    request<{ payment: Payment }>(`/api/payments/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  cancel: (id: string) => post<{ payment: Payment }>(`/api/payments/${id}/cancel`),
  tally: (shopId?: string | null) =>
    request<{ tally: Tally }>(
      `/api/reports/tally${shopId ? `?shopId=${encodeURIComponent(shopId)}` : ""}`
    ),
  getWebhookSecret: () => request<{ secret: string }>("/api/merchant/webhook-secret"),
  rotateWebhookSecret: () => post<{ secret: string }>("/api/merchant/webhook-secret/rotate"),
  payInPerson: (id: string, method: "cash" | "card_counter" | "upi", tenderedPaise?: number) =>
    post<{ payment: Payment }>(`/api/payments/${id}/pay-in-person`, {
      method,
      ...(tenderedPaise == null ? {} : { tenderedPaise }),
    }),
  getAutoConfirm: () => request<AutoConfirmStatus>("/api/merchant/matching"),
  updateAutoConfirm: (body: Partial<AutoConfirmStatus["settings"]>) =>
    put<AutoConfirmStatus>("/api/merchant/matching", body),
  connectGmail: () => post<{ url: string }>("/api/merchant/gmail/connect"),
  checkGmail: () => post<AutoConfirmStatus>("/api/merchant/gmail/check"),
  disconnectGmail: () => post<AutoConfirmStatus>("/api/merchant/gmail/disconnect"),
  removeGoogleApp: () => request<AutoConfirmStatus>("/api/merchant/gmail/app", { method: "DELETE" }),
  saveGoogleApp: (body: { clientId?: string; clientSecret?: string; json?: string }) =>
    put<AutoConfirmStatus>("/api/merchant/gmail/app", body),
  connectWhatsApp: (body: {
    token?: string;
    phoneId?: string;
    templateName?: string;
    templateLang?: string;
  }) => put<AutoConfirmStatus>("/api/merchant/whatsapp", body),
  disconnectWhatsApp: () => request<AutoConfirmStatus>("/api/merchant/whatsapp", { method: "DELETE" }),
  invitePayment: (id: string, phone: string) =>
    post<{ sent: boolean; shareUrl: string }>(`/api/merchant/payments/${id}/whatsapp`, { phone }),
  listAlerts: () => request<{ alerts: MerchantAlert[]; toReview: number }>("/api/merchant/alerts"),
  dismissAlerts: (id?: string) => post<{ alerts: MerchantAlert[]; toReview: number }>("/api/merchant/alerts/dismiss", { id }),
  sendPhoneCode: (phone: string) => post<{ challengeId: string }>("/api/public/phone-check/send", { phone }),
  verifyPhoneCode: (challengeId: string, code: string) =>
    post<{ phonePass: string }>("/api/public/phone-check/verify", { challengeId, code }),

  getStorage: () => request<{ storage: StorageSettings }>("/api/merchant/storage"),
  updateStorage: (body: {
    mode?: StorageMode;
    secondaryPath?: string | null;
  }) =>
    request<{ storage: StorageSettings }>("/api/merchant/storage", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  runBackup: () =>
    request<{
      backup: { ok: boolean; copiedTo: string | null; error: string | null };
      storage: StorageSettings;
    }>("/api/merchant/storage/backup", { method: "POST" }),

  listShops: () =>
    request<{ shops: Shop[]; activeShopId: string | null }>("/api/merchant/shops"),
  createShop: (body: {
    name: string;
    businessType?: BusinessType;
    vpaOverride?: string | null;
    minMarginPercent?: number;
    underMarginMode?: "warn" | "block";
  }) =>
    request<{ shop: Shop }>("/api/merchant/shops", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateShop: (
    id: string,
    body: {
      name?: string;
      businessType?: BusinessType;
      vpaOverride?: string | null;
      minMarginPercent?: number;
      underMarginMode?: "warn" | "block";
    }
  ) =>
    request<{ shop: Shop }>(`/api/merchant/shops/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  activateShop: (id: string) =>
    request<{ shop: Shop }>(`/api/merchant/shops/${id}/activate`, { method: "POST" }),
  deleteShop: (id: string) =>
    request<{ ok: boolean; shops: Shop[]; activeShopId: string | null }>(
      `/api/merchant/shops/${id}`,
      { method: "DELETE" }
    ),

  listLocations: (shopId?: string) =>
    request<{ locations: Location[]; shopId: string }>(
      `/api/merchant/locations${shopId ? `?shopId=${encodeURIComponent(shopId)}` : ""}`
    ),
  createLocation: (body: { name: string; shopId?: string }) =>
    request<{ location: Location }>("/api/merchant/locations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteLocation: (id: string) =>
    request<{ ok: boolean }>(`/api/merchant/locations/${id}`, { method: "DELETE" }),

  listInventory: (opts?: {
    shopId?: string;
    page?: number;
    pageSize?: number;
    q?: string;
  }) => {
    const params = new URLSearchParams();
    if (opts?.shopId) params.set("shopId", opts.shopId);
    if (opts?.page) params.set("page", String(opts.page));
    if (opts?.pageSize) params.set("pageSize", String(opts.pageSize));
    if (opts?.q) params.set("q", opts.q);
    const qs = params.toString();
    return request<InventoryPage>(`/api/merchant/inventory${qs ? `?${qs}` : ""}`);
  },
  createInventory: (body: Record<string, unknown>) =>
    request<{ item: InventoryItem }>("/api/merchant/inventory", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateInventory: (id: string, body: Record<string, unknown>) =>
    request<{ item: InventoryItem }>(`/api/merchant/inventory/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteInventory: (id: string) =>
    request<{ ok: boolean }>(`/api/merchant/inventory/${id}`, { method: "DELETE" }),
  putInventoryFile: async (id: string, kind: InventoryFileKind, file: File) => {
    const res = await fetch(`/api/merchant/inventory/${id}/files/${kind}`, {
      method: "PUT",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).catch(() => {
      throw new Error("Could not reach NXPayment. Check that it is running.");
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.error === "login_required") window.dispatchEvent(new Event(LOGIN_REQUIRED));
      throw new Error(errorMessage(data, res.status));
    }
    return data as { item: InventoryItem };
  },
  deleteInventoryFile: (id: string, kind: InventoryFileKind) =>
    request<{ item: InventoryItem }>(`/api/merchant/inventory/${id}/files/${kind}`, { method: "DELETE" }),
  previewPricing: (body: {
    bulkQty: number;
    bulkCostPaise: number;
    unitPricePaise: number;
    sellQty?: number;
    saleMode?: SaleMode;
  }) =>
    request<{ pricing: PricingBreakdown; projectedProfit: ProjectedProfit }>(
      "/api/merchant/inventory/preview-pricing",
      { method: "POST", body: JSON.stringify(body) }
    ),
  quickSale: (
    id: string,
    body: {
      qty?: number;
      weightDisplay?: number;
      confirmDuplicate?: boolean;
      note?: string;
      customerId?: string;
      pointsToRedeem?: number;
      acceptMarginWarning?: boolean;
      idempotencyKey?: string;
    }
  ) =>
    request<{ payment: Payment; discountPaise: number; pointsRedeemed: number }>(`/api/merchant/inventory/${id}/quick-sale`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  quoteSale: (lines: Array<{ itemId: string; qty: number }>) =>
    request<{
      quote: {
        totalPaise: number;
        subtotalPaise: number;
        gstAddedPaise: number;
        lines: Array<{ itemId: string; name: string; qty: number; linePaise: number }>;
      };
    }>("/api/merchant/sales/quote", {
      method: "POST",
      body: JSON.stringify({ lines }),
    }),
  createSale: (body: {
    lines: Array<{ itemId: string; qty: number }>;
    confirmDuplicate?: boolean;
    note?: string;
    acceptMarginWarning?: boolean;
    idempotencyKey?: string;
    method?: "upi" | "cash";
  }) =>
    request<{ payment: Payment; billPaise: number; discountPaise: number; pointsRedeemed: number }>(
      "/api/merchant/sales",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  getLoyaltyRules: () => request<{ rules: LoyaltyRules }>("/api/merchant/loyalty/rules"),
  updateLoyaltyRules: (body: Partial<LoyaltyRules>) =>
    request<{ rules: LoyaltyRules }>("/api/merchant/loyalty/rules", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  listLoyaltyCustomers: (q?: string) =>
    request<{ customers: LoyaltyCustomer[] }>(
      `/api/merchant/loyalty/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),
  enrollLoyaltyCustomer: (body: { phone: string; name?: string | null }) =>
    request<{ customer: LoyaltyCustomer }>("/api/merchant/loyalty/customers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  lookupLoyaltyByPhone: (phone: string) =>
    request<{
      customer: LoyaltyCustomer;
      rules: LoyaltyRules;
      nextBestOffer: NextBestOffer | null;
    }>(`/api/merchant/loyalty/customers/by-phone/${encodeURIComponent(phone)}`),
  getLoyaltyCustomer: (id: string) =>
    request<{ customer: LoyaltyCustomer; nextBestOffer: NextBestOffer | null }>(
      `/api/merchant/loyalty/customers/${id}`
    ),
  acceptLoyaltyOffer: (customerId: string, offerId: string) =>
    post<{ result: { customer: LoyaltyCustomer; offer: NextBestOffer; pointsAdded: number } }>(
      `/api/merchant/loyalty/customers/${customerId}/accept-offer`,
      { offerId }
    ),
  loyaltyNudges: () => request<{ nudges: LoyaltyNudge[] }>("/api/merchant/loyalty/nudges"),

  getGst: () => request<{ gst: GstSettings }>("/api/merchant/gst-settings"),
  updateGst: (body: Partial<GstSettings>) =>
    request<{ gst: GstSettings }>("/api/merchant/gst-settings", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  reports: (q: {
    period?: string;
    date?: string;
    year?: number;
    month?: number;
    shopId?: string | null;
  }) => {
    const params = new URLSearchParams();
    if (q.period) params.set("period", q.period);
    if (q.date) params.set("date", q.date);
    if (q.year) params.set("year", String(q.year));
    if (q.month) params.set("month", String(q.month));
    if (q.shopId) params.set("shopId", q.shopId);
    return request<{
      totals: ReportTotals;
      charts: {
        byDayOfWeek: ChartPoint[];
        byHour: ChartPoint[];
        successTrend: ChartPoint[];
      };
      gst: GstSettings;
    }>(`/api/merchant/reports?${params}`);
  },
  reportsCsvUrl: (q: { period?: string; date?: string; shopId?: string | null }) => {
    const params = new URLSearchParams();
    if (q.period) params.set("period", q.period);
    if (q.date) params.set("date", q.date);
    if (q.shopId) params.set("shopId", q.shopId);
    return `/api/merchant/reports/csv?${params}`;
  },

  insights: (shopId?: string | null) =>
    request<{ insights: Insights }>(
      `/api/merchant/insights${shopId ? `?shopId=${encodeURIComponent(shopId)}` : ""}`
    ),

  getPriceCompareSettings: () =>
    request<{ settings: PriceCompareSettings }>("/api/merchant/price-compare/settings"),
  updatePriceCompareSettings: (body: {
    enabled?: boolean;
    apiKey?: string | null;
  }) =>
    request<{ settings: PriceCompareSettings }>("/api/merchant/price-compare/settings", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  compareItemPrice: (id: string, location?: { latitude: number; longitude: number } | null) =>
    request<{ compare: PriceCompare }>(`/api/merchant/inventory/${id}/price-compare`, {
      method: "POST",
      body: JSON.stringify(location ?? {}),
      signal: AbortSignal.timeout(30_000),
    }),

  listDisplaySessions: () =>
    request<{ sessions: DisplaySession[] }>("/api/merchant/display-sessions"),
  createDisplaySession: (body?: { shopId?: string | null; label?: string | null }) =>
    request<{ session: DisplaySession }>("/api/merchant/display-sessions", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
  deleteDisplaySession: (code: string) =>
    request<{ ok: boolean }>(`/api/merchant/display-sessions/${encodeURIComponent(code)}`, { method: "DELETE" }),
  getDisplay: (code: string) =>
    request<{ display: DisplayState }>(`/api/display/${encodeURIComponent(code)}`),

  getReceiptSettings: () =>
    request<{ receipt: ReceiptSettings }>("/api/merchant/receipt-settings"),
  updateReceiptSettings: (body: Partial<ReceiptSettings>) =>
    request<{ receipt: ReceiptSettings }>("/api/merchant/receipt-settings", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  getReceipt: (paymentId: string) =>
    request<{ receipt: Receipt }>(`/api/merchant/payments/${paymentId}/receipt`),
  escposDownloadUrl: (paymentId: string) =>
    `/api/merchant/payments/${paymentId}/receipt.escpos`,
};

export interface ReceiptSettings {
  paperWidthMm: 58 | 80;
  headerText: string | null;
  footerText: string | null;
  thankYouText: string | null;
  updatedAt: string;
}

export interface Receipt {
  paymentId: string;
  shopName: string;
  brandName: string;
  printedAt: string;
  paymentAt: string;
  status: string;
  amountPaise: number;
  note: string | null;
  merchantOrderId: string | null;
  receivingVpa: string;
  utr: string | null;
  paidBy: string | null;
  cashTenderedPaise: number | null;
  changePaise: number | null;
  discountPaise: number;
  upiRef: string | null;
  gst: {
    ratePercent: number | null;
    taxablePaise: number | null;
    cgstPaise: number | null;
    sgstPaise: number | null;
    igstPaise: number | null;
  } | null;
  lines: Array<{ label: string; amountPaise: number | null; meta?: string }>;
  headerText: string | null;
  footerText: string | null;
  thankYouText: string | null;
  paperWidthMm: 58 | 80;
  textLines: string[];
}
