export interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
  thermalPrinterName?: string;
  barcodePrinterName?: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BrandRecord {
  id: string;
  name: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  brand: string;
  price: number;
  costPrice: number;
  stock: number; // Total stock across all branches
  branchStock: Record<string, number>; // Stock per branch
  minStockLevel: number;
  sku: string;
  description: string;
  imageUrl?: string;
  color?: string;
  size?: string;
  barcode?: string;
  barcode2?: string;
}

export interface CartItem extends Product {
  quantity: number;
  discount?: number;
  // Offer savings on this whole line (NOT per unit — exact to the cent). Set at
  // checkout from utils/offers.evaluateOffers; never stored in the live cart.
  offerDiscount?: number;
  offerId?: string;
  /** Saved bill line whose product was deleted later (no product_id): `id` is then the line's own id. */
  unlinked?: boolean;
}

export type OfferType = 'BUY_X_GET_Y' | 'PERCENT_OFF' | 'FIXED_OFF' | 'BUNDLE_PRICE' | 'BUY_A_GET_B';

/** An admin-defined promotion (Settings → Offers). See utils/offers.ts for the rules. */
export interface Offer {
  id: string;
  name: string;
  description: string;
  type: OfferType;
  buyQty: number;        // BUY_X_GET_Y / BUY_A_GET_B
  getQty: number;        // BUY_X_GET_Y / BUY_A_GET_B
  discountPct: number;   // % off the "get" units (100 = free); also PERCENT_OFF's percent
  amount: number;        // FIXED_OFF: amount off each unit
  bundleQty: number;     // BUNDLE_PRICE
  bundlePrice: number;   // BUNDLE_PRICE
  productIds: string[];      // qualifying ("buy") products — every ticked variant
  getProductIds: string[];   // BUY_A_GET_B only: the free / discounted products
  branchIds: string[] | null; // null or [] = all branches
  startDate: string;     // YYYY-MM-DD, inclusive
  endDate: string;       // YYYY-MM-DD, inclusive
  isPaused: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Snapshot of an offer as applied to a sale (sales.applied_offers). */
export interface AppliedOffer {
  offerId: string;
  name: string;
  discount: number;      // total saved on this bill by this offer
  units: number;         // units that took part
  freeUnits: number;     // units given free / discounted ("get" units); 0 for % / fixed / bundle
  rule: Pick<Offer, 'type' | 'buyQty' | 'getQty' | 'discountPct' | 'amount' | 'bundleQty' | 'bundlePrice' | 'productIds' | 'getProductIds' | 'priority'>;
}

export interface ExchangeLineItem extends CartItem {
  sourceType?: 'linked-sale' | 'no-sale-return' | 'new-exchange-item';
  sourceSaleId?: string;
  sourceInvoiceNumber?: string;
  sourceSaleItemIndex?: number;
  sourceLineKey?: string;
  originalQuantity?: number;
  manualReturnUnitPrice?: number;
  unitItemDiscount?: number;
  unitBillDiscountShare?: number;
  // Per-unit offer adjustment (re-pricing of what the customer keeps — see
  // utils/offers.computeExchangeOfferAdjustment). Already folded into effectiveUnitPrice.
  unitOfferDiscount?: number;
  effectiveUnitPrice?: number;
  lineEffectiveTotal?: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  loyaltyPoints: number;
  totalSpent: number;
  // Excluded from SMS campaigns. Optional because rows cached before
  // migration 019 (and JSON imports) won't carry the field.
  smsOptOut?: boolean;
}

export interface SalesRecord {
  id: string;
  invoiceNumber: string;
  date: string; // ISO string
  items: CartItem[];
  subtotal: number;
  discount: number;       // manual discounts only (item + bill)
  offerDiscount?: number; // offer savings; totalAmount = subtotal − discount − offerDiscount
  appliedOffers?: AppliedOffer[];
  tax: number;
  totalAmount: number;
  totalCost: number;
  paymentMethod: 'Cash' | 'Card' | 'COD' | 'PayHere' | 'Online Transfer' | 'MintPay' | 'Cash+Card';
  cashAmount?: number;
  cardAmount?: number;
  customerId?: string;
  customerName?: string;
  branchId: string;
  branchName: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  branchId: string;
  branchName: string;
  type: 'IN' | 'OUT' | 'ADJUSTMENT' | 'TRANSFER';
  quantity: number;
  reason: string; // e.g., "Sale", "Restock", "Damage", "Theft", "Transfer"
  date: string;
}

export interface StockTransferItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  date: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  items: StockTransferItem[];
  totalItems: number;
  totalValue: number;
  status: 'COMPLETED';
  notes: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

export interface SupplierTransaction {
  id: string;
  supplierId: string;
  supplierName: string;
  date: string;
  amount: number;
  type: 'PAYMENT' | 'REFUND';
  reference: string; // e.g., Invoice #
  notes: string;
  affectsAccounting?: boolean; // if false, it's just a note and won't reduce profits
}

export interface DamagedGood {
  id: string;
  productId: string;
  productName: string;
  supplierId: string;
  supplierName: string;
  branchId?: string;
  branchName?: string;
  quantity: number;
  unitPrice: number;
  totalLoss: number;
  reason: string;
  date: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string; // e.g. Rent, Utilities, Salary
  date: string;
  branchId: string;
  branchName: string;
  paymentMethod: 'Cash' | 'Card' | 'COD' | 'PayHere' | 'Online Transfer' | 'MintPay' | 'Cash+Card';
}

export type Role = 'ADMIN' | 'MANAGER' | 'CASHIER';

export interface User {
  id: string;
  name: string;
  role: Role;
  // Bcrypt hash, never plaintext. Verified server-side via the fn_verify_pin
  // RPC; cached locally (still hashed) so PIN login keeps working offline.
  pinHash?: string;
  branchId?: string; // If assigned to specific branch
}

export interface AppSettings {
  storeName: string;
  currencySymbol: string;
  taxRate: number;
  enableLowStockAlerts: boolean;
  thermalPrinterName?: string; // Name of the thermal printer for silent printing
  barcodePrinterName?: string; // Name of the barcode label printer (e.g. XP-T451B)
  // SMS (text.lk). The API token is NOT here and never reaches the client —
  // it is an Edge Function secret (see supabase/functions/send-sms).
  smsEnabled?: boolean;
  smsSenderId?: string;
  smsDailyLimit?: number;
}

// ========================
// SMS CAMPAIGNS
// ========================

export type SmsCampaignStatus = 'QUEUED' | 'SENDING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED';
export type SmsMessageStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface SmsCampaign {
  id: string;
  name: string;
  /** The template as typed, placeholders un-substituted. */
  message: string;
  senderId: string;
  status: SmsCampaignStatus;
  audience: 'ALL' | 'SELECTED';
  /** Sendable recipients (excludes SKIPPED). */
  totalCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
  /** Gateway credits, not store currency. */
  totalCost: number;
  createdBy?: string;
  createdByName: string;
  branchId?: string;
  branchName: string;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
}

export interface SmsMessage {
  id: string;
  campaignId: string;
  customerId?: string;
  customerName: string;
  /** Normalized msisdn actually sent, e.g. 94771234567. */
  phone: string;
  rawPhone: string;
  body: string;
  status: SmsMessageStatus;
  providerUid?: string;
  providerStatus?: string;
  cost?: number;
  smsCount?: number;
  errorMessage?: string;
  attempts: number;
  sentAt?: string;
  createdAt: string;
}

/**
 * Proof that text.lk accepted a test message from this sender ID
 * (sms_sender_checks, written only by the send-sms Edge Function).
 */
export interface SmsSenderVerification {
  senderId: string;
  verifiedAt: string;
  /** Test number with the middle hidden, e.g. 9477***567. */
  phoneMasked: string;
}

/** Result of one "Verify sender ID" attempt. */
export interface SmsSenderCheckResult {
  ok: boolean;
  senderId: string;
  message?: string;
  providerUid?: string;
  providerStatus?: string;
}

/** Live progress of the batch loop in StoreContext.runSmsCampaign. */
export interface SmsSendProgress {
  campaignId: string;
  total: number;
  sent: number;
  failed: number;
  remaining: number;
  status: SmsCampaignStatus;
}

export interface ExchangeRecord {
  id: string;
  exchangeNumber: string;
  date: string;
  originalSaleId?: string;
  originalInvoiceNumber?: string;
  returnedItems: ExchangeLineItem[];
  newItems: ExchangeLineItem[];
  returnedTotal: number;
  newTotal: number;
  difference: number; // positive = customer pays more, negative = store refunds/credit
  paymentMethod: 'Cash' | 'Card' | 'COD' | 'PayHere' | 'Online Transfer' | 'MintPay' | 'Cash+Card';
  refundMethod?: 'Cash' | 'Card' | 'COD' | 'PayHere' | 'Online Transfer' | 'MintPay' | 'Cash+Card';
  settlementType?: 'CUSTOMER_PAYS' | 'STORE_REFUND' | 'EVEN';
  exchangeBillDiscount?: number;
  customerId?: string;
  customerName?: string;
  branchId: string;
  branchName: string;
  description: string;
}

export type OfflineOperationType =
  | 'ADD_BRANCH'
  | 'UPDATE_BRANCH'
  | 'ADD_PRODUCT'
  | 'UPDATE_PRODUCT'
  | 'DELETE_PRODUCT'
  | 'ADD_CUSTOMER'
  | 'UPDATE_CUSTOMER'
  | 'DELETE_CUSTOMER'
  | 'COMPLETE_SALE'
  | 'UPDATE_SALE'
  | 'DELETE_SALE'
  | 'COMPLETE_EXCHANGE'
  | 'ADJUST_STOCK'
  | 'TRANSFER_STOCK'
  | 'DELETE_TRANSFER'
  | 'ADD_CATEGORY'
  | 'REMOVE_CATEGORY'
  | 'UPDATE_CATEGORY'
  | 'ADD_BRAND'
  | 'REMOVE_BRAND'
  | 'UPDATE_BRAND'
  | 'ADD_SUPPLIER'
  | 'UPDATE_SUPPLIER'
  | 'DELETE_SUPPLIER'
  | 'RECORD_SUPPLIER_EXPENSE'
  | 'ADD_SUPPLIER_TRANSACTION'
  | 'UPDATE_SUPPLIER_TRANSACTION'
  | 'DELETE_SUPPLIER_TRANSACTION'
  | 'ADD_EXPENSE'
  | 'DELETE_EXPENSE'
  | 'ADD_DAMAGED_GOOD'
  | 'DELETE_DAMAGED_GOOD'
  | 'ADD_USER'
  | 'UPDATE_USER'
  | 'DELETE_USER'
  | 'UPDATE_SETTINGS'
  | 'UPSERT_OFFER';

export type OfflineOperationStatus = 'PENDING' | 'SYNCING' | 'FAILED';

export interface OfflineQueueItem {
  id: string;
  operation: OfflineOperationType;
  payload: Record<string, unknown>;
  createdAt: string;
  retryCount: number;
  status: OfflineOperationStatus;
  errorMessage?: string;
}

export interface OfflinePopupState {
  id: string;
  title: string;
  message: string;
  operation: OfflineOperationType;
  variant: 'queued' | 'synced';
}

export type ViewState = 'DASHBOARD' | 'POS' | 'INVENTORY' | 'CUSTOMERS' | 'HISTORY' | 'BRANCHES' | 'SUPPLIERS' | 'ACCOUNTING' | 'SETTINGS' | 'OFFLINE' | 'WEBSITE';

// ========================
// WEBSITE (docs/ecommerce/03-ARCHITECTURE.md, migration 025)
// ========================

/** A POS product's link to the website: which web product (group) it belongs to and whether it is ticked "On website". */
export interface WebVariantLink {
  productId: string;
  groupId: string;
  isPublished: boolean;
}

export type WebOrderStatus =
  | 'PENDING_PAYMENT' | 'PLACED' | 'CONFIRMED' | 'PACKING' | 'READY' | 'DISPATCHED'
  | 'DELIVERED' | 'COLLECTED' | 'CANCELLED' | 'FAILED_DELIVERY' | 'RETURNED' | 'REFUNDED';

export interface WebOrderSummary {
  id: string;
  orderNumber: string;
  status: WebOrderStatus;
  fulfilment: 'DELIVERY' | 'PICKUP';
  customerName: string;
  phone: string;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  source: string;
  campaign: string;
  placedAt: string;
}

/** 'missing' = migration 025 not run on this database yet. */
export type WebStoreStatus = 'unknown' | 'ready' | 'missing';

// Website orders, settings and store content (POS side of migration 025)
export interface WebOrderItemRow {
  productName: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
}

export interface WebOrderEventRow {
  id: string;
  type: string;
  fromStatus: string | null;
  toStatus: string | null;
  actor: string;
  note: string;
  createdAt: string;
}

export interface WebOrderDetail extends WebOrderSummary {
  email: string;
  shippingAddress: Record<string, string>;
  itemsSubtotal: number;
  offerDiscount: number;
  couponCode: string | null;
  couponDiscount: number;
  giftCardAmount: number;
  shippingFee: number;
  additionsTotal: number;
  courier: string | null;
  trackingNumber: string | null;
  customerNote: string;
  staffNote: string;
  reservedUntil: string | null;
  saleId: string | null;
  items: WebOrderItemRow[];
  events: WebOrderEventRow[];
}

export interface WebSettings {
  fulfilmentBranchId: string | null;
  pickupEnabled: boolean;
  pickupBranchId: string | null;
  lowStockThreshold: number;
  reservationMinutes: number;
  whatsappNumber: string;
  supportEmail: string;
  supportPhone: string;
  siteUrl: string;
  revalidateSecret: string;
  bankInstructions: string;
}

export interface WebShippingRate {
  id: string;
  name: string;
  district: string | null;
  fee: number;
  freeOver: number | null;
  isActive: boolean;
}

export interface WebCoupon {
  id: string;
  code: string | null;
  name: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number;
  minSpend: number;
  maxUses: number | null;
  uses: number;
  firstOrderOnly: boolean;
  isAutomatic: boolean;
  allowWithOffers: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export interface WebAddition {
  id: string;
  name: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  paymentMethods: string[] | null;
  isActive: boolean;
}

export interface WebPage {
  slug: string;
  title: string;
  body: string;
}
