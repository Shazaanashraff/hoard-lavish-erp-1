import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import bcrypt from 'bcryptjs';
import { Product, CartItem, SalesRecord, ViewState, Customer, StockMovement, Branch, Supplier, SupplierTransaction, Expense, User, AppSettings, DamagedGood, StockTransfer, StockTransferItem, ExchangeRecord, OfflineQueueItem, OfflinePopupState, OfflineOperationType, CategoryRecord, BrandRecord, Offer, SmsCampaign, SmsMessage, SmsSendProgress, SmsSenderVerification, SmsSenderCheckResult, WebVariantLink, WebOrderSummary, WebStoreStatus } from '../types';
import { INITIAL_CATEGORIES, INITIAL_BRANDS, INITIAL_BRANCHES, INITIAL_USERS, INITIAL_SETTINGS } from '../constants';
import * as db from '../services/supabaseService';
import { supabase, DB_SCHEMA } from '../services/supabaseClient';
import { playOrderChime } from '../utils/webAlert';
import { calculateCartTotals } from '../utils/cart';
import { generateInvoiceNumber, generateTransferNumber } from '../utils/generators';
import { isLikelyConnectivityIssue, extractDbErrorMessage, DbLikeError } from '../utils/errors';
import { isUuid, makeUuid } from '../utils/ids';
import { isAutoRetryable, isForeignKeyViolation } from '../utils/idempotentSync';
import { buildRecipients, normalizePhone, validateSenderId } from '../utils/sms';
import { loadLocalBranches, saveLocalBranches } from '../services/localBranches';
import { loadAssignedBranchId, saveAssignedBranchId } from '../services/machineBranch';
import { loadCachedProducts, saveCachedProducts, applyStockDelta, mergeBranchStock } from '../services/localProducts';
import {
  loadCachedExchanges,
  saveCachedExchanges,
  mergeExchangesById,
  exchangesDiffer,
  twoWeeksAgoDate,
  isRangeWithinCache,
  shouldPoll,
} from '../services/localExchanges';
import * as localCustomers from '../services/localCustomers';
import { loadLocalSuppliers, saveLocalSuppliers } from '../services/localSuppliers';
import { loadLocalSettings, saveLocalSettings, setLocalSettings } from '../services/localSettings';
import { loadLocalUsers, saveLocalUsers, setLocalUsers } from '../services/localUsers';
import {
  loadLocalCategories,
  saveLocalCategories,
  activeCategoryNames,
  pruneCategoryTombstones,
  findActiveCategoryByName,
  mergeCategoriesLWW,
} from '../services/localCategories';
import {
  loadLocalBrands,
  saveLocalBrands,
  activeBrandNames,
  pruneBrandTombstones,
  findActiveBrandByName,
  mergeBrandsLWW,
} from '../services/localBrands';
import { loadLocalOffers, saveLocalOffers, mergeOffersLWW, pruneOfferTombstones } from '../services/localOffers';
import type { OfferEvaluation } from '../utils/offers';

const getTodayDate = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Converts a legacy plain string[] (from the older hoard_data_v2 blob / JSON
// import) into tagged records so it can be merged into the record-based state.
const recordsFromNames = <T extends { id: string; name: string; updatedAt: string; deletedAt: string | null }>(
  names: string[]
): T[] => {
  const now = new Date().toISOString();
  return names.map(name => ({ id: makeUuid(), name, updatedAt: now, deletedAt: null } as T));
};

interface StoreContextType {
  products: Product[];
  customers: Customer[];
  cart: CartItem[];
  salesHistory: SalesRecord[];
  stockHistory: StockMovement[];
  stockTransfers: StockTransfer[];
  exchangeHistory: ExchangeRecord[];
  categories: string[];
  brands: string[];
  branches: Branch[];
  suppliers: Supplier[];
  supplierTransactions: SupplierTransaction[];
  expenses: Expense[];
  damagedGoods: DamagedGood[];
  users: User[];
  settings: AppSettings;
  currentBranch: Branch;
  // Per-machine assigned branch (electron-store, device-local — see services/machineBranch.ts).
  // null until an admin sets it or while it's still loading (assignedBranchLoaded === false).
  assignedBranchId: string | null;
  assignedBranchLoaded: boolean;
  currentUser: User | null;
  currentView: ViewState;
  isLoading: boolean;
  dbError: string | null;
  offlineQueue: OfflineQueueItem[];
  offlinePopup: OfflinePopupState | null;

  // Actions
  setBranch: (branchId: string) => void;
  setAssignedBranch: (branchId: string) => Promise<void>;
  addBranch: (branch: Omit<Branch, 'id'> & { id?: string }) => void;
  updateBranch: (id: string, updates: Partial<Branch>) => void;

  addProduct: (product: Product) => void;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string, mode?: 'BLOCK_IF_LINKED' | 'KEEP_SALES_SNAPSHOT' | 'DELETE_LINKED_SALES') => Promise<boolean>;
  getProductSalesUsage: (id: string) => Promise<number>;

  addCustomer: (customer: Customer) => void;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  deleteCustomer: (id: string) => void;
  loadCustomers: () => Promise<void>;
  refreshCustomers: () => Promise<void>;

  smsCampaigns: SmsCampaign[];
  // Live counters while runSmsCampaign's batch loop is in flight (null when idle).
  smsProgress: SmsSendProgress | null;
  loadSmsCampaigns: () => Promise<void>;
  refreshSmsCampaigns: () => Promise<void>;
  loadSmsMessages: (campaignId: string) => Promise<SmsMessage[]>;
  // Creates a campaign for `recipients` and drives it to completion. Online-only:
  // unlike the CRUD actions this is NOT offline-queueable (see runSmsCampaign).
  sendSmsCampaign: (input: {
    name: string;
    message: string;
    recipients: Customer[];
    audience: 'ALL' | 'SELECTED';
    dryRun?: boolean;
  }) => Promise<{ success: boolean; campaignId?: string; sent?: number; failed?: number; skipped?: number; error?: string }>;
  cancelSmsCampaign: (campaignId: string) => Promise<void>;
  retrySmsCampaign: (campaignId: string) => Promise<{ success: boolean; requeued?: number; error?: string }>;
  deleteSmsCampaign: (campaignId: string) => Promise<void>;
  // Has text.lk accepted a real test message from this exact sender ID? null =
  // never verified (or unreachable). Sending is refused server-side without it.
  getSmsSenderVerification: (senderId: string) => Promise<SmsSenderVerification | null>;
  // Sends one real test SMS (costs a credit) from `senderId` to `phone` and
  // records the gateway's verdict. Online-only, like every SMS action.
  verifySmsSender: (senderId: string, phone: string) => Promise<SmsSenderCheckResult & { error?: string }>;

  addToCart: (product: Product) => string;
  removeFromCart: (productId: string) => void;
  updateCartItemDiscount: (productId: string, discount: number) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;

  completeSale: (
    paymentMethod: SalesRecord['paymentMethod'],
    discount: number,
    customerId?: string,
    paymentBreakdown?: { cashAmount?: number; cardAmount?: number },
    // Offers the cashier applied (utils/offers.evaluateOffers on the cart).
    offerResult?: OfferEvaluation
  ) => SalesRecord;
  updateSale: (originalSale: SalesRecord, updatedItems: CartItem[], discount: number, customerId?: string) => SalesRecord;
  deleteSale: (saleId: string) => Promise<void>;
  refreshSalesHistory: (options?: import('../services/db/sales').FetchSalesOptions) => Promise<void>;
  completeExchange: (exchange: Omit<ExchangeRecord, 'id' | 'exchangeNumber' | 'date' | 'branchId' | 'branchName'> & { originalSale?: SalesRecord }) => ExchangeRecord;
  // Load exchanges for a report range older than the cached 2-week window (merged into exchangeHistory).
  loadExchangesForPeriod: (from?: string, to?: string) => Promise<void>;
  // Manual refresh of the recent (2-week) exchange window; rate-limited by a shared 60s cooldown.
  refreshRecentExchanges: () => Promise<{ success: boolean; changed: boolean; error?: string }>;
  exchangeRefreshCooldownUntil: number | null;
  adjustStock: (productId: string, quantity: number, type: 'IN' | 'OUT' | 'ADJUSTMENT', reason: string) => StockMovement | null;
  transferStock: (toBranchId: string, items: StockTransferItem[], notes: string) => StockTransfer;
  deleteTransfer: (transferId: string) => void;
  refreshTransfers: () => Promise<void>;

  addCategory: (category: string) => void;
  removeCategory: (category: string) => void;
  updateCategory: (oldName: string, newName: string) => Promise<void>;
  addBrand: (brand: string) => void;
  removeBrand: (brand: string) => void;
  updateBrand: (oldName: string, newName: string) => Promise<void>;

  // Offers (Settings → Offers). Local-first + offline-queued; soft delete only.
  offers: Offer[];
  saveOffer: (offer: Offer) => void;
  deleteOffer: (id: string) => void;

  refreshSuppliers: () => Promise<void>;
  refreshDamagedGoods: () => Promise<void>;

  // Website (docs/map/website.md). Lazy: loaded when the Website view opens, online only.
  webStoreStatus: WebStoreStatus;
  webVariantLinks: Record<string, WebVariantLink>;
  webOrders: WebOrderSummary[];
  refreshWebsite: () => Promise<void>;
  setProductOnWebsite: (productId: string, published: boolean) => Promise<void>;
  /** Units held for unfinished website orders at this branch (0 when none). Subtract from stock to see what is free to sell. */
  webReservedFor: (productId: string) => number;
  /** Website orders that arrived since the Website section was last opened (drives the menu badge + chime). */
  webNewOrderCount: number;
  clearWebNewOrders: () => void;
  addSupplier: (supplier: Supplier) => void;
  updateSupplier: (id: string, updates: Partial<Supplier>) => void;
  deleteSupplier: (id: string) => void;
  recordSupplierExpense: (transaction: SupplierTransaction, stockAdjustments: Array<{ productId: string; quantity: number; reason: string }>) => void;
  addSupplierTransaction: (transaction: SupplierTransaction) => void;
  updateSupplierTransaction: (id: string, updates: Partial<SupplierTransaction>) => void;
  deleteSupplierTransaction: (id: string) => void;

  addExpense: (expense: Expense) => void;
  deleteExpense: (id: string) => void;

  addDamagedGood: (record: DamagedGood) => void;
  deleteDamagedGood: (id: string) => void;

  addUser: (user: User & { pin: string }) => void;
  updateUser: (id: string, updates: Partial<User> & { pin?: string }) => void;
  deleteUser: (id: string) => void;
  refreshUsers: () => Promise<void>;
  verifyPin: (pin: string) => Promise<User | null>;

  updateSettings: (settings: Partial<AppSettings>) => void;
  refreshSettings: () => Promise<void>;

  exportData: () => string;
  importData: (jsonData: string) => boolean;

  syncData: () => Promise<{ success: boolean; productCount?: number; error?: string }>;
  syncOfflineQueue: (manual?: boolean) => Promise<void>;
  retryOfflineItem: (id: string) => Promise<boolean>;
  removeOfflineItem: (id: string) => void;
  dismissOfflinePopup: () => void;
  dismissDbError: () => void;
  lastSyncTime: Date | null;
  isCloudConnected: boolean;
  realtimeStatus: 'CONNECTING' | 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR' | null;

  login: (user: User) => void;
  logout: () => void;
  setView: (view: ViewState) => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

// Helper: check if Supabase is configured
const isSupabaseConfigured = (): boolean => {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  return !!(url && key && url !== 'YOUR_SUPABASE_URL' && key !== 'YOUR_SUPABASE_ANON_KEY');
};

const OFFLINE_QUEUE_STORAGE_KEY = 'hoard_offline_queue_v1';

/**
 * Stock side of a supplier purchase. Skips lines whose product has been deleted (foreign-key error)
 * instead of failing the whole item, and logs them. Safe to run twice (INV-10).
 */
async function applySupplierStockLines(
  stockRows: Array<{ productId: string; branchId: string; quantity: number }>,
  stockMovements: StockMovement[],
): Promise<void> {
  const gone = new Set<string>();
  for (const row of stockRows ?? []) {
    try {
      await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
    } catch (err) {
      if (!isForeignKeyViolation(err)) throw err;
      gone.add(row.productId);
      console.warn(`Supplier purchase: product ${row.productId} no longer exists, skipping its stock line`);
    }
  }
  for (const movement of stockMovements ?? []) {
    if (gone.has(movement.productId)) continue;
    try {
      await db.insertStockMovement(movement);
    } catch (err) {
      if (!isForeignKeyViolation(err)) throw err;
      console.warn(`Supplier purchase: product ${movement.productId} no longer exists, skipping its stock movement`);
    }
  }
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const _localBranches = loadLocalBranches();
  const [branches, setBranches] = useState<Branch[]>(_localBranches);
  const [currentBranch, setCurrentBranch] = useState<Branch>(_localBranches[0]);
  const [assignedBranchId, setAssignedBranchId] = useState<string | null>(null);
  const [assignedBranchLoaded, setAssignedBranchLoaded] = useState(false);

  // Load the machine's assigned branch from electron-store — independent of Supabase/cloud
  // connectivity since this is purely a local device fact.
  useEffect(() => {
    let cancelled = false;
    void loadAssignedBranchId().then(id => {
      if (cancelled) return;
      setAssignedBranchId(id);
      setAssignedBranchLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);

  const setAssignedBranch = useCallback(async (branchId: string): Promise<void> => {
    await saveAssignedBranchId(branchId);
    setAssignedBranchId(branchId);
  }, []);

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [salesHistory, setSalesHistory] = useState<SalesRecord[]>([]);
  const [stockHistory, setStockHistory] = useState<StockMovement[]>([]);
  const [stockTransfers, setStockTransfers] = useState<StockTransfer[]>([]);
  const [exchangeHistory, setExchangeHistory] = useState<ExchangeRecord[]>([]);
  // Epoch ms until which the manual "refresh recent exchanges" button is on cooldown
  // (null = ready). Kept in context so the 60s gate survives component unmounts.
  const [exchangeRefreshCooldownUntil, setExchangeRefreshCooldownUntil] = useState<number | null>(null);
  const [categoryRecords, setCategoryRecords] = useState<CategoryRecord[]>([]);
  const [brandRecords, setBrandRecords] = useState<BrandRecord[]>([]);
  const categoryRecordsRef = useRef<CategoryRecord[]>([]);
  useEffect(() => { categoryRecordsRef.current = categoryRecords; }, [categoryRecords]);
  const brandRecordsRef = useRef<BrandRecord[]>([]);
  useEffect(() => { brandRecordsRef.current = brandRecords; }, [brandRecords]);
  // Derived, name-only, active-only views for backward compatibility with every
  // existing consumer that expects categories/brands as plain string[].
  const categories = useMemo(() => activeCategoryNames(categoryRecords), [categoryRecords]);
  // Includes soft-deleted rows (kept for LWW merging); consumers get `offers` below.
  const [offerRecords, setOfferRecords] = useState<Offer[]>([]);
  const offerRecordsRef = useRef<Offer[]>([]);
  useEffect(() => { offerRecordsRef.current = offerRecords; }, [offerRecords]);
  const offers = useMemo(() => offerRecords.filter(o => !o.deletedAt), [offerRecords]);
  // Merge rows (from Supabase, realtime, or a local edit) into state + the local cache.
  const applyOfferRecords = useCallback((incoming: Offer[]) => {
    const merged = pruneOfferTombstones(mergeOffersLWW(offerRecordsRef.current, incoming));
    offerRecordsRef.current = merged;
    setOfferRecords(merged);
    void saveLocalOffers(merged);
  }, []);
  const brands = useMemo(() => activeBrandNames(brandRecords), [brandRecords]);
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => loadLocalSuppliers());
  const [supplierTransactions, setSupplierTransactions] = useState<SupplierTransaction[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [damagedGoods, setDamagedGoods] = useState<DamagedGood[]>([]);
  const [webStoreStatus, setWebStoreStatus] = useState<WebStoreStatus>('unknown');
  const [webVariantLinks, setWebVariantLinks] = useState<Record<string, WebVariantLink>>({});
  const [webOrders, setWebOrders] = useState<WebOrderSummary[]>([]);
  const [webReserved, setWebReserved] = useState<Record<string, number>>({});
  const [webNewOrderCount, setWebNewOrderCount] = useState(0);
  const [users, setUsers] = useState<User[]>(loadLocalUsers());
  const [settings, setSettings] = useState<AppSettings>(loadLocalSettings());
  const [smsCampaigns, setSmsCampaigns] = useState<SmsCampaign[]>([]);
  const [smsProgress, setSmsProgress] = useState<SmsSendProgress | null>(null);

  const [currentView, setCurrentView] = useState<ViewState>('DASHBOARD');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const customerLoadedRef = useRef(false);
  const smsCampaignsLoadedRef = useRef(false);
  // Guards against a second Send while the batch loop is running (double-click,
  // or the same campaign resumed from two screens) — every extra loop would be
  // real money at the gateway.
  const smsSendingRef = useRef(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [isCloudConnected, setIsCloudConnected] = useState(false);
  // Browser network state. A dependency of the offline-queue auto-sync: when the
  // internet returns, queued sales must upload even if isCloudConnected never
  // flipped (e.g. it stayed true, or the one reconnect refresh failed).
  const [networkOnline, setNetworkOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [realtimeStatus, setRealtimeStatus] = useState<'CONNECTING' | 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR' | null>(null);
  // Mirror of realtimeStatus for use inside the polling interval without re-running
  // the effect. Lets the fallback poll skip work while realtime is live (SUBSCRIBED).
  const realtimeStatusRef = useRef(realtimeStatus);
  useEffect(() => { realtimeStatusRef.current = realtimeStatus; }, [realtimeStatus]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [offlinePopup, setOfflinePopup] = useState<OfflinePopupState | null>(null);
  const [isSyncingOfflineQueue, setIsSyncingOfflineQueue] = useState(false);
  const syncInFlightRef = useRef(false);
  const syncOfflineQueueRef = useRef<(manual?: boolean) => Promise<void>>(async () => {});

  const useSupabase = isSupabaseConfigured();

  const operationLabel = useCallback((operation: OfflineOperationType): string => {
    switch (operation) {
      case 'ADD_BRANCH': return 'Add Branch';
      case 'UPDATE_BRANCH': return 'Update Branch';
      case 'ADD_PRODUCT': return 'Add Product';
      case 'UPDATE_PRODUCT': return 'Update Product';
      case 'DELETE_PRODUCT': return 'Delete Product';
      case 'ADD_CUSTOMER': return 'Add Customer';
      case 'UPDATE_CUSTOMER': return 'Update Customer';
      case 'DELETE_CUSTOMER': return 'Delete Customer';
      case 'COMPLETE_SALE': return 'Complete Sale';
      case 'UPDATE_SALE': return 'Update Sale';
      case 'DELETE_SALE': return 'Delete Sale';
      case 'COMPLETE_EXCHANGE': return 'Complete Exchange';
      case 'ADJUST_STOCK': return 'Adjust Stock';
      case 'TRANSFER_STOCK': return 'Transfer Stock';
      case 'ADD_CATEGORY': return 'Add Category';
      case 'REMOVE_CATEGORY': return 'Remove Category';
      case 'UPDATE_CATEGORY': return 'Rename Category';
      case 'ADD_BRAND': return 'Add Brand';
      case 'REMOVE_BRAND': return 'Remove Brand';
      case 'UPDATE_BRAND': return 'Rename Brand';
      case 'ADD_SUPPLIER': return 'Add Supplier';
      case 'UPDATE_SUPPLIER': return 'Update Supplier';
      case 'DELETE_SUPPLIER': return 'Delete Supplier';
      case 'RECORD_SUPPLIER_EXPENSE': return 'Record Supplier Expense';
      case 'ADD_SUPPLIER_TRANSACTION': return 'Add Supplier Transaction';
      case 'UPDATE_SUPPLIER_TRANSACTION': return 'Update Supplier Transaction';
      case 'DELETE_SUPPLIER_TRANSACTION': return 'Delete Supplier Transaction';
      case 'ADD_EXPENSE': return 'Add Expense';
      case 'DELETE_EXPENSE': return 'Delete Expense';
      case 'ADD_DAMAGED_GOOD': return 'Add Damaged Good';
      case 'DELETE_DAMAGED_GOOD': return 'Delete Damaged Good';
      case 'ADD_USER': return 'Add User';
      case 'UPDATE_USER': return 'Update User';
      case 'DELETE_USER': return 'Delete User';
      case 'UPDATE_SETTINGS': return 'Update Settings';
      case 'UPSERT_OFFER': return 'Save Offer';
      default: return operation;
    }
  }, []);

  const enqueueOfflineOperation = useCallback((operation: OfflineOperationType, payload: Record<string, unknown>, reason?: string) => {
    const item: OfflineQueueItem = {
      id: `${operation}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      operation,
      payload,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      status: 'PENDING',
      errorMessage: reason,
    };
    setOfflineQueue(prev => [item, ...prev]);
    setOfflinePopup({
      id: item.id,
      operation,
      title: 'Saved Offline',
      message: `${operationLabel(operation)} was saved locally and queued for sync.`,
      variant: 'queued',
    });
  }, [operationLabel]);

  const isQueueableError = useCallback((err: unknown): boolean => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (isLikelyConnectivityIssue(err)) return true;
    if (err && typeof err === 'object') {
      const dbErr = err as DbLikeError;
      const code = (dbErr.code || '').toUpperCase();
      if (code === 'PGRST301' || code === 'PGRST302' || code === '57014') return true;
    }
    return false;
  }, []);

  const runOfflineOperation = useCallback(async (item: OfflineQueueItem) => {
    const p = item.payload;
    switch (item.operation) {
      case 'ADD_BRANCH':
        await db.insertBranch(p.branch as Omit<Branch, 'id'> & { id?: string });
        await db.initializeBranchStock(p.branchId as string, p.productIds as string[]);
        return;
      case 'UPDATE_BRANCH':
        await db.updateBranch(p.id as string, p.updates as Partial<Branch>);
        return;
      case 'ADD_PRODUCT':
        await db.insertProduct(p.product as Product, p.branches as Branch[]);
        return;
      case 'UPDATE_PRODUCT':
        await db.updateProduct(p.id as string, p.updates as Partial<Product>);
        return;
      case 'DELETE_PRODUCT':
        await db.deleteProduct(p.id as string, p.mode as 'BLOCK_IF_LINKED' | 'KEEP_SALES_SNAPSHOT' | 'DELETE_LINKED_SALES');
        return;
      case 'ADD_CUSTOMER':
        await db.insertCustomer(p.customer as Customer);
        return;
      case 'UPDATE_CUSTOMER':
        await db.updateCustomer(p.id as string, p.updates as Partial<Customer>);
        return;
      case 'DELETE_CUSTOMER':
        await db.deleteCustomer(p.id as string);
        return;
      case 'COMPLETE_SALE':
      case 'UPDATE_SALE':
        await db.completeSaleRPC(p.sale as SalesRecord);
        return;
      case 'DELETE_SALE':
        await db.voidSaleRPC(p.saleId as string);
        return;
      case 'COMPLETE_EXCHANGE': {
        const stockRows = p.stockRows as Array<{ productId: string; branchId: string; quantity: number }>;
        const stockMovements = p.stockMovements as StockMovement[];
        for (const row of stockRows) {
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
        for (const movement of stockMovements) {
          await db.insertStockMovement(movement);
        }
        if (p.customerUpdate) {
          const cu = p.customerUpdate as { id: string; updates: Partial<Customer> };
          await db.updateCustomer(cu.id, cu.updates);
        }
        const exchangeRecord = p.exchange as ExchangeRecord;
        await db.insertExchange(exchangeRecord);
        return;
      }
      case 'ADJUST_STOCK':
        await db.upsertBranchStock(p.productId as string, p.branchId as string, p.quantity as number);
        await db.insertStockMovement(p.movement as StockMovement);
        return;
      case 'TRANSFER_STOCK': {
        const stockRows = p.stockRows as Array<{ productId: string; branchId: string; quantity: number }>;
        const stockMovements = p.stockMovements as StockMovement[];
        for (const row of stockRows) {
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
        for (const movement of stockMovements) {
          await db.insertStockMovement(movement);
        }
        await db.insertStockTransfer(p.transfer as StockTransfer);
        return;
      }
      case 'DELETE_TRANSFER': {
        const stockRows = p.stockRows as Array<{ productId: string; branchId: string; quantity: number }>;
        for (const row of stockRows) {
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
        return;
      }
      case 'ADD_CATEGORY':
        await db.insertCategory(p.id as string | undefined, p.category as string);
        return;
      case 'REMOVE_CATEGORY':
        await db.deleteCategory(p.category as string);
        return;
      case 'UPDATE_CATEGORY':
        await db.updateCategory(p.oldName as string, p.newName as string);
        return;
      case 'ADD_BRAND':
        await db.insertBrand(p.id as string | undefined, p.brand as string);
        return;
      case 'REMOVE_BRAND':
        await db.deleteBrand(p.brand as string);
        return;
      case 'UPDATE_BRAND':
        await db.updateBrand(p.oldName as string, p.newName as string);
        return;
      case 'ADD_SUPPLIER':
        await db.insertSupplier(p.supplier as Supplier);
        return;
      case 'UPDATE_SUPPLIER':
        await db.updateSupplier(p.id as string, p.updates as Partial<Supplier>);
        return;
      case 'DELETE_SUPPLIER':
        await db.deleteSupplier(p.id as string);
        return;
      case 'RECORD_SUPPLIER_EXPENSE': {
        // INV-10: every step is safe to repeat (the payment is "insert if its id is new", stock is an
        // absolute quantity, the movement is "insert if its id is new"), and a deleted product no longer
        // aborts the item, so one bad line can't turn into a retry loop.
        await db.insertSupplierTransaction(p.transaction as SupplierTransaction);
        await applySupplierStockLines(
          p.stockRows as Array<{ productId: string; branchId: string; quantity: number }>,
          p.stockMovements as StockMovement[],
        );
        return;
      }
      case 'ADD_SUPPLIER_TRANSACTION':
        await db.insertSupplierTransaction(p.transaction as SupplierTransaction);
        return;
      case 'UPDATE_SUPPLIER_TRANSACTION':
        await db.updateSupplierTransaction(p.id as string, p.updates as Partial<SupplierTransaction>);
        return;
      case 'DELETE_SUPPLIER_TRANSACTION':
        await db.deleteSupplierTransaction(p.id as string);
        return;
      case 'ADD_EXPENSE':
        await db.insertExpense(p.expense as Expense);
        return;
      case 'DELETE_EXPENSE':
        await db.deleteExpense(p.id as string);
        return;
      case 'ADD_DAMAGED_GOOD':
        await db.insertDamagedGood(p.record as DamagedGood);
        if (p.stockRow) {
          const row = p.stockRow as { productId: string; branchId: string; quantity: number };
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
        if (p.stockMovement) {
          await db.insertStockMovement(p.stockMovement as StockMovement);
        }
        return;
      case 'DELETE_DAMAGED_GOOD':
        if (p.shouldDeleteRemote !== false) {
          await db.deleteDamagedGood(p.id as string);
        }
        if (p.stockRow) {
          const row = p.stockRow as { productId: string; branchId: string; quantity: number };
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
        if (p.stockMovement) {
          await db.insertStockMovement(p.stockMovement as StockMovement);
        }
        return;
      case 'ADD_USER':
        await db.insertUser(p.user as User & { pin: string });
        return;
      case 'UPDATE_USER':
        await db.updateUser(p.id as string, p.updates as Partial<User> & { pin?: string });
        return;
      case 'DELETE_USER':
        await db.deleteUser(p.id as string);
        return;
      case 'UPDATE_SETTINGS':
        await db.updateSettings(p.updates as Partial<AppSettings>);
        return;
      case 'UPSERT_OFFER':
        await db.upsertOffer(p.offer as Offer);
        return;
      default:
        return;
    }
  }, []);

  const executeWithOfflineQueue = useCallback(async (
    operation: OfflineOperationType,
    payload: Record<string, unknown>,
    fn: () => Promise<unknown>,
    options?: { fallback?: string; operationType?: 'checkout' | 'general'; forceQueueOnError?: boolean; onNonQueueableError?: (error: unknown) => void }
  ): Promise<boolean> => {
    if (!useSupabase) return true;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineOperation(operation, payload, 'No internet connection.');
      return false;
    }

    try {
      await fn();
      return true;
    } catch (err: unknown) {
      if (isQueueableError(err) || options?.forceQueueOnError) {
        enqueueOfflineOperation(operation, payload, extractDbErrorMessage(err, options?.fallback, options?.operationType || 'general'));
        return false;
      }
      // Call error handler for non-queueable errors (like RLS/permission failures)
      if (options?.onNonQueueableError) {
        options.onNonQueueableError(err);
      }
      console.error('Supabase operation failed:', err);
      setDbError(extractDbErrorMessage(err, options?.fallback, options?.operationType || 'general'));
      return false;
    }
  }, [enqueueOfflineOperation, isQueueableError, useSupabase]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setOfflineQueue(parsed.filter((item): item is OfflineQueueItem => !!item && typeof item === 'object' && !!item.id && !!item.operation));
      }
    } catch (err) {
      console.error('Failed to load offline queue', err);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(offlineQueue));
    } catch (err) {
      console.error('Failed to persist offline queue', err);
    }
  }, [offlineQueue]);

  // ---- Data loading ----
  useEffect(() => {
    if (!useSupabase) {
      // Fall back to localStorage
      const saved = localStorage.getItem('hoard_data_v2');
      if (saved) {
        try {
          const data = JSON.parse(saved);
          if (data.branches) setBranches(data.branches);
          if (data.salesHistory) setSalesHistory(data.salesHistory);
          if (data.customers) setCustomers(data.customers);
          if (data.products) setProducts(data.products);
          if (data.categories) setCategoryRecords(recordsFromNames<CategoryRecord>(data.categories));
          if (data.brands) setBrandRecords(recordsFromNames<BrandRecord>(data.brands));
          if (data.stockHistory) setStockHistory(data.stockHistory);
          if (data.stockTransfers) setStockTransfers(data.stockTransfers);
          if (data.exchangeHistory) setExchangeHistory(data.exchangeHistory);
          if (data.suppliers) setSuppliers(data.suppliers);
          if (data.supplierTransactions) setSupplierTransactions(data.supplierTransactions);
          if (data.expenses) setExpenses(data.expenses);
          if (data.users) setUsers(data.users);
          if (data.settings) setSettings(data.settings);
          if (data.damagedGoods) setDamagedGoods(data.damagedGoods);
        } catch (e) {
          console.error("Failed to load saved data", e);
        }
      }
      setIsLoading(false);
      setHasLoaded(true);
      return;
    }

    // Categories/brands: local cache is the sole read source. Load and paint
    // from it immediately, independent of the Supabase round-trip below.
    (async () => {
      const [localCats, localBrandsData] = await Promise.all([loadLocalCategories(), loadLocalBrands()]);
      setCategoryRecords(pruneCategoryTombstones(localCats));
      setBrandRecords(pruneBrandTombstones(localBrandsData));
    })();
    // Offers: same local-first pattern — the POS must be able to apply them offline.
    void loadLocalOffers().then(local => {
      setOfferRecords(pruneOfferTombstones(local));
      void reconcileOffersRef.current();
    });

    // Load from Supabase
    const loadAll = async () => {
      setIsLoading(true);
      try {
        // Products: serve from daily cache if available, otherwise full fetch
        const today = getTodayDate();
        const cached = loadCachedProducts();
        const catalogPromise = (cached && cached.cachedDate === today)
          ? Promise.resolve(cached.products)
          : db.fetchProductsWithStock();

        // Exchanges: serve from daily cache if available, otherwise fetch only the
        // last 2 weeks. Older ranges are fetched on demand by reports. This avoids
        // re-downloading all-time exchanges + nested items on every app open.
        const cachedEx = loadCachedExchanges();
        const exchangesPromise: Promise<ExchangeRecord[]> = (cachedEx && cachedEx.cachedDate === today)
          ? Promise.resolve(cachedEx.exchanges)
          : db.fetchExchanges({ dateFrom: twoWeeksAgoDate(today) }).catch(() => [] as ExchangeRecord[]);

        const [
          catalogData,
          freshStockRows,
          remoteCategories,
          remoteBrands,
          exchangesData,
        ] = await Promise.all([
          catalogPromise,
          db.fetchBranchStock(),  // always reconcile quantities on mount
          // sales excluded — lazy fetched per-page via scoped fetchSales()
          // stock_movements excluded — lazy fetched per-component via fetchStockMovements()
          // supplier_transactions excluded — lazy fetched on the Suppliers page
          // suppliers / expenses / users / settings excluded — local-first or lazy
          // damaged_goods excluded — lazy fetched on the Suppliers page via refreshDamagedGoods()
          // stock_transfers excluded — lazy fetched on the Inventory Transfers tab via refreshTransfers()
          // categories/brands: fetched here for background reconciliation only —
          // the UI never reads this directly, it's merged into the local cache below.
          // Non-fatal: a categories/brands fetch failure (e.g. a pending migration)
          // must never abort the product catalog load alongside it.
          db.fetchCategories().catch(() => [] as CategoryRecord[]),
          db.fetchBrands().catch(() => [] as BrandRecord[]),
          exchangesPromise,
        ]);

        // Merge fresh qty into catalog and persist
        const productsData = mergeBranchStock(catalogData, freshStockRows);
        saveCachedProducts(productsData, today);

        // Reconcile categories/brands: merge cloud state into whatever is
        // currently in the local cache (last-write-wins by updatedAt) and
        // persist the result — never overwrite local state directly.
        const mergedCategories = pruneCategoryTombstones(mergeCategoriesLWW(categoryRecordsRef.current, remoteCategories));
        setCategoryRecords(mergedCategories);
        void saveLocalCategories(mergedCategories);
        const mergedBrands = pruneBrandTombstones(mergeBrandsLWW(brandRecordsRef.current, remoteBrands));
        setBrandRecords(mergedBrands);
        void saveLocalBrands(mergedBrands);

        let exchangeData: ExchangeRecord[] = exchangesData;
        if (exchangeData.length === 0) {
          try {
            const savedExchanges = localStorage.getItem('hoard_exchange_history');
            if (savedExchanges) {
              exchangeData = JSON.parse(savedExchanges);
            }
          } catch (_) { /* ignore parse errors */ }
        }

        setProducts(productsData);
        saveCachedExchanges(exchangeData, today);
        setExchangeHistory(exchangeData);

        setIsCloudConnected(true);
        setLastSyncTime(new Date());
      } catch (err: unknown) {
        console.error('Failed to load data from Supabase', err);
        setDbError(extractDbErrorMessage(err, 'Failed to load data', 'general'));
        setIsCloudConnected(false);
      } finally {
        setIsLoading(false);
        setHasLoaded(true);
      }
    };
    loadAll();
  }, [useSupabase]);

  // ---- Supabase Realtime subscriptions for cross-device sync ----
  const refreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Offers is a tiny admin table, so always fetch it whole: a `since` delta would
  // miss rows because updated_at is stamped by each till's own clock.
  // Failure (offline, or migration 021 not applied yet) keeps the local copy.
  const reconcileOffers = useCallback(async () => {
    if (!useSupabase) return;
    try {
      const remote = await db.fetchOffers();
      if (remote.length > 0) applyOfferRecords(remote);
    } catch (err) {
      console.warn('Offers sync skipped', err);
    }
  }, [useSupabase, applyOfferRecords]);
  const reconcileOffersRef = useRef(reconcileOffers);
  useEffect(() => { reconcileOffersRef.current = reconcileOffers; }, [reconcileOffers]);

  const refreshFromSupabase = useCallback(async (): Promise<{ success: boolean; productCount?: number; error?: string }> => {
    if (!useSupabase) return { success: false, error: 'Cloud database not configured. Using local storage only.' };
    try {
      const [
        remoteCategories,
        remoteBrands,
      ] = await Promise.all([
        // sales excluded — lazy fetched per-page via scoped fetchSales()
        // stock_movements excluded — lazy fetched per-component via fetchStockMovements()
        // supplier_transactions excluded — lazy fetched on the Suppliers page
        // damaged_goods excluded — lazy fetched on the Suppliers page via refreshDamagedGoods()
        // stock_transfers excluded — lazy fetched on the Inventory Transfers tab via refreshTransfers()
        // exchanges excluded — default-loaded for 2 weeks + cached daily; recent
        //   changes arrive via the dedicated realtime handler / manual refresh
        // categories/brands: fetched for background reconciliation only, merged
        // into the local cache below — never overwrites local state directly.
        db.fetchCategories(),
        db.fetchBrands(),
      ]);

      const mergedCategories = pruneCategoryTombstones(mergeCategoriesLWW(categoryRecordsRef.current, remoteCategories));
      setCategoryRecords(mergedCategories);
      void saveLocalCategories(mergedCategories);
      const mergedBrands = pruneBrandTombstones(mergeBrandsLWW(brandRecordsRef.current, remoteBrands));
      setBrandRecords(mergedBrands);
      void saveLocalBrands(mergedBrands);
      void reconcileOffersRef.current();
      setLastSyncTime(new Date());
      setIsCloudConnected(true);
      return { success: true };
    } catch (err: unknown) {
      console.error('Failed to refresh data from Supabase', err);
      const errorMsg = extractDbErrorMessage(err, 'Failed to sync with cloud database', 'general');
      setDbError(errorMsg);
      setIsCloudConnected(false);
      return { success: false, error: errorMsg };
    }
  }, [useSupabase]);

  // When the browser reports the network has returned, re-connect to Supabase so
  // isCloudConnected flips to true and the auto-sync useEffect can fire.
  useEffect(() => {
    if (!useSupabase) return;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const handleOnline = () => {
      setNetworkOnline(true);
      // The first request right after reconnecting can still fail; try again shortly.
      void refreshFromSupabase().then(r => {
        if (!r.success) retryTimer = setTimeout(() => { void refreshFromSupabase(); }, 3000);
      });
    };
    const handleOffline = () => setNetworkOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [useSupabase, refreshFromSupabase]);

  // Debounced refresh to avoid flooding on rapid changes
  const debouncedRefresh = useCallback(() => {
    if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
    refreshTimeoutRef.current = setTimeout(() => {
      refreshFromSupabase();
    }, 1000);
  }, [refreshFromSupabase]);

  // Keep stable refs so the realtime effect doesn't re-run on every render
  const debouncedRefreshRef = useRef(debouncedRefresh);
  useEffect(() => { debouncedRefreshRef.current = debouncedRefresh; }, [debouncedRefresh]);

  // ── Scoped exchange loading (egress-conscious) ────────────────────────────────
  // Tracks older date-ranges already fetched this session so re-renders and
  // overlapping report effects don't refetch the same slice.
  const fetchedRangesRef = useRef<Set<string>>(new Set());
  const exchangeRealtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch the recent (last 2 weeks) window, merge into state + cache, and only
  // trigger a re-render/cache write when the data actually changed. Shared by the
  // manual refresh button and the realtime exchange handler. Does NOT arm cooldown.
  const fetchRecentAndMerge = useCallback(async (): Promise<{ success: boolean; changed: boolean; error?: string }> => {
    if (!useSupabase) return { success: false, changed: false, error: 'Cloud database not configured.' };
    try {
      const today = getTodayDate();
      const recent = await db.fetchExchanges({ dateFrom: twoWeeksAgoDate(today) });
      let changed = false;
      setExchangeHistory(prev => {
        const merged = mergeExchangesById(prev, recent);
        changed = exchangesDiffer(prev, merged);
        if (changed) saveCachedExchanges(merged, today);
        return changed ? merged : prev; // skip re-render when identical
      });
      return { success: true, changed };
    } catch (err: unknown) {
      return { success: false, changed: false, error: extractDbErrorMessage(err, 'Failed to refresh exchanges', 'general') };
    }
  }, [useSupabase]);

  // Manual refresh button entry point — enforces a 60s cooldown shared across the app.
  const refreshRecentExchanges = useCallback(async (): Promise<{ success: boolean; changed: boolean; error?: string }> => {
    const now = Date.now();
    if (exchangeRefreshCooldownUntil && now < exchangeRefreshCooldownUntil) {
      return { success: false, changed: false, error: 'cooldown' };
    }
    setExchangeRefreshCooldownUntil(now + 60_000);
    return fetchRecentAndMerge();
  }, [exchangeRefreshCooldownUntil, fetchRecentAndMerge]);

  // On-demand loader for report date-ranges older than the cached 2-week window.
  // Merges the older slice into the single shared exchangeHistory array so existing
  // consumers keep reading one source. Branch-agnostic (filtering stays client-side).
  const loadExchangesForPeriod = useCallback(async (from?: string, to?: string): Promise<void> => {
    if (!useSupabase) return;
    if (isRangeWithinCache(from, twoWeeksAgoDate(getTodayDate()))) return; // 2-week cache already covers it
    const key = `${from ?? 'MIN'}|${to ?? 'MAX'}`;
    if (fetchedRangesRef.current.has(key)) return; // already fetched this slice
    fetchedRangesRef.current.add(key);
    try {
      const older = await db.fetchExchanges({
        dateFrom: from,
        dateTo: to ? `${to}T23:59:59.999` : undefined, // inclusive end-of-day
      });
      setExchangeHistory(prev => mergeExchangesById(prev, older));
    } catch {
      fetchedRangesRef.current.delete(key); // allow retry on failure
    }
  }, [useSupabase]);

  // Stable ref for the realtime effect to call without re-subscribing on every render.
  const fetchRecentAndMergeRef = useRef(fetchRecentAndMerge);
  useEffect(() => { fetchRecentAndMergeRef.current = fetchRecentAndMerge; }, [fetchRecentAndMerge]);

  useEffect(() => {
    if (!useSupabase || !hasLoaded) return;

    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let channelRef: ReturnType<typeof supabase.channel> | null = null;
    let retryCount = 0;
    let unmounted = false;

    const subscribe = () => {
      if (channelRef) supabase.removeChannel(channelRef);

      const onEvent = () => debouncedRefreshRef.current();

      // Qty-delta handler: patch only the changed product_branch_stock row
      const onBranchStockEvent = (payload: any) => {
        const { eventType } = payload;
        const row = eventType === 'DELETE' ? (payload.old ?? {}) : (payload.new ?? {});
        const { product_id, branch_id, quantity } = row;
        if (!product_id || !branch_id) return;
        const qty = eventType === 'DELETE' ? 0 : Number(quantity);
        setProducts(prev => {
          const updated = applyStockDelta(prev, product_id, branch_id, qty);
          saveCachedProducts(updated, getTodayDate());
          return updated;
        });
      };

      // Catalog patch handler: update/insert/delete a single product row
      const onProductsEvent = (payload: any) => {
        const { eventType } = payload;
        if (eventType === 'DELETE') {
          const id = payload.old?.id;
          if (id) {
            setProducts(prev => {
              const updated = prev.filter(p => p.id !== id);
              saveCachedProducts(updated, getTodayDate());
              return updated;
            });
          }
          return;
        }
        const row = payload.new;
        if (!row?.id) return;
        setProducts(prev => {
          const existing = prev.find(p => p.id === row.id);
          const branchStock = existing?.branchStock ?? {};
          const patched = db.mapProduct(row, branchStock);
          const updated = existing
            ? prev.map(p => p.id === row.id ? patched : p)
            : [...prev, patched];
          saveCachedProducts(updated, getTodayDate());
          return updated;
        });
      };

      // Exchanges are no longer part of the polled refresh, so cross-device sync
      // relies on this dedicated handler: debounce, then fetch+merge only the recent
      // 2-week window (scoped, dedup by exchangeNumber) instead of all-time history.
      const onExchangeEvent = () => {
        if (exchangeRealtimeTimerRef.current) clearTimeout(exchangeRealtimeTimerRef.current);
        exchangeRealtimeTimerRef.current = setTimeout(() => {
          void fetchRecentAndMergeRef.current();
        }, 1000);
      };

      // Offers: patch the one changed row from the payload — no refetch, no egress.
      const onOfferEvent = (payload: any) => {
        const row = payload.eventType === 'DELETE' ? null : payload.new;
        if (!row?.id) return;
        applyOfferRecords([db.mapOffer(row)]);
      };

      const channel = supabase
        .channel(`db-sync-${Date.now()}`)
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'products' }, onProductsEvent)
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'product_branch_stock' }, onBranchStockEvent)
        // sales + sale_items excluded — lazy fetched per-page via scoped fetchSales()
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'exchanges' }, onExchangeEvent)
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'exchange_items' }, onExchangeEvent)
        // stock_movements excluded — lazy fetched per-component via fetchStockMovements()
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'categories' }, onEvent)
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'brands' }, onEvent)
        .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'offers' }, onOfferEvent)
        // suppliers table excluded — lazy fetched on page open via refreshSuppliers()
        // supplier_transactions excluded — lazy fetched on the Suppliers page
        // damaged_goods excluded — lazy fetched on the Suppliers page via refreshDamagedGoods()
        // stock_transfers excluded — lazy fetched on the Inventory Transfers tab via refreshTransfers()
        .subscribe((status) => {
          console.log('Realtime subscription status:', status);
          if (unmounted) return;
          setRealtimeStatus(status as 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR');
          if (status === 'SUBSCRIBED') {
            retryCount = 0;
            // A live realtime channel proves the database is reachable again.
            setIsCloudConnected(true);
            // Reconcile quantities missed while disconnected
            db.fetchBranchStock().then(rows => {
              setProducts(prev => {
                const updated = mergeBranchStock(prev, rows);
                saveCachedProducts(updated, getTodayDate());
                return updated;
              });
            }).catch(err => console.error('Stock reconcile failed on reconnect', err));
          }
          if (status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
            retryCount++;
            const delay = Math.min(5000 * retryCount, 30000);
            console.log(`Realtime: retrying in ${delay / 1000}s (attempt ${retryCount})...`);
            retryTimeout = setTimeout(() => {
              if (!unmounted) {
                setRealtimeStatus('CONNECTING');
                subscribe();
              }
            }, delay);
          }
        });
      channelRef = channel;
    };

    setRealtimeStatus('CONNECTING');
    subscribe();

    // Periodic polling as a FALLBACK only. While realtime is live (SUBSCRIBED),
    // updates already arrive via the channel, so polling is skipped — this is the
    // main egress win. The poll runs only when realtime is disconnected.
    const pollInterval = setInterval(() => {
      if (shouldPoll(realtimeStatusRef.current)) {
        debouncedRefreshRef.current();
      }
    }, 30000);
    pollingRef.current = pollInterval;

    return () => {
      unmounted = true;
      if (refreshTimeoutRef.current) clearTimeout(refreshTimeoutRef.current);
      if (exchangeRealtimeTimerRef.current) clearTimeout(exchangeRealtimeTimerRef.current);
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (retryTimeout) clearTimeout(retryTimeout);
      if (channelRef) supabase.removeChannel(channelRef);
      setRealtimeStatus('CLOSED');
    };
  }, [useSupabase, hasLoaded]);

  // ---- localStorage fallback persistence ----
  useEffect(() => {
    if (!hasLoaded) return; // Don't save until initial data has been loaded
    if (useSupabase) {
      // Even with Supabase, persist stockTransfers & exchangeHistory to localStorage as fallback
      // (their tables may not exist yet if migrations weren't applied)
      localStorage.setItem('hoard_stock_transfers', JSON.stringify(stockTransfers));
      localStorage.setItem('hoard_exchange_history', JSON.stringify(exchangeHistory));
      return;
    }
    const data = {
      branches, salesHistory, customers, products, categories, brands,
      stockHistory, stockTransfers, exchangeHistory, suppliers, supplierTransactions, expenses, users, settings, damagedGoods
    };
    localStorage.setItem('hoard_data_v2', JSON.stringify(data));
  }, [hasLoaded, useSupabase, branches, salesHistory, customers, products, categories, brands, stockHistory, stockTransfers, exchangeHistory, suppliers, supplierTransactions, expenses, users, settings, damagedGoods]);

  // ============================================================
  // BRANCH ACTIONS
  // ============================================================
  const setBranch = (branchId: string) => {
    const branch = branches.find(b => b.id === branchId);
    if (branch) {
      setCurrentBranch(branch);
      clearCart();
    }
  };

  const addBranch = (branchInput: Omit<Branch, 'id'> & { id?: string }) => {
    const localBranch: Branch = {
      ...branchInput,
      id: isUuid(branchInput.id || '') ? (branchInput.id as string) : makeUuid(),
    };
    setBranches(prev => {
      const updated = [...prev, localBranch];
      saveLocalBranches(updated);
      return updated;
    });
    setProducts(prev => prev.map(p => ({
      ...p,
      branchStock: { ...p.branchStock, [localBranch.id]: 0 }
    })));
  };

  const updateBranch = (id: string, updates: Partial<Branch>) => {
    setBranches(prev => {
      const updated = prev.map(b => b.id === id ? { ...b, ...updates } : b);
      saveLocalBranches(updated);
      return updated;
    });
    if (currentBranch.id === id) {
      setCurrentBranch(prev => ({ ...prev, ...updates }));
    }
  };

  // ============================================================
  // PRODUCT ACTIONS
  // ============================================================
  const addProduct = (product: Product) => {
    const branchStock = { ...product.branchStock };
    branches.forEach(b => {
      if (branchStock[b.id] === undefined) branchStock[b.id] = 0;
    });
    const totalStock = Object.values(branchStock).reduce((a, b) => a + b, 0);
    const fullProduct = { ...product, id: isUuid(product.id) ? product.id : makeUuid(), branchStock, stock: totalStock };

    if (!useSupabase) {
      setProducts(prev => [...prev, fullProduct]);
      return;
    }

    void (async () => {
      const ok = await executeWithOfflineQueue(
        'ADD_PRODUCT',
        { product: fullProduct, branches },
        async () => {
          const savedProduct = await db.insertProduct(fullProduct, branches);
          setProducts(prev => prev.map(p => p.id === fullProduct.id ? savedProduct : p));
        },
        { fallback: 'Failed to add product' }
      );
      if (ok) return;
      setProducts(prev => [...prev, fullProduct]);
    })();
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    const existing = products.find(p => p.id === id);
    setProducts(prev => prev.map(p => {
      if (p.id === id) {
        const updated = { ...p, ...updates };
        if (updates.branchStock) {
          updated.stock = Object.values(updated.branchStock).reduce((a: number, b: number) => a + b, 0);
        }
        return updated;
      }
      return p;
    }));
    void executeWithOfflineQueue(
      'UPDATE_PRODUCT',
      { id, updates },
      () => db.updateProduct(id, updates),
      { fallback: 'Failed to update product' }
    );

    // Log edit event so it appears in dashboard activity feed
    if (existing) {
      const today = new Date();
      const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const editLog: StockMovement = {
        id: makeUuid(),
        productId: id,
        productName: existing.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        type: 'ADJUSTMENT',
        quantity: 0,
        reason: `Product edited: ${existing.name}`,
        date: `${localDate}T00:00:00.000Z`
      };
      setStockHistory(prev => [editLog, ...prev]);
    }
  };

  const getProductSalesUsage = async (id: string): Promise<number> => {
    if (!useSupabase) return 0;
    try {
      return await db.getProductLinkedSalesCount(id);
    } catch (err: unknown) {
      console.error('Failed to check product sales usage:', err);
      setDbError(extractDbErrorMessage(err, 'Failed to check product sales usage'));
      return 0;
    }
  };

  const deleteProduct = async (id: string, mode: 'BLOCK_IF_LINKED' | 'KEEP_SALES_SNAPSHOT' | 'DELETE_LINKED_SALES' = 'BLOCK_IF_LINKED'): Promise<boolean> => {
    if (!useSupabase) {
      setProducts(prev => prev.filter(p => p.id !== id));
      return true;
    }

    try {
      const ok = await executeWithOfflineQueue(
        'DELETE_PRODUCT',
        { id, mode },
        () => db.deleteProduct(id, mode),
        { fallback: 'Failed to delete product' }
      );
      if (!ok) {
        setProducts(prev => prev.filter(p => p.id !== id));
        return true;
      }
      const syncResult = await refreshFromSupabase();
      if (!syncResult.success) {
        setProducts(prev => prev.filter(p => p.id !== id));
      }
      return true;
    } catch (err: unknown) {
      console.error('Failed to delete product:', err);
      setDbError(extractDbErrorMessage(err, 'Failed to delete product'));
      return false;
    }
  };

  // ============================================================
  // CUSTOMER ACTIONS
  // ============================================================
  const addCustomer = (customer: Customer) => {
    const tempId = isUuid(customer.id) ? customer.id : makeUuid();
    const normalizedCustomer = { ...customer, id: tempId };
    setCustomers(prev => [...prev, normalizedCustomer]);
    localCustomers.upsertCachedCustomer(normalizedCustomer);
    void executeWithOfflineQueue(
      'ADD_CUSTOMER',
      { customer: normalizedCustomer },
      async () => {
        const savedCustomer = await db.insertCustomer(normalizedCustomer);
        setCustomers(prev => prev.map(c => c.id === tempId ? savedCustomer : c));
        localCustomers.upsertCachedCustomer(savedCustomer);
      },
      { fallback: 'Failed to add customer' }
    );
  };

  const updateCustomer = (id: string, updates: Partial<Customer>) => {
    setCustomers(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
    const updated = { ...customers.find(c => c.id === id)!, ...updates };
    localCustomers.upsertCachedCustomer(updated);
    void executeWithOfflineQueue(
      'UPDATE_CUSTOMER',
      { id, updates },
      () => db.updateCustomer(id, updates),
      { fallback: 'Failed to update customer' }
    );
  };

  const deleteCustomer = (id: string) => {
    setCustomers(prev => prev.filter(c => c.id !== id));
    localCustomers.removeCachedCustomer(id);
    void executeWithOfflineQueue(
      'DELETE_CUSTOMER',
      { id },
      () => db.deleteCustomer(id),
      { fallback: 'Failed to delete customer' }
    );
  };

  const loadCustomers = async () => {
    if (customerLoadedRef.current && localCustomers.isCacheFresh()) return;
    if (localCustomers.isCacheFresh()) {
      setCustomers(localCustomers.loadCachedCustomers());
      customerLoadedRef.current = true;
      return;
    }
    const data = await db.fetchCustomers();
    setCustomers(data);
    localCustomers.saveCachedCustomers(data, new Date().toISOString().slice(0, 10));
    customerLoadedRef.current = true;
  };

  const refreshCustomers = async () => {
    const data = await db.fetchCustomers();
    setCustomers(data);
    localCustomers.saveCachedCustomers(data, new Date().toISOString().slice(0, 10));
    customerLoadedRef.current = true;
  };

  // ============================================================
  // SMS CAMPAIGN ACTIONS
  //
  // Deliberately NOT offline-queueable. Every other write here can be
  // replayed later because the truth lives in our own DB; an SMS cannot —
  // replaying a queued campaign hours later would send a "flash sale ends
  // today" to the whole customer list on the wrong day, and charge for it.
  // So these actions require connectivity and say so.
  // ============================================================
  const loadSmsCampaigns = async () => {
    if (!useSupabase || smsCampaignsLoadedRef.current) return;
    const data = await db.fetchSmsCampaigns();
    setSmsCampaigns(data);
    smsCampaignsLoadedRef.current = true;
  };

  const refreshSmsCampaigns = async () => {
    if (!useSupabase) return;
    const data = await db.fetchSmsCampaigns();
    setSmsCampaigns(data);
    smsCampaignsLoadedRef.current = true;
  };

  // Per-recipient log, fetched only when a campaign row is expanded.
  const loadSmsMessages = async (campaignId: string): Promise<SmsMessage[]> => {
    if (!useSupabase) return [];
    return await db.fetchSmsMessages(campaignId);
  };

  // Pulls one campaign's current row into state without refetching the list.
  const syncCampaignRow = async (campaignId: string) => {
    try {
      const fresh = await db.fetchSmsCampaign(campaignId);
      setSmsCampaigns(prev => {
        const idx = prev.findIndex(c => c.id === fresh.id);
        if (idx < 0) return [fresh, ...prev];
        const next = [...prev];
        next[idx] = fresh;
        return next;
      });
    } catch (err) {
      console.error('Failed to refresh SMS campaign row', err);
    }
  };

  /**
   * Drives an existing campaign to completion, one Edge Function batch at a
   * time, publishing progress as it goes. Returns the final tallies.
   *
   * The loop lives here rather than in the Edge Function because a few
   * hundred recipients exceed the function's wall clock — and because a
   * batch that times out must be retried, not skipped (the rows stay
   * claimed for 5 minutes, then become claimable again).
   */
  const runSmsCampaign = async (
    campaignId: string,
    expectedTotal: number,
    opts?: { dryRun?: boolean }
  ): Promise<{ sent: number; failed: number; error?: string }> => {
    let sent = 0;
    let failed = 0;
    let guard = 0;
    // Ceiling on iterations: (recipients / smallest batch) + slack for
    // requeued stragglers. Stops a server that keeps reporting `remaining`
    // from looping forever and billing forever.
    const maxIterations = Math.ceil(expectedTotal / 5) + 20;

    setSmsProgress({ campaignId, total: expectedTotal, sent: 0, failed: 0, remaining: expectedTotal, status: 'SENDING' });

    try {
      while (guard++ < maxIterations) {
        const result = await db.sendSmsBatch(campaignId, { dryRun: opts?.dryRun });
        sent += result.sent;
        failed += result.failed;

        setSmsProgress({
          campaignId,
          total: expectedTotal,
          sent,
          failed,
          remaining: result.remaining,
          status: result.campaignStatus,
        });

        if (result.campaignStatus === 'CANCELLED') break;
        if (result.remaining <= 0) break;
        // A batch that claimed nothing while work remains means the rows are
        // held by another in-flight invocation. Backing off beats spinning.
        if (result.claimed === 0) await new Promise(resolve => setTimeout(resolve, 2000));
      }

      await syncCampaignRow(campaignId);
      return { sent, failed };
    } catch (err: unknown) {
      const message = extractDbErrorMessage(err, 'SMS sending failed');
      setDbError(message);
      await syncCampaignRow(campaignId);
      // Partial success is the normal outcome of a mid-loop failure: the
      // rows already sent stay SENT and the rest stay QUEUED, so "Retry
      // failed" / re-running the campaign picks up exactly the remainder.
      return { sent, failed, error: message };
    } finally {
      setSmsProgress(null);
    }
  };

  const sendSmsCampaign = async (input: {
    name: string;
    message: string;
    recipients: Customer[];
    audience: 'ALL' | 'SELECTED';
    dryRun?: boolean;
  }): Promise<{ success: boolean; campaignId?: string; sent?: number; failed?: number; skipped?: number; error?: string }> => {
    if (!useSupabase) {
      return { success: false, error: 'SMS sending needs a cloud connection — Supabase is not configured on this machine.' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { success: false, error: 'No internet connection. SMS campaigns cannot be queued offline — reconnect and try again.' };
    }
    if (smsSendingRef.current) {
      return { success: false, error: 'An SMS campaign is already being sent. Wait for it to finish.' };
    }

    const { queued, skipped } = buildRecipients(input.recipients, input.message, {
      storeName: settings.storeName,
      currencySymbol: settings.currencySymbol,
    });

    if (queued.length === 0) {
      return { success: false, error: 'No customers in this selection have a usable mobile number.', skipped: skipped.length };
    }

    smsSendingRef.current = true;
    try {
      const campaignId = await db.createSmsCampaign({
        name: input.name,
        message: input.message,
        audience: input.audience,
        createdBy: currentUser?.id,
        createdByName: currentUser?.name ?? '',
        branchId: currentBranch?.id,
        branchName: currentBranch?.name ?? '',
        recipients: [...queued, ...skipped],
      });

      const result = await runSmsCampaign(campaignId, queued.length, { dryRun: input.dryRun });
      return {
        success: !result.error,
        campaignId,
        sent: result.sent,
        failed: result.failed,
        skipped: skipped.length,
        error: result.error,
      };
    } catch (err: unknown) {
      // fn_create_sms_campaign's RAISE messages (disabled, no sender ID,
      // daily cap) are written for the operator — surface them as-is.
      const message = extractDbErrorMessage(err, 'Failed to start the SMS campaign');
      return { success: false, error: message, skipped: skipped.length };
    } finally {
      smsSendingRef.current = false;
    }
  };

  const cancelSmsCampaign = async (campaignId: string) => {
    try {
      await db.cancelSmsCampaign(campaignId);
      await syncCampaignRow(campaignId);
    } catch (err: unknown) {
      setDbError(extractDbErrorMessage(err, 'Failed to cancel the SMS campaign'));
    }
  };

  // Requeues the failed recipients, then runs the loop again over just those.
  const retrySmsCampaign = async (campaignId: string): Promise<{ success: boolean; requeued?: number; error?: string }> => {
    if (smsSendingRef.current) return { success: false, error: 'An SMS campaign is already being sent.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { success: false, error: 'No internet connection.' };
    }

    smsSendingRef.current = true;
    try {
      const requeued = await db.requeueFailedSms(campaignId);
      if (requeued === 0) {
        await syncCampaignRow(campaignId);
        return { success: true, requeued: 0 };
      }
      const result = await runSmsCampaign(campaignId, requeued);
      return { success: !result.error, requeued, error: result.error };
    } catch (err: unknown) {
      return { success: false, error: extractDbErrorMessage(err, 'Failed to retry the SMS campaign') };
    } finally {
      smsSendingRef.current = false;
    }
  };

  const deleteSmsCampaign = async (campaignId: string) => {
    setSmsCampaigns(prev => prev.filter(c => c.id !== campaignId));
    try {
      await db.deleteSmsCampaign(campaignId);
    } catch (err: unknown) {
      setDbError(extractDbErrorMessage(err, 'Failed to delete the SMS campaign'));
      await refreshSmsCampaigns();
    }
  };

  const getSmsSenderVerification = async (senderId: string): Promise<SmsSenderVerification | null> => {
    if (!useSupabase || !senderId.trim()) return null;
    try {
      return await db.fetchSmsSenderVerification(senderId);
    } catch (err) {
      // Unverifiable is treated as unverified: the server enforces it anyway,
      // so the worst a failed read does is show the "verify" prompt.
      console.error('Failed to read SMS sender verification', err);
      return null;
    }
  };

  const verifySmsSender = async (senderId: string, phone: string): Promise<SmsSenderCheckResult & { error?: string }> => {
    const id = senderId.trim();
    const fail = (error: string) => ({ ok: false, senderId: id, error });

    if (!useSupabase) return fail('SMS verification needs a cloud connection — Supabase is not configured on this machine.');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return fail('No internet connection.');

    const formatError = validateSenderId(id);
    if (formatError) return fail(formatError);

    const normalized = normalizePhone(phone);
    if (!normalized.ok) return fail(normalized.reason ?? 'Enter a valid mobile number for the test message.');

    try {
      return await db.verifySmsSender(id, normalized.msisdn);
    } catch (err: unknown) {
      return fail(extractDbErrorMessage(err, 'Could not reach the SMS verification service'));
    }
  };

  // ============================================================
  // CART ACTIONS
  // ============================================================
  const addToCart = (product: Product): string => {
    const currentStock = product.branchStock[currentBranch.id] || 0;
    const cartItem = cart.find(item => item.id === product.id);
    const currentQty = cartItem ? cartItem.quantity : 0;

    if (currentQty + 1 > currentStock) {
      return `Insufficient stock in ${currentBranch.name}. Available: ${currentStock}`;
    }

    setCart(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        return prev.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { ...product, quantity: 1, discount: 0 }];
    });
    return 'ok';
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.id !== productId));
  };

  const updateCartItemDiscount = (productId: string, discount: number) => {
    setCart(prev => prev.map(item => 
      item.id === productId ? { ...item, discount: Math.max(0, discount) } : item
    ));
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    
    const product = products.find(p => p.id === productId);
    if (!product) return;
    
    const currentStock = product.branchStock[currentBranch.id] || 0;
    if (quantity > currentStock) {
      return; // Don't update if exceeds stock
    }
    
    setCart(prev => prev.map(item => 
      item.id === productId ? { ...item, quantity } : item
    ));
  };

  const clearCart = () => setCart([]);

  // ============================================================
  // SALES HISTORY — lazy load on demand by components
  // ============================================================
  const refreshSalesHistory = useCallback(async (options?: import('../services/db/sales').FetchSalesOptions): Promise<void> => {
    if (!useSupabase) return;
    try {
      const data = await db.fetchSales(options ?? { limit: 200 });
      setSalesHistory(data);
    } catch (err) {
      console.error('Failed to refresh sales history', err);
    }
  }, [useSupabase]);

  // ============================================================
  // SALE COMPLETION
  // ============================================================
  const completeSale = (
    paymentMethod: SalesRecord['paymentMethod'],
    discount: number,
    customerId?: string,
    paymentBreakdown?: { cashAmount?: number; cardAmount?: number },
    offerResult?: OfferEvaluation
  ): SalesRecord => {
    const { subtotal, tax, total, totalCost, discount: effDiscount, offerDiscount } =
      calculateCartTotals(cart, discount, 0, offerResult?.total ?? 0);
    // Stamp each line with its offer savings (line total) so returns/reports can see it.
    const saleItems: CartItem[] = cart.map(item => {
      const line = offerResult?.lines[item.id];
      return line && line.offerDiscount > 0
        ? { ...item, offerDiscount: line.offerDiscount, offerId: line.offerId }
        : { ...item, offerDiscount: undefined, offerId: undefined };
    });

    const customer = customers.find(c => c.id === customerId);

    // Use local date only (without time) to match expense date format
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const newSale: SalesRecord = {
      id: Math.random().toString(36).substr(2, 9),
      invoiceNumber: generateInvoiceNumber(),
      date: `${localDate}T${String(today.getHours()).padStart(2,'0')}:${String(today.getMinutes()).padStart(2,'0')}:${String(today.getSeconds()).padStart(2,'0')}.000`,
      items: saleItems,
      subtotal,
      discount: effDiscount,
      offerDiscount,
      appliedOffers: offerDiscount > 0 ? (offerResult?.applied ?? []) : [],
      tax,
      totalAmount: total,
      totalCost,
      paymentMethod,
      cashAmount: paymentMethod === 'Cash+Card' ? Math.max(0, paymentBreakdown?.cashAmount ?? 0) : undefined,
      cardAmount: paymentMethod === 'Cash+Card' ? Math.max(0, paymentBreakdown?.cardAmount ?? 0) : undefined,
      customerId,
      customerName: customer ? customer.name : undefined,
      branchId: currentBranch.id,
      branchName: currentBranch.name
    };

    // Deduct stock and log movements (optimistic local update)
    const newStockLogs: StockMovement[] = [];
    const newProducts = products.map(p => {
      const cartItem = cart.find(c => c.id === p.id);
      if (cartItem) {
        newStockLogs.push({
          id: Math.random().toString(36).substr(2, 9),
          productId: p.id,
          productName: p.name,
          branchId: currentBranch.id,
          branchName: currentBranch.name,
          type: 'OUT',
          quantity: cartItem.quantity,
          reason: `Sale #${newSale.invoiceNumber}`,
          date: `${localDate}T00:00:00.000Z`
        });

        const currentBranchStock = p.branchStock[currentBranch.id] || 0;
        const newBranchStock = Math.max(0, currentBranchStock - cartItem.quantity);
        const updatedBranchStock = { ...p.branchStock, [currentBranch.id]: newBranchStock };
        const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

        return { ...p, branchStock: updatedBranchStock, stock: newTotalStock };
      }
      return p;
    });

    if (customer) {
      setCustomers(prev => prev.map(c =>
        c.id === customerId
          ? { ...c, totalSpent: c.totalSpent + total, loyaltyPoints: c.loyaltyPoints + Math.floor(total / 10) }
          : c
      ));
    }

    setStockHistory(prev => [...newStockLogs, ...prev]);
    setProducts(newProducts);
    setSalesHistory(prev => [newSale, ...prev]);
    clearCart();

    // Persist to Supabase (the RPC handles everything atomically)
    void executeWithOfflineQueue(
      'COMPLETE_SALE',
      { sale: newSale },
      () => db.completeSaleRPC(newSale),
      { fallback: 'Checkout failed', operationType: 'checkout' }
    );

    return newSale;
  };

  // ============================================================
  // UPDATE SALE (for editing recent sales within 10 minutes)
  // ============================================================
  const updateSale = (originalSale: SalesRecord, updatedItems: CartItem[], discount: number, customerId?: string): SalesRecord => {
    const customer = customers.find(c => c.id === customerId);
    const { subtotal, tax, total, totalCost, discount: effDiscount } = calculateCartTotals(updatedItems, discount, 0);

    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const updatedSale: SalesRecord = {
      ...originalSale,
      items: [...updatedItems],
      subtotal,
      discount: effDiscount,
      tax,
      totalAmount: total,
      totalCost,
      customerId,
      customerName: customer ? customer.name : undefined,
      date: `${localDate}T${String(today.getHours()).padStart(2,'0')}:${String(today.getMinutes()).padStart(2,'0')}:${String(today.getSeconds()).padStart(2,'0')}.000`,
    };

    // Calculate stock adjustments
    const stockAdjustments = new Map<string, number>(); // productId -> net quantity change

    // Original items: these need to be returned to stock (positive adjustment)
    originalSale.items.forEach(item => {
      const current = stockAdjustments.get(item.id) || 0;
      stockAdjustments.set(item.id, current + item.quantity);
    });

    // Updated items: these need to be removed from stock (negative adjustment)
    updatedItems.forEach(item => {
      const current = stockAdjustments.get(item.id) || 0;
      stockAdjustments.set(item.id, current - item.quantity);
    });

    // Apply stock adjustments
    const newStockLogs: StockMovement[] = [];
    const newProducts = products.map(p => {
      const adjustment = stockAdjustments.get(p.id);
      if (adjustment !== undefined && adjustment !== 0) {
        const currentBranchStock = p.branchStock[currentBranch.id] || 0;
        const newBranchStock = Math.max(0, currentBranchStock + adjustment);
        const updatedBranchStock = { ...p.branchStock, [currentBranch.id]: newBranchStock };
        const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

        newStockLogs.push({
          id: Math.random().toString(36).substr(2, 9),
          productId: p.id,
          productName: p.name,
          branchId: currentBranch.id,
          branchName: currentBranch.name,
          type: adjustment > 0 ? 'IN' : 'OUT',
          quantity: Math.abs(adjustment),
          reason: `Sale Edit #${updatedSale.invoiceNumber}`,
          date: `${localDate}T00:00:00.000Z`
        });

        return { ...p, branchStock: updatedBranchStock, stock: newTotalStock };
      }
      return p;
    });

    // Update customer loyalty if changed
    if (originalSale.customerId !== customerId) {
      // Remove points from old customer
      if (originalSale.customerId) {
        setCustomers(prev => prev.map(c =>
          c.id === originalSale.customerId
            ? { ...c, totalSpent: Math.max(0, c.totalSpent - originalSale.totalAmount), loyaltyPoints: Math.max(0, c.loyaltyPoints - Math.floor(originalSale.totalAmount / 10)) }
            : c
        ));
      }
      // Add points to new customer
      if (customerId) {
        setCustomers(prev => prev.map(c =>
          c.id === customerId
            ? { ...c, totalSpent: c.totalSpent + total, loyaltyPoints: c.loyaltyPoints + Math.floor(total / 10) }
            : c
        ));
      }
    } else if (customerId) {
      // Same customer, adjust the difference
      const difference = total - originalSale.totalAmount;
      setCustomers(prev => prev.map(c =>
        c.id === customerId
          ? { ...c, totalSpent: c.totalSpent + difference, loyaltyPoints: c.loyaltyPoints + Math.floor(difference / 10) }
          : c
      ));
    }

    setStockHistory(prev => [...newStockLogs, ...prev]);
    setProducts(newProducts);
    setSalesHistory(prev => prev.map(s => s.id === originalSale.id ? updatedSale : s));

    // Persist to Supabase
    void executeWithOfflineQueue(
      'UPDATE_SALE',
      { sale: updatedSale },
      () => db.completeSaleRPC(updatedSale),
      { fallback: 'Checkout update failed', operationType: 'checkout' }
    ); // Reuse the same RPC (it will update if exists)

    return updatedSale;
  };

  const deleteSale = async (saleId: string): Promise<void> => {
    if (useSupabase) {
      // The sale lives in Supabase — no need to find it in local state.
      // Throws on any failure so the caller can surface the error.
      await db.voidSaleRPC(saleId);
      await refreshFromSupabase();
      return;
    }

    const sale = salesHistory.find(s => s.id === saleId);
    if (!sale) return;

    // Local-only mode: optimistic update
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const newStockLogs: StockMovement[] = [];
    const newProducts = products.map(p => {
      const soldItem = sale.items.find(i => i.id === p.id);
      if (soldItem) {
        const currentBranchStock = p.branchStock[sale.branchId] || 0;
        const newBranchStock = currentBranchStock + soldItem.quantity;
        const updatedBranchStock = { ...p.branchStock, [sale.branchId]: newBranchStock };
        const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);
        newStockLogs.push({
          id: Math.random().toString(36).substr(2, 9),
          productId: p.id,
          productName: p.name,
          branchId: sale.branchId,
          branchName: sale.branchName,
          type: 'IN',
          quantity: soldItem.quantity,
          reason: `Sale Voided #${sale.invoiceNumber}`,
          date: `${localDate}T${String(today.getHours()).padStart(2,'0')}:${String(today.getMinutes()).padStart(2,'0')}:${String(today.getSeconds()).padStart(2,'0')}.000`
        });
        return { ...p, branchStock: updatedBranchStock, stock: newTotalStock };
      }
      return p;
    });

    if (sale.customerId) {
      setCustomers(prev => prev.map(c =>
        c.id === sale.customerId
          ? { ...c, totalSpent: Math.max(0, c.totalSpent - sale.totalAmount), loyaltyPoints: Math.max(0, c.loyaltyPoints - Math.floor(sale.totalAmount / 10)) }
          : c
      ));
    }

    setStockHistory(prev => [...newStockLogs, ...prev]);
    setProducts(newProducts);
    setSalesHistory(prev => prev.filter(s => s.id !== saleId));
  };

  // ============================================================
  // EXCHANGE
  // ============================================================
  const completeExchange = (exchangeData: Omit<ExchangeRecord, 'id' | 'exchangeNumber' | 'date' | 'branchId' | 'branchName'> & { originalSale?: SalesRecord }): ExchangeRecord => {
    const exchangeNumber = `EX-${Date.now().toString(36).toUpperCase()}`;
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // Guard: prevent over-return against original sale lines across previous exchanges.
    if (exchangeData.originalSaleId) {
      const originalSale = exchangeData.originalSale ?? salesHistory.find(s => s.id === exchangeData.originalSaleId);
      if (!originalSale) {
        throw new Error('Original sale could not be found for this exchange.');
      }

      const requestedByLine = new Map<number, number>();
      exchangeData.returnedItems.forEach(item => {
        if (typeof item.sourceSaleItemIndex !== 'number') return;
        requestedByLine.set(item.sourceSaleItemIndex, (requestedByLine.get(item.sourceSaleItemIndex) || 0) + Math.max(0, item.quantity));
      });

      const previouslyReturnedByLine = new Map<number, number>();
      exchangeHistory
        .filter(ex => ex.originalSaleId === exchangeData.originalSaleId)
        .forEach(ex => {
          ex.returnedItems.forEach(item => {
            if (typeof item.sourceSaleItemIndex !== 'number') return;
            previouslyReturnedByLine.set(item.sourceSaleItemIndex, (previouslyReturnedByLine.get(item.sourceSaleItemIndex) || 0) + Math.max(0, item.quantity));
          });
        });

      for (const [lineIndex, requestedQty] of requestedByLine.entries()) {
        const saleLine = originalSale.items[lineIndex];
        if (!saleLine) {
          throw new Error(`Invalid return line reference detected for sale ${originalSale.invoiceNumber}.`);
        }
        const alreadyReturned = previouslyReturnedByLine.get(lineIndex) || 0;
        const available = Math.max(0, saleLine.quantity - alreadyReturned);
        if (requestedQty > available) {
          throw new Error(`Return quantity exceeds available quantity for ${saleLine.name}. Available: ${available}, Requested: ${requestedQty}.`);
        }
      }
    }

    const exchange: ExchangeRecord = {
      ...exchangeData,
      id: Math.random().toString(36).substr(2, 9),
      exchangeNumber,
      date: `${localDate}T00:00:00.000Z`,
      branchId: currentBranch.id,
      branchName: currentBranch.name,
    };

    // Restock returned items
    const newStockLogs: StockMovement[] = [];
    let updatedProducts = [...products];

    exchange.returnedItems.forEach(item => {
      updatedProducts = updatedProducts.map(p => {
        if (p.id !== item.id) return p;
        const curStock = p.branchStock[currentBranch.id] || 0;
        const newStock = curStock + item.quantity;
        const updatedBS = { ...p.branchStock, [currentBranch.id]: newStock };
        const totalStock = Object.values(updatedBS).reduce((a: number, b: number) => a + b, 0);
        return { ...p, branchStock: updatedBS, stock: totalStock };
      });
      newStockLogs.push({
        id: Math.random().toString(36).substr(2, 9),
        productId: item.id,
        productName: item.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        type: 'IN',
        quantity: item.quantity,
        reason: `Exchange Return (${exchangeNumber})${item.size || item.color ? ` [${[item.size ? `Size:${item.size}` : '', item.color ? `Color:${item.color}` : ''].filter(Boolean).join(', ')}]` : ''}`,
        date: `${localDate}T00:00:00.000Z`,
      });
    });

    // Deduct new items stock
    exchange.newItems.forEach(item => {
      updatedProducts = updatedProducts.map(p => {
        if (p.id !== item.id) return p;
        const curStock = p.branchStock[currentBranch.id] || 0;
        const newStock = Math.max(0, curStock - item.quantity);
        const updatedBS = { ...p.branchStock, [currentBranch.id]: newStock };
        const totalStock = Object.values(updatedBS).reduce((a: number, b: number) => a + b, 0);
        return { ...p, branchStock: updatedBS, stock: totalStock };
      });
      newStockLogs.push({
        id: Math.random().toString(36).substr(2, 9),
        productId: item.id,
        productName: item.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        type: 'OUT',
        quantity: item.quantity,
        reason: `Exchange Issue (${exchangeNumber})${item.size || item.color ? ` [${[item.size ? `Size:${item.size}` : '', item.color ? `Color:${item.color}` : ''].filter(Boolean).join(', ')}]` : ''}`,
        date: `${localDate}T00:00:00.000Z`,
      });
    });

    // Loyalty/Spend adjustments: reverse returned value, add new value.
    if (exchange.customerId) {
      const returnedValue = Math.max(0, exchange.returnedTotal);
      const newValue = Math.max(0, exchange.newTotal);
      const loyaltyDelta = Math.floor(newValue / 10) - Math.floor(returnedValue / 10);
      const spentDelta = newValue - returnedValue;

      setCustomers(prev => prev.map(c => {
        if (c.id !== exchange.customerId) return c;
        return {
          ...c,
          totalSpent: Math.max(0, c.totalSpent + spentDelta),
          loyaltyPoints: Math.max(0, c.loyaltyPoints + loyaltyDelta),
        };
      }));
    }

    setProducts(updatedProducts);
    setStockHistory(prev => [...newStockLogs, ...prev]);
    setExchangeHistory(prev => {
      const updated = [exchange, ...prev];
      // Write through to the day cache so a same-day reload keeps this exchange
      // even before the realtime echo reconciles it to its server id.
      saveCachedExchanges(updated, getTodayDate());
      return updated;
    });

    const allItems = [...exchange.returnedItems, ...exchange.newItems];
    const stockRows = allItems
      .map(item => {
        const product = updatedProducts.find(p => p.id === item.id);
        if (!product) return null;
        return {
          productId: item.id,
          branchId: currentBranch.id,
          quantity: product.branchStock[currentBranch.id] || 0,
        };
      })
      .filter((row): row is { productId: string; branchId: string; quantity: number } => !!row);

    const customerUpdate = exchange.customerId
      ? (() => {
        const customer = customers.find(c => c.id === exchange.customerId);
        if (!customer) return null;
        const returnedValue = Math.max(0, exchange.returnedTotal);
        const newValue = Math.max(0, exchange.newTotal);
        const loyaltyDelta = Math.floor(newValue / 10) - Math.floor(returnedValue / 10);
        const spentDelta = newValue - returnedValue;
        return {
          id: customer.id,
          updates: {
            totalSpent: Math.max(0, customer.totalSpent + spentDelta),
            loyaltyPoints: Math.max(0, customer.loyaltyPoints + loyaltyDelta),
          },
        };
      })()
      : null;

    // Persist stock changes to Supabase
    void executeWithOfflineQueue('COMPLETE_EXCHANGE', {
      exchange,
      stockRows,
      stockMovements: newStockLogs,
      customerUpdate,
    }, async () => {
      // Update branch stock for all affected products
      for (const item of allItems) {
        const product = updatedProducts.find(p => p.id === item.id);
        if (!product) continue;
        await db.upsertBranchStock(item.id, currentBranch.id, product.branchStock[currentBranch.id] || 0);
      }
      // Persist stock movement logs
      for (const log of newStockLogs) {
        await db.insertStockMovement(log);
      }

      if (exchange.customerId) {
        const customer = customers.find(c => c.id === exchange.customerId);
        if (customer) {
          const returnedValue = Math.max(0, exchange.returnedTotal);
          const newValue = Math.max(0, exchange.newTotal);
          const loyaltyDelta = Math.floor(newValue / 10) - Math.floor(returnedValue / 10);
          const spentDelta = newValue - returnedValue;
          await db.updateCustomer(customer.id, {
            totalSpent: Math.max(0, customer.totalSpent + spentDelta),
            loyaltyPoints: Math.max(0, customer.loyaltyPoints + loyaltyDelta),
          });
        }
      }

      await db.insertExchange(exchange);
    }, { fallback: 'Failed to save exchange' });

    return exchange;
  };

  // ============================================================
  // STOCK ADJUSTMENT
  // ============================================================
  const adjustStock = (productId: string, quantity: number, type: 'IN' | 'OUT' | 'ADJUSTMENT', reason: string): StockMovement | null => {
    const product = products.find(p => p.id === productId);
    if (!product) return null;

    const currentBranchStock = product.branchStock[currentBranch.id] || 0;
    let newBranchStock = currentBranchStock;

    if (type === 'IN') newBranchStock += quantity;
    if (type === 'OUT') newBranchStock -= quantity;
    if (type === 'ADJUSTMENT') newBranchStock = quantity;

    newBranchStock = Math.max(0, newBranchStock);

    const logQty = type === 'ADJUSTMENT' ? Math.abs(newBranchStock - currentBranchStock) : quantity;

    const updatedBranchStock = { ...product.branchStock, [currentBranch.id]: newBranchStock };
    const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

    setProducts(prev => prev.map(p => p.id === productId ? {
      ...p,
      branchStock: updatedBranchStock,
      stock: newTotalStock
    } : p));

    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const movement: StockMovement = {
      id: Math.random().toString(36).substr(2, 9),
      productId,
      productName: product.name,
      branchId: currentBranch.id,
      branchName: currentBranch.name,
      type,
      quantity: logQty,
      reason: `${reason} (${currentBranch.name})`,
      date: `${localDate}T00:00:00.000Z`
    };

    setStockHistory(prev => [movement, ...prev]);

    void executeWithOfflineQueue(
      'ADJUST_STOCK',
      { productId, branchId: currentBranch.id, quantity: newBranchStock, movement },
      async () => {
        await db.upsertBranchStock(productId, currentBranch.id, newBranchStock);
        await db.insertStockMovement(movement);
      },
      { fallback: 'Failed to adjust stock' }
    );

    return movement;
  };

  // ============================================================
  // STOCK TRANSFER (between branches)
  // ============================================================
  const transferStock = (toBranchId: string, items: StockTransferItem[], notes: string): StockTransfer => {
    const toBranch = branches.find(b => b.id === toBranchId);
    if (!toBranch) throw new Error('Destination branch not found');

    const transferNumber = generateTransferNumber();
    const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
    const totalValue = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const transfer: StockTransfer = {
      id: Math.random().toString(36).substr(2, 9),
      transferNumber,
      date: `${localDate}T00:00:00.000Z`,
      fromBranchId: currentBranch.id,
      fromBranchName: currentBranch.name,
      toBranchId,
      toBranchName: toBranch.name,
      items,
      totalItems,
      totalValue,
      status: 'COMPLETED',
      notes,
    };

    // Save original state for rollback on permission errors
    const originalProducts = products;
    const originalStockHistory = stockHistory;
    const originalStockTransfers = stockTransfers;

    // Update product stock: deduct from source, add to destination
    const newStockLogs: StockMovement[] = [];
    const newProducts = products.map(p => {
      const transferItem = items.find(i => i.productId === p.id);
      if (!transferItem) return p;

      const fromStock = Math.max(0, (p.branchStock[currentBranch.id] || 0) - transferItem.quantity);
      const toStock = (p.branchStock[toBranchId] || 0) + transferItem.quantity;
      const updatedBranchStock = { ...p.branchStock, [currentBranch.id]: fromStock, [toBranchId]: toStock };
      const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

      // Log OUT from source branch
      newStockLogs.push({
        id: Math.random().toString(36).substr(2, 9),
        productId: p.id,
        productName: p.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        type: 'OUT',
        quantity: transferItem.quantity,
        reason: `Transfer OUT → ${toBranch.name} (${transferNumber})`,
        date: `${localDate}T00:00:00.000Z`,
      });

      // Log IN to destination branch
      newStockLogs.push({
        id: Math.random().toString(36).substr(2, 9),
        productId: p.id,
        productName: p.name,
        branchId: toBranchId,
        branchName: toBranch.name,
        type: 'IN',
        quantity: transferItem.quantity,
        reason: `Transfer IN ← ${currentBranch.name} (${transferNumber})`,
        date: `${localDate}T00:00:00.000Z`,
      });

      return { ...p, branchStock: updatedBranchStock, stock: newTotalStock };
    });

    setProducts(newProducts);
    setStockHistory(prev => [...newStockLogs, ...prev]);
    setStockTransfers(prev => [transfer, ...prev]);

    // Persist to Supabase with error handling and rollback on permission errors
    if (useSupabase) {
      const stockRows = items.flatMap(item => {
        const product = newProducts.find(p => p.id === item.productId);
        if (!product) return [];
        return [
          { productId: item.productId, branchId: currentBranch.id, quantity: product.branchStock[currentBranch.id] || 0 },
          { productId: item.productId, branchId: toBranchId, quantity: product.branchStock[toBranchId] || 0 },
        ];
      });

      void executeWithOfflineQueue('TRANSFER_STOCK', {
        transfer,
        stockRows,
        stockMovements: newStockLogs,
      }, async () => {
        try {
          for (const item of items) {
            const product = newProducts.find(p => p.id === item.productId);
            if (!product) continue;
            await db.upsertBranchStock(item.productId, currentBranch.id, product.branchStock[currentBranch.id] || 0);
            await db.upsertBranchStock(item.productId, toBranchId, product.branchStock[toBranchId] || 0);
          }
          for (const log of newStockLogs) {
            await db.insertStockMovement(log);
          }
          await db.insertStockTransfer(transfer);
        } catch (err) {
          // Re-throw so dbCall catches it and sets dbError
          console.error('Transfer persistence failed:', err);
          throw new Error(`Failed to save transfer ${transfer.transferNumber} to database. The transfer was created locally but not synced. Click refresh to retry.`);
        }
      }, { 
        fallback: `Transfer ${transfer.transferNumber} saved locally but failed to sync with database`,
        onNonQueueableError: () => {
          // Rollback stock changes on permission/RLS errors
          setProducts(originalProducts);
          setStockHistory(originalStockHistory);
          setStockTransfers(originalStockTransfers);
        }
      });
    }

    return transfer;
  };

  const deleteTransfer = (transferId: string) => {
    const transfer = stockTransfers.find(t => t.id === transferId);
    if (!transfer) return;

    // Revert stock changes
    const newProducts = products.map(p => {
      const transferItem = transfer.items.find(i => i.productId === p.id);
      if (!transferItem) return p;

      // Reverse the transfer: add back to from_branch, remove from to_branch
      const revertedFromStock = (p.branchStock[transfer.fromBranchId] || 0) + transferItem.quantity;
      const revertedToStock = Math.max(0, (p.branchStock[transfer.toBranchId] || 0) - transferItem.quantity);
      const updatedBranchStock = { ...p.branchStock, [transfer.fromBranchId]: revertedFromStock, [transfer.toBranchId]: revertedToStock };
      const newTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

      return { ...p, branchStock: updatedBranchStock, stock: newTotalStock };
    });

    // Remove transfer and related stock movements
    const newTransfers = stockTransfers.filter(t => t.id !== transferId);
    const newHistory = stockHistory.filter(h => !h.reason?.includes(transfer.transferNumber));

    setProducts(newProducts);
    setStockTransfers(newTransfers);
    setStockHistory(newHistory);

    // Persist deletion to Supabase
    if (useSupabase) {
      const stockRows = transfer.items.flatMap(item => {
        const product = newProducts.find(p => p.id === item.productId);
        if (!product) return [];
        return [
          { productId: item.productId, branchId: transfer.fromBranchId, quantity: product.branchStock[transfer.fromBranchId] || 0 },
          { productId: item.productId, branchId: transfer.toBranchId, quantity: product.branchStock[transfer.toBranchId] || 0 },
        ];
      });

      void executeWithOfflineQueue('DELETE_TRANSFER', { transferId, transferNumber: transfer.transferNumber, stockRows }, async () => {
        for (const row of stockRows) {
          await db.upsertBranchStock(row.productId, row.branchId, row.quantity);
        }
      }, { fallback: `Failed to delete transfer ${transfer.transferNumber}` });
    }
  };

  // ============================================================
  // CATEGORY / BRAND ACTIONS
  // ============================================================
  // ============================================================
  // OFFERS
  // ============================================================
  const saveOffer = (offer: Offer) => {
    const now = new Date().toISOString();
    const record: Offer = { ...offer, createdAt: offer.createdAt || now, updatedAt: now };
    applyOfferRecords([record]);
    void executeWithOfflineQueue(
      'UPSERT_OFFER',
      { offer: record },
      () => db.upsertOffer(record),
      { fallback: 'Failed to save offer' }
    );
  };

  const deleteOffer = (id: string) => {
    const existing = offerRecordsRef.current.find(o => o.id === id);
    if (!existing) return;
    saveOffer({ ...existing, deletedAt: new Date().toISOString() });
  };

  const addCategory = (category: string) => {
    const trimmed = category.trim();
    if (!trimmed) return;
    if (findActiveCategoryByName(categoryRecordsRef.current, trimmed)) return; // case-insensitive dedupe
    const record: CategoryRecord = { id: makeUuid(), name: trimmed, updatedAt: new Date().toISOString(), deletedAt: null };
    const updated = [...categoryRecordsRef.current, record];
    setCategoryRecords(updated);
    void saveLocalCategories(updated);
    void executeWithOfflineQueue('ADD_CATEGORY', { id: record.id, category: trimmed }, () => db.insertCategory(record.id, trimmed), { fallback: 'Failed to add category' });
  };
  const removeCategory = (category: string) => {
    const now = new Date().toISOString();
    const updated = categoryRecordsRef.current.map(c => c.name === category ? { ...c, deletedAt: now, updatedAt: now } : c);
    setCategoryRecords(updated);
    void saveLocalCategories(updated);
    void executeWithOfflineQueue('REMOVE_CATEGORY', { category }, () => db.deleteCategory(category), { fallback: 'Failed to remove category' });
  };
  const updateCategory = async (oldName: string, newName: string): Promise<void> => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;
    if (findActiveCategoryByName(categoryRecordsRef.current, trimmed)) {
      throw new Error('A category with that name already exists.');
    }
    const now = new Date().toISOString();
    const updated = categoryRecordsRef.current.map(c => c.name === oldName ? { ...c, name: trimmed, updatedAt: now } : c);
    setCategoryRecords(updated);
    await saveLocalCategories(updated);
    // Cascade to the local products/expenses cache immediately (the RPC does the same server-side)
    setProducts(prev => {
      const next = prev.map(p => p.category === oldName ? { ...p, category: trimmed } : p);
      saveCachedProducts(next, getTodayDate());
      return next;
    });
    setExpenses(prev => prev.map(e => e.category === oldName ? { ...e, category: trimmed } : e));
    void executeWithOfflineQueue('UPDATE_CATEGORY', { oldName, newName: trimmed }, () => db.updateCategory(oldName, trimmed), { fallback: 'Failed to rename category' });
  };
  const addBrand = (brand: string) => {
    const trimmed = brand.trim();
    if (!trimmed) return;
    if (findActiveBrandByName(brandRecordsRef.current, trimmed)) return; // case-insensitive dedupe
    const record: BrandRecord = { id: makeUuid(), name: trimmed, updatedAt: new Date().toISOString(), deletedAt: null };
    const updated = [...brandRecordsRef.current, record];
    setBrandRecords(updated);
    void saveLocalBrands(updated);
    void executeWithOfflineQueue('ADD_BRAND', { id: record.id, brand: trimmed }, () => db.insertBrand(record.id, trimmed), { fallback: 'Failed to add brand' });
  };
  const removeBrand = (brand: string) => {
    const now = new Date().toISOString();
    const updated = brandRecordsRef.current.map(b => b.name === brand ? { ...b, deletedAt: now, updatedAt: now } : b);
    setBrandRecords(updated);
    void saveLocalBrands(updated);
    void executeWithOfflineQueue('REMOVE_BRAND', { brand }, () => db.deleteBrand(brand), { fallback: 'Failed to remove brand' });
  };
  const updateBrand = async (oldName: string, newName: string): Promise<void> => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;
    if (findActiveBrandByName(brandRecordsRef.current, trimmed)) {
      throw new Error('A brand with that name already exists.');
    }
    const now = new Date().toISOString();
    const updated = brandRecordsRef.current.map(b => b.name === oldName ? { ...b, name: trimmed, updatedAt: now } : b);
    setBrandRecords(updated);
    await saveLocalBrands(updated);
    // Cascade to the local products cache immediately (the RPC does the same server-side)
    setProducts(prev => {
      const next = prev.map(p => p.brand === oldName ? { ...p, brand: trimmed } : p);
      saveCachedProducts(next, getTodayDate());
      return next;
    });
    void executeWithOfflineQueue('UPDATE_BRAND', { oldName, newName: trimmed }, () => db.updateBrand(oldName, trimmed), { fallback: 'Failed to rename brand' });
  };

  // ============================================================
  // SUPPLIER ACTIONS
  // ============================================================
  const refreshSuppliers = useCallback(async () => {
    if (!useSupabase) return;
    try {
      const data = await db.fetchSuppliers();
      setSuppliers(data);
      saveLocalSuppliers(data);
    } catch (err) {
      console.error('Failed to refresh suppliers', err);
    }
  }, [useSupabase]);

  // Lazy-fetched on the Suppliers page — damaged_goods is excluded from the
  // initial load, poll fallback, and realtime subscriptions (see refreshFromSupabase).
  const refreshDamagedGoods = useCallback(async () => {
    if (!useSupabase) return;
    try {
      const data = await db.fetchDamagedGoods();
      setDamagedGoods(data);
    } catch (err) {
      console.error('Failed to refresh damaged goods', err);
    }
  }, [useSupabase]);

  // Website section. Not part of loadAll / the poll / realtime (egress): fetched when the
  // Website view opens. Publishing needs a connection; it is not offline-queued because the
  // database decides the product's web group (fn_web_set_product_published).
  const refreshWebsite = useCallback(async () => {
    if (!useSupabase) return;
    try {
      const [links, orders] = await Promise.all([db.fetchWebVariantLinks(), db.fetchWebOrders()]);
      setWebVariantLinks(Object.fromEntries(links.map(l => [l.productId, l])));
      setWebOrders(orders);
      setWebStoreStatus('ready');
    } catch (err) {
      if (db.isWebStoreMissing(err)) {
        setWebStoreStatus('missing');
        return;
      }
      console.error('Failed to load website data', err);
      throw err;
    }
  }, [useSupabase]);

  const setProductOnWebsite = useCallback(async (productId: string, published: boolean) => {
    const groupId = await db.setProductOnWebsite(productId, published);
    setWebVariantLinks(prev => ({ ...prev, [productId]: { productId, groupId, isPublished: published } }));
    void db.refreshStoreCache(['catalog']);
  }, []);

  // Stock held for website orders, shown next to the shelf count in Inventory and the till. One small
  // read on start and whenever a website order changes; silent when the website tables aren't there.
  const refreshWebReserved = useCallback(async () => {
    if (!useSupabase) return;
    try {
      const rows = await db.fetchWebReservedStock();
      setWebReserved(Object.fromEntries(rows.map(r => [`${r.productId}:${r.branchId}`, r.reserved])));
    } catch (err) {
      if (!db.isWebStoreMissing(err)) console.error('Failed to load web reservations', err);
    }
  }, [useSupabase]);

  const webReservedFor = useCallback(
    (productId: string) => webReserved[`${productId}:${currentBranch.id}`] ?? 0,
    [webReserved, currentBranch.id],
  );

  const clearWebNewOrders = useCallback(() => setWebNewOrderCount(0), []);

  // New website orders ring here (only this one table is subscribed: tiny egress). Staff roles only
  // get the chime and badge; everyone's reserved counts stay current.
  useEffect(() => {
    if (!useSupabase || isLoading) return;
    void refreshWebReserved();
    const role = currentUser?.role;
    const channel = supabase
      .channel(`web-orders-${Date.now()}`)
      .on('postgres_changes', { event: 'INSERT', schema: DB_SCHEMA, table: 'web_orders' }, () => {
        void refreshWebReserved();
        if (role && role !== 'CASHIER') {
          setWebNewOrderCount(n => n + 1);
          playOrderChime();
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: DB_SCHEMA, table: 'web_orders' }, () => { void refreshWebReserved(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [useSupabase, isLoading, currentUser?.role, refreshWebReserved]);

  const addSupplier = (supplier: Supplier) => {
    setSuppliers(prev => { const next = [...prev, supplier]; saveLocalSuppliers(next); return next; });
    void executeWithOfflineQueue('ADD_SUPPLIER', { supplier }, () => db.insertSupplier(supplier), { fallback: 'Failed to add supplier' });
  };

  const updateSupplier = (id: string, updates: Partial<Supplier>) => {
    setSuppliers(prev => { const next = prev.map(s => s.id === id ? { ...s, ...updates } : s); saveLocalSuppliers(next); return next; });
    void executeWithOfflineQueue('UPDATE_SUPPLIER', { id, updates }, () => db.updateSupplier(id, updates), { fallback: 'Failed to update supplier' });
  };

  const deleteSupplier = (id: string) => {
    setSuppliers(prev => { const next = prev.filter(s => s.id !== id); saveLocalSuppliers(next); return next; });
    void executeWithOfflineQueue('DELETE_SUPPLIER', { id }, () => db.deleteSupplier(id), { fallback: 'Failed to delete supplier' });
  };

  const recordSupplierExpense = (
    transaction: SupplierTransaction,
    stockAdjustments: Array<{ productId: string; quantity: number; reason: string }>
  ) => {
    // A real UUID, so the database can recognise a repeat of this same payment (INV-10).
    if (!isUuid(transaction.id)) transaction = { ...transaction, id: makeUuid() };
    setSupplierTransactions(prev => [transaction, ...prev]);

    const aggregatedAdjustments = stockAdjustments.reduce<Record<string, { quantity: number; reason: string }>>((acc, item) => {
      if (!item.productId || item.quantity <= 0) return acc;
      const existing = acc[item.productId];
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        acc[item.productId] = { quantity: item.quantity, reason: item.reason };
      }
      return acc;
    }, {});

    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const stockRows: Array<{ productId: string; branchId: string; quantity: number }> = [];
    const stockMovements: StockMovement[] = [];

    setProducts(prev => prev.map(product => {
      const adjustment = aggregatedAdjustments[product.id];
      if (!adjustment) return product;

      const currentBranchStock = product.branchStock[currentBranch.id] || 0;
      const nextBranchStock = Math.max(0, currentBranchStock + adjustment.quantity);
      const updatedBranchStock = { ...product.branchStock, [currentBranch.id]: nextBranchStock };
      const nextTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

      stockRows.push({ productId: product.id, branchId: currentBranch.id, quantity: nextBranchStock });
      stockMovements.push({
        id: makeUuid(),
        productId: product.id,
        productName: product.name,
        branchId: currentBranch.id,
        branchName: currentBranch.name,
        type: 'IN',
        quantity: adjustment.quantity,
        reason: `${adjustment.reason} (${currentBranch.name})`,
        date: `${localDate}T00:00:00.000Z`
      });

      return {
        ...product,
        branchStock: updatedBranchStock,
        stock: nextTotalStock,
      };
    }));

    if (stockMovements.length > 0) {
      setStockHistory(prev => [...stockMovements, ...prev]);
    }

    void executeWithOfflineQueue(
      'RECORD_SUPPLIER_EXPENSE',
      { transaction, stockRows, stockMovements },
      async () => {
        await db.insertSupplierTransaction(transaction);
        await applySupplierStockLines(stockRows, stockMovements);
      },
      // Queue only when the connection fails. Queuing on every error is what turned one bad stock
      // line into 74,016 copies of a payment (INV-10).
      { fallback: 'Failed to record supplier expense' }
    );
  };

  const addSupplierTransaction = (transaction: SupplierTransaction) => {
    setSupplierTransactions(prev => [transaction, ...prev]);
    void executeWithOfflineQueue('ADD_SUPPLIER_TRANSACTION', { transaction }, () => db.insertSupplierTransaction(transaction), { fallback: 'Failed to add supplier transaction' });
  };

  const updateSupplierTransaction = (id: string, updates: Partial<SupplierTransaction>) => {
    setSupplierTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));

    // Some local/optimistic records can have temporary non-UUID ids.
    // Skip remote update for those to avoid PostgreSQL UUID format errors.
    if (!isUuid(id)) return;

    void executeWithOfflineQueue('UPDATE_SUPPLIER_TRANSACTION', { id, updates }, () => db.updateSupplierTransaction(id, updates), { fallback: 'Failed to update supplier transaction' });
  };

  const deleteSupplierTransaction = (id: string) => {
    setSupplierTransactions(prev => prev.filter(t => t.id !== id));

    // Some local/optimistic records can have temporary non-UUID ids.
    // Skip remote delete for those to avoid PostgreSQL UUID format errors.
    if (!isUuid(id)) return;

    void executeWithOfflineQueue('DELETE_SUPPLIER_TRANSACTION', { id }, () => db.deleteSupplierTransaction(id), { fallback: 'Failed to delete supplier transaction' });
  };

  // ============================================================
  // EXPENSE ACTIONS
  // ============================================================
  const addExpense = (expense: Expense) => {
    const tempId = isUuid(expense.id || '') ? expense.id : makeUuid();
    const optimisticExpense: Expense = { ...expense, id: tempId };
    setExpenses(prev => [optimisticExpense, ...prev]);

    void executeWithOfflineQueue(
      'ADD_EXPENSE',
      { expense: optimisticExpense },
      async () => {
        const inserted = await db.insertExpense(optimisticExpense);
        setExpenses(prev => prev.map(e => (e.id === tempId ? inserted : e)));
      },
      { fallback: 'Failed to add expense' }
    );
  };

  const deleteExpense = (id: string) => {
    setExpenses(prev => prev.filter(e => e.id !== id));

    // Some local/optimistic records can have temporary non-UUID ids.
    // Skip remote delete for those to avoid PostgreSQL UUID format errors.
    if (!isUuid(id)) return;

    void executeWithOfflineQueue('DELETE_EXPENSE', { id }, () => db.deleteExpense(id), { fallback: 'Failed to delete expense' });
  };

  // ============================================================
  // DAMAGED GOODS ACTIONS
  // ============================================================
  const addDamagedGood = (record: DamagedGood) => {
    const normalizedRecord: DamagedGood = {
      ...record,
      id: isUuid(record.id) ? record.id : makeUuid(),
      branchId: record.branchId || currentBranch.id,
      branchName: record.branchName || currentBranch.name,
    };
    const normalizedQty = Math.max(0, record.quantity || 0);
    const product = products.find(p => p.id === normalizedRecord.productId);
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const targetBranchId = normalizedRecord.branchId || currentBranch.id;
    const targetBranchName = normalizedRecord.branchName || currentBranch.name;

    let stockRow: { productId: string; branchId: string; quantity: number } | null = null;
    let stockMovement: StockMovement | null = null;

    if (product && normalizedQty > 0) {
      const currentBranchStock = product.branchStock[targetBranchId] || 0;
      // When recording damaged goods we should REDUCE the available stock
      const nextBranchStock = Math.max(0, currentBranchStock - normalizedQty);
      const updatedBranchStock = { ...product.branchStock, [targetBranchId]: nextBranchStock };
      const nextTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

      setProducts(prev => prev.map(p => p.id === product.id ? {
        ...p,
        branchStock: updatedBranchStock,
        stock: nextTotalStock,
      } : p));

      stockRow = { productId: product.id, branchId: targetBranchId, quantity: nextBranchStock };
      stockMovement = {
        id: Math.random().toString(36).substr(2, 9),
        productId: product.id,
        productName: product.name,
        branchId: targetBranchId,
        branchName: targetBranchName,
        type: 'OUT',
        quantity: normalizedQty,
        reason: `Damaged goods recorded (${targetBranchName})`,
        date: `${localDate}T00:00:00.000Z`
      };
      setStockHistory(prev => [stockMovement as StockMovement, ...prev]);
    }

    setDamagedGoods(prev => [normalizedRecord, ...prev]);
    void executeWithOfflineQueue(
      'ADD_DAMAGED_GOOD',
      { record: normalizedRecord, stockRow, stockMovement },
      async () => {
        await db.insertDamagedGood(normalizedRecord);
        if (stockRow) {
          await db.upsertBranchStock(stockRow.productId, stockRow.branchId, stockRow.quantity);
        }
        if (stockMovement) {
          await db.insertStockMovement(stockMovement);
        }
      },
      { fallback: 'Failed to add damaged good' }
    );
  };
  const deleteDamagedGood = (id: string) => {
    const record = damagedGoods.find(d => d.id === id);
    const product = record ? products.find(p => p.id === record.productId) : undefined;
    const normalizedQty = Math.max(0, record?.quantity || 0);
    const today = new Date();
    const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const targetBranchId = record?.branchId || currentBranch.id;
    const targetBranchName = record?.branchName || currentBranch.name;
    const shouldDeleteRemote = isUuid(id);

    let stockRow: { productId: string; branchId: string; quantity: number } | null = null;
    let stockMovement: StockMovement | null = null;

    if (product && normalizedQty > 0) {
      const currentBranchStock = product.branchStock[targetBranchId] || 0;
      // Deleting a damaged-good record should RESTORE the stock
      const nextBranchStock = currentBranchStock + normalizedQty;
      const updatedBranchStock = { ...product.branchStock, [targetBranchId]: nextBranchStock };
      const nextTotalStock = Object.values(updatedBranchStock).reduce((a: number, b: number) => a + b, 0);

      setProducts(prev => prev.map(p => p.id === product.id ? {
        ...p,
        branchStock: updatedBranchStock,
        stock: nextTotalStock,
      } : p));

      stockRow = { productId: product.id, branchId: targetBranchId, quantity: nextBranchStock };
      stockMovement = {
        id: Math.random().toString(36).substr(2, 9),
        productId: product.id,
        productName: product.name,
        branchId: targetBranchId,
        branchName: targetBranchName,
        type: 'IN',
        quantity: normalizedQty,
        reason: `Damaged goods deleted (${targetBranchName})`,
        date: `${localDate}T00:00:00.000Z`
      };
      setStockHistory(prev => [stockMovement as StockMovement, ...prev]);
    }

    setDamagedGoods(prev => prev.filter(d => d.id !== id));
    void executeWithOfflineQueue(
      'DELETE_DAMAGED_GOOD',
      { id, stockRow, stockMovement, shouldDeleteRemote },
      async () => {
        if (shouldDeleteRemote) {
          await db.deleteDamagedGood(id);
        }
        if (stockRow) {
          await db.upsertBranchStock(stockRow.productId, stockRow.branchId, stockRow.quantity);
        }
        if (stockMovement) {
          await db.insertStockMovement(stockMovement);
        }
      },
      { fallback: 'Failed to delete damaged good' }
    );
  };

  // ============================================================
  // USER ACTIONS
  // ============================================================
  const addUser = (user: User & { pin: string }) => {
    // Never cache the plaintext pin locally — only the safe fields go into
    // state/local storage. The hash comes back on the next refreshUsers().
    const { pin: _pin, ...safeUser } = user;
    setUsers(prev => {
      const next = [...prev, safeUser];
      saveLocalUsers(next);
      return next;
    });
    void executeWithOfflineQueue('ADD_USER', { user }, () => db.insertUser(user), { fallback: 'Failed to add user' });
  };
  const updateUser = (id: string, updates: Partial<User> & { pin?: string }) => {
    const { pin: _pin, ...safeUpdates } = updates;
    setUsers(prev => {
      const next = prev.map(u => u.id === id ? { ...u, ...safeUpdates } : u);
      saveLocalUsers(next);
      return next;
    });
    void executeWithOfflineQueue('UPDATE_USER', { id, updates }, () => db.updateUser(id, updates), { fallback: 'Failed to update user' });
  };
  const deleteUser = (id: string) => {
    setUsers(prev => {
      const next = prev.filter(u => u.id !== id);
      saveLocalUsers(next);
      return next;
    });
    void executeWithOfflineQueue('DELETE_USER', { id }, () => db.deleteUser(id), { fallback: 'Failed to delete user' });
  };

  const refreshUsers = async () => {
    if (!useSupabase) return;
    try {
      const fresh = await db.fetchUsers();
      setUsers(fresh);
      setLocalUsers(fresh);
    } catch (err: unknown) {
      console.error('Failed to refresh users:', err);
    }
  };

  // Verifies a PIN against the server (fn_verify_pin RPC — never downloads
  // the user list to do it) and falls back to comparing against the locally
  // cached bcrypt hash when Supabase is unreachable, preserving offline login.
  const verifyPin = useCallback(async (pin: string): Promise<User | null> => {
    if (useSupabase) {
      try {
        return await db.verifyPin(pin);
      } catch (err) {
        console.warn('PIN verification RPC unreachable, falling back to local cache:', err);
      }
    }
    const match = users.find(u => u.pinHash && bcrypt.compareSync(pin, u.pinHash));
    return match ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useSupabase, users]);

  // ============================================================
  // SETTINGS ACTIONS
  // ============================================================
  const updateSettings = (updates: Partial<AppSettings>) => {
    setSettings(prev => ({ ...prev, ...updates }));
    saveLocalSettings(updates);
    void executeWithOfflineQueue('UPDATE_SETTINGS', { updates }, () => db.updateSettings(updates), { fallback: 'Failed to update settings' });
  };

  const refreshSettings = async () => {
    if (!useSupabase) return;
    try {
      const fresh = await db.fetchSettings();
      setSettings(fresh);
      setLocalSettings(fresh);
    } catch (err: unknown) {
      console.error('Failed to refresh settings:', err);
    }
  };

  // ============================================================
  // IMPORT / EXPORT
  // ============================================================
  const exportData = () => {
    const data = {
      branches, salesHistory, customers, products, categories, brands,
      stockHistory, stockTransfers, suppliers, supplierTransactions, expenses, users, settings,
      offers: offerRecords,
    };
    return JSON.stringify(data, null, 2);
  };

  const importData = (jsonData: string): boolean => {
    try {
      const data = JSON.parse(jsonData);
      if (data.products && Array.isArray(data.products)) {
        if (data.branches) setBranches(data.branches);
        if (data.salesHistory) setSalesHistory(data.salesHistory);
        if (data.customers) setCustomers(data.customers);
        if (data.products) setProducts(data.products);
        if (data.categories) setCategoryRecords(recordsFromNames<CategoryRecord>(data.categories));
        if (data.brands) setBrandRecords(recordsFromNames<BrandRecord>(data.brands));
        if (data.stockHistory) setStockHistory(data.stockHistory);
        if (data.suppliers) setSuppliers(data.suppliers);
        if (data.supplierTransactions) setSupplierTransactions(data.supplierTransactions);
        if (data.expenses) setExpenses(data.expenses);
        if (data.users) setUsers(data.users);
        if (data.settings) setSettings(data.settings);
        if (Array.isArray(data.offers)) applyOfferRecords(data.offers as Offer[]);
        return true;
      }
      return false;
    } catch (e) {
      console.error("Import failed", e);
      return false;
    }
  };

  const removeOfflineItem = (id: string) => {
    setOfflineQueue(prev => prev.filter(item => item.id !== id));
  };

  const retryOfflineItem = async (id: string): Promise<boolean> => {
    const item = offlineQueue.find(entry => entry.id === id);
    if (!item || !useSupabase) return false;

    setOfflineQueue(prev => prev.map(entry => entry.id === id ? { ...entry, status: 'SYNCING' } : entry));
    try {
      await runOfflineOperation(item);
      setOfflineQueue(prev => prev.filter(entry => entry.id !== id));
      setOfflinePopup({
        id,
        operation: item.operation,
        title: 'Synced',
        message: `${operationLabel(item.operation)} synced successfully.`,
        variant: 'synced',
      });
      setLastSyncTime(new Date());
      return true;
    } catch (err) {
      const message = extractDbErrorMessage(err, 'Sync failed');
      setOfflineQueue(prev => prev.map(entry => entry.id === id ? {
        ...entry,
        status: 'FAILED',
        retryCount: entry.retryCount + 1,
        errorMessage: message,
      } : entry));
      return false;
    }
  };

  // `manual` (the Sync button) also retries items that gave up on their own after MAX_AUTO_RETRIES.
  const syncOfflineQueue = async (manual = false): Promise<void> => {
    if (!useSupabase || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncingOfflineQueue(true);
    try {
      const pending = [...offlineQueue]
        .filter(item => manual ? (item.status === 'PENDING' || item.status === 'FAILED') : isAutoRetryable(item))
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      let allSucceeded = true;

      for (const item of pending) {
        // eslint-disable-next-line no-await-in-loop
        const result = await retryOfflineItem(item.id);
        allSucceeded = allSucceeded && result;
      }

      if (allSucceeded && pending.length > 0) {
        await refreshFromSupabase();
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncingOfflineQueue(false);
    }
  };
  syncOfflineQueueRef.current = syncOfflineQueue;

  const dismissOfflinePopup = () => setOfflinePopup(null);

  // Automatic sync. It must NOT depend on `isSyncingOfflineQueue`: that flips back to false after
  // every pass, which re-ran the effect straight away and made a failing item loop forever (INV-10).
  // It runs when something to send appears or the connection comes back, then once a minute, and an
  // item stops being retried automatically after MAX_AUTO_RETRIES failures.
  const autoRetryableCount = offlineQueue.filter(isAutoRetryable).length;
  useEffect(() => {
    if (!useSupabase || autoRetryableCount === 0 || !isCloudConnected || !networkOnline) return;
    void syncOfflineQueueRef.current(false);
    const timer = setInterval(() => { void syncOfflineQueueRef.current(false); }, 60_000);
    return () => clearInterval(timer);
  }, [useSupabase, autoRetryableCount, isCloudConnected, networkOnline]);

  const syncData = async (): Promise<{ success: boolean; productCount?: number; error?: string }> => {
    return await refreshFromSupabase();
  };

  const dismissDbError = () => setDbError(null);

  // Manually refresh transfers from Supabase
  const refreshTransfers = async () => {
    if (!useSupabase) return;
    try {
      const transfers = await db.fetchStockTransfers();
      setStockTransfers(transfers);
      dismissDbError();
    } catch (err: unknown) {
      console.error('Failed to refresh transfers:', err);
      setDbError(extractDbErrorMessage(err, 'Failed to refresh transfer history'));
    }
  };

  const setView = (view: ViewState) => setCurrentView(view);

  const login = (user: User) => {
    setCurrentUser(user);
    // Set user's branch if they have one assigned
    if (user.branchId) {
      const userBranch = branches.find(b => b.id === user.branchId);
      if (userBranch) setCurrentBranch(userBranch);
    }
  };

  const logout = () => {
    setCurrentUser(null);
    setCurrentView('DASHBOARD');
    clearCart();
  };

  return (
    <StoreContext.Provider value={{
      products, customers, cart, salesHistory, stockHistory, stockTransfers, exchangeHistory, categories, brands, branches, suppliers, supplierTransactions, expenses, damagedGoods, users, settings,
      smsCampaigns, smsProgress,
      currentBranch, assignedBranchId, assignedBranchLoaded, currentUser, currentView, isLoading, dbError, offlineQueue, offlinePopup, lastSyncTime, isCloudConnected, realtimeStatus,
      setBranch, setAssignedBranch, addBranch, updateBranch,
      addProduct, updateProduct, deleteProduct, getProductSalesUsage,
      addCustomer, updateCustomer, deleteCustomer, loadCustomers, refreshCustomers,
      loadSmsCampaigns, refreshSmsCampaigns, loadSmsMessages, sendSmsCampaign, cancelSmsCampaign, retrySmsCampaign, deleteSmsCampaign, getSmsSenderVerification, verifySmsSender,
      addToCart, removeFromCart, updateCartItemDiscount, updateCartQuantity, clearCart,
      completeSale, updateSale, deleteSale, refreshSalesHistory, completeExchange, loadExchangesForPeriod, refreshRecentExchanges, exchangeRefreshCooldownUntil, adjustStock, transferStock, deleteTransfer, refreshTransfers,
      addCategory, removeCategory, updateCategory, addBrand, removeBrand, updateBrand,
      offers, saveOffer, deleteOffer,
      webStoreStatus, webVariantLinks, webOrders, refreshWebsite, setProductOnWebsite, webReservedFor, webNewOrderCount, clearWebNewOrders,
      refreshSuppliers, refreshDamagedGoods, addSupplier, updateSupplier, deleteSupplier, recordSupplierExpense, addSupplierTransaction, updateSupplierTransaction, deleteSupplierTransaction,
      addExpense, deleteExpense,
      addDamagedGood, deleteDamagedGood,
      addUser, updateUser, deleteUser, refreshUsers, verifyPin,
      updateSettings, refreshSettings, exportData, importData,
      syncData, syncOfflineQueue, retryOfflineItem, removeOfflineItem, dismissOfflinePopup, dismissDbError,
      login, logout, setView
    }}>
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (context === undefined) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};