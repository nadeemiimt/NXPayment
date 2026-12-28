const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3847";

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
export type StorageMode = "local_only" | "local_replica" | "hybrid" | "online_primary";
export type SaleMode = "unit" | "weight";
export type WeightUnit = "kg" | "g" | "L" | "ml";
export type StaffRole = "owner" | "cashier";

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
  /** 0 to 100, scored when the payment is created. */
  riskScore?: number;
}

export interface MerchantConfig {
  primaryVpa: string;
  secondaryVpa: string | null;
  displayName: string;
  brandName: string;
  accentColor: string;
  logoUrl: string | null;
  webhookUrl: string | null;
  paymentTtlMs: number;
  updatedAt: string;
}

export interface ProviderSettings {
  upiEnabled: boolean;
  cardsEnabled: boolean;
  otherEnabled: boolean;
  primaryProvider: string;
  backupProvider: string | null;
  agentsEnabled: boolean;
  updatedAt: string;
  summary: {
    primaryLabel: string;
    backupLabel: string | null;
    cardsComingSoon: boolean;
  };
  providers: Array<{
    id: string;
    label: string;
    category: string;
    configured: boolean;
  }>;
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

export interface PendingAssistRow {
  payment: Payment;
  assist: ConfirmAssist;
}

/** What a buyer's browser may know about the shop. */
export interface Storefront {
  displayName: string;
  brandName: string;
  logoUrl: string | null;
  primaryVpa: string;
  hideNxChrome: boolean;
  phoneCheckRequired: boolean;
}

export interface AutoConfirmSettings {
  autoConfirm: boolean;
  trustedSenders: string[];
  onePaymentAtATime: boolean;
  hideNxChrome: boolean;
  phoneCheck: boolean;
}

export interface AutoConfirmStatus {
  settings: AutoConfirmSettings;
  gmail: {
    appReady: boolean;
    clientIdLast4: string | null;
    redirectUri: string;
    connected: boolean;
    email: string | null;
    lastCheckedAt: string | null;
    error: string | null;
  };
  phones: Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }>;
  whatsapp: {
    connected: boolean;
    tokenLast4: string | null;
    templateName: string;
    templateLang: string;
  };
  webhookSecret: { set: boolean; last4: string | null };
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

export interface MarginCheck {
  action: "allow" | "warn" | "block";
  sellPaise: number;
  costPaise: number;
  profitPaise: number;
  marginPercent: number | null;
  belowCost: boolean;
  underMinMargin: boolean;
  message: string | null;
}

export interface NextBestOffer {
  id: string;
  customerId: string;
  kind: "discount_paise" | "points_bonus";
  discountPaise: number;
  pointsBonus: number;
  title: string;
  reason: string;
  source: "heuristic";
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
  createdAt: string;
  updatedAt: string;
}

export interface InventoryPage {
  items: InventoryItem[];
  shopId: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface StorageSettings {
  mode: StorageMode;
  secondaryPath: string | null;
  onlinePrimaryEnabled: boolean;
  onlineConnectionConfigured: boolean;
  onlinePrimaryStatus: string;
  primaryPath: string;
  primaryExists: boolean;
  primarySizeBytes: number | null;
  secondaryExists?: boolean;
  secondarySizeBytes?: number | null;
  lastBackupAt: string | null;
  lastBackupError: string | null;
  backupIntervalMs?: number;
  updatedAt: string;
  sliceNote: string | null;
  conflictPolicy?: string;
}

export interface StaffSettings {
  role: StaffRole;
  updatedAt: string;
  canEditStorageSecrets: boolean;
  canManageShops: boolean;
  canSellAndConfirm: boolean;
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
  encourageAction: { type: string; message: string };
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
  payment: Payment | null;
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
    source: "heuristic" | "llm";
  }>;
  llmEnabled: boolean;
  llmUsed: boolean;
  note: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/csv")) {
    const text = await res.text();
    if (!res.ok) throw new Error(text || `HTTP ${res.status}`);
    return text as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message ?? data.error ?? `HTTP ${res.status}`) as Error & {
      status: number;
      body: unknown;
    };
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data as T;
}

export const api = {
  getConfig: () => request<{ config: MerchantConfig }>("/api/merchant/config"),
  updateConfig: (body: Partial<MerchantConfig>) =>
    request<{ config: MerchantConfig }>("/api/merchant/config", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  getProviders: () => request<{ providers: ProviderSettings }>("/api/merchant/providers"),
  updateProviders: (body: {
    upiEnabled?: boolean;
    cardsEnabled?: boolean;
    otherEnabled?: boolean;
    primaryProvider?: string;
    backupProvider?: string | null;
    agentsEnabled?: boolean;
  }) =>
    request<{ providers: ProviderSettings }>("/api/merchant/providers", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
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
    request<{ payments: PendingAssistRow[] }>("/api/payments/pending/assist"),
  recordObservedCredit: (body: {
    amountPaise: number;
    observedAt?: string;
    utr?: string | null;
    note?: string | null;
  }) =>
    request<{
      credit: { id: string; amountPaise: number; observedAt: string; utr: string | null };
      assist: { payments: PendingAssistRow[] };
    }>("/api/payments/observed-credits", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  confirm: (id: string, body?: { creditId?: string }) =>
    request<{ payment: Payment }>(`/api/payments/${id}/confirm`, {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
  reject: (id: string, reason?: string) =>
    request<{ payment: Payment }>(`/api/payments/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  tally: (shopId?: string | null) =>
    request<{ tally: Tally }>(
      `/api/reports/tally${shopId ? `?shopId=${encodeURIComponent(shopId)}` : ""}`
    ),
  webhooks: () =>
    request<{
      deliveries: Array<{
        id: string;
        paymentId: string;
        event: string;
        status: string;
        createdAt: string;
      }>;
    }>("/api/merchant/webhooks"),

  getStorefront: () => request<{ storefront: Storefront }>("/api/public/storefront"),
  sendPhoneCode: (phone: string) =>
    request<{ challengeId: string }>("/api/public/phone-check/send", {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),
  verifyPhoneCode: (challengeId: string, code: string) =>
    request<{ phonePass: string }>("/api/public/phone-check/verify", {
      method: "POST",
      body: JSON.stringify({ challengeId, code }),
    }),

  getAutoConfirm: () => request<AutoConfirmStatus>("/api/merchant/auto-confirm"),
  updateAutoConfirm: (body: Partial<AutoConfirmSettings>) =>
    request<AutoConfirmStatus>("/api/merchant/auto-confirm", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  saveWebhookSecret: (secret: string) =>
    request<AutoConfirmStatus>("/api/merchant/webhook-secret", {
      method: "PUT",
      body: JSON.stringify({ secret }),
    }),
  saveGoogleApp: (body: { clientId?: string; clientSecret?: string; json?: string }) =>
    request<AutoConfirmStatus>("/api/merchant/gmail/app", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  removeGoogleApp: () =>
    request<AutoConfirmStatus>("/api/merchant/gmail/app", { method: "DELETE" }),
  connectGmail: () => request<{ url: string }>("/api/merchant/gmail/connect", { method: "POST" }),
  disconnectGmail: () =>
    request<AutoConfirmStatus>("/api/merchant/gmail/disconnect", { method: "POST" }),
  checkGmail: () => request<AutoConfirmStatus>("/api/merchant/gmail/check", { method: "POST" }),
  pairPhone: (name: string) =>
    request<{ deviceKey: string }>("/api/merchant/phones", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  removePhone: (id: string) =>
    request<AutoConfirmStatus>(`/api/merchant/phones/${id}`, { method: "DELETE" }),
  connectWhatsApp: (body: {
    token?: string;
    phoneId?: string;
    templateName?: string;
    templateLang?: string;
  }) =>
    request<AutoConfirmStatus>("/api/merchant/whatsapp", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  disconnectWhatsApp: () =>
    request<AutoConfirmStatus>("/api/merchant/whatsapp", { method: "DELETE" }),
  invitePayment: (id: string, phone: string) =>
    request<{ sent: boolean; shareUrl: string }>(`/api/merchant/payments/${id}/whatsapp`, {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),
  listAlerts: () =>
    request<{ alerts: MerchantAlert[]; toReview: number }>("/api/merchant/alerts"),
  dismissAlerts: (id?: string) =>
    request<{ alerts: MerchantAlert[]; toReview: number }>("/api/merchant/alerts/dismiss", {
      method: "POST",
      body: JSON.stringify({ id }),
    }),
  listTillSales: () => request<{ sales: Payment[] }>("/api/merchant/till"),
  recordTillSale: (body: {
    amountPaise: number;
    method: "cash" | "card_counter";
    note?: string;
    idempotencyKey?: string;
  }) =>
    request<{ payment: Payment }>("/api/merchant/till", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  getStorage: () => request<{ storage: StorageSettings }>("/api/merchant/storage"),
  updateStorage: (body: {
    mode?: StorageMode;
    secondaryPath?: string | null;
    onlinePrimaryEnabled?: boolean;
    onlineConnectionString?: string | null;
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
    }
  ) =>
    request<{
      payment: Payment;
      line: { label: string; amountPaise: number; saleMode: string };
      item: InventoryItem;
      loyalty: unknown;
      margin: MarginCheck;
    }>(`/api/merchant/inventory/${id}/quick-sale`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getStaff: () => request<{ staff: StaffSettings }>("/api/merchant/staff"),
  setStaff: (role: StaffRole) =>
    request<{ staff: StaffSettings }>("/api/merchant/staff", {
      method: "PUT",
      body: JSON.stringify({ role }),
    }),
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
  getNextBestOffer: (customerId: string) =>
    request<{ offer: NextBestOffer }>(
      `/api/merchant/loyalty/customers/${customerId}/next-offer`
    ),
  acceptLoyaltyOffer: (
    customerId: string,
    body: {
      offerId: string;
      kind: "discount_paise" | "points_bonus";
      discountPaise?: number;
      pointsBonus?: number;
      paymentId?: string;
      amountPaise?: number;
    }
  ) =>
    request<{
      result: {
        customer: LoyaltyCustomer;
        offer: NextBestOffer;
        applied: {
          pointsAdded: number;
          discountPaise: number;
          payablePaise: number | null;
        };
      };
    }>(`/api/merchant/loyalty/customers/${customerId}/accept-offer`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  loyaltyNudges: () => request<{ nudges: LoyaltyNudge[] }>("/api/merchant/loyalty/nudges"),
  loyaltyEncourage: (body: {
    customerId: string;
    channel: "note" | "whatsapp_stub";
    message: string;
  }) =>
    request<{ ok: boolean; stub?: boolean; message: string; note: string }>(
      "/api/merchant/loyalty/encourage",
      { method: "POST", body: JSON.stringify(body) }
    ),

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
    return `${API_URL}/api/merchant/reports/csv?${params}`;
  },

  insights: (shopId?: string | null) =>
    request<{ insights: Insights }>(
      `/api/merchant/insights${shopId ? `?shopId=${encodeURIComponent(shopId)}` : ""}`
    ),

  listDisplaySessions: () =>
    request<{ sessions: DisplaySession[] }>("/api/merchant/display-sessions"),
  createDisplaySession: (body?: { shopId?: string | null; label?: string | null }) =>
    request<{ session: DisplaySession }>("/api/merchant/display-sessions", {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    }),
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
    `${API_URL}/api/merchant/payments/${paymentId}/receipt.escpos`,
  bridgePrint: (paymentId: string) =>
    request<{
      bridge: { ok: false; status: string; message: string };
      receipt: Receipt;
    }>(`/api/merchant/payments/${paymentId}/receipt/bridge-print`, { method: "POST" }),
};

export interface ReceiptSettings {
  paperWidthMm: 58 | 80;
  headerText: string | null;
  footerText: string | null;
  thankYouText: string | null;
  updatedAt: string;
  printBridge: { status: string; note: string };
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
  paidBy: string;
  utr: string | null;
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
  printBridge: { status: string; note: string };
}

export { API_URL };
