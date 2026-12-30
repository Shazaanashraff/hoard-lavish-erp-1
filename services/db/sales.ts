import { supabase } from '../supabaseClient';
import type { SalesRecord, ExchangeRecord, AppliedOffer } from '../../types';
import { asUuidOrNull, fetchAllPages, PAGE_SIZE } from './shared';

const saleItemsPayload = (sale: SalesRecord) => sale.items.map(item => ({
    product_id: item.id,
    product_name: item.name,
    quantity: item.quantity,
    price: item.price,
    cost_price: item.costPrice,
    discount: item.discount ?? 0,
    sku: item.sku ?? '',
    size: item.size ?? '',
    color: item.color ?? '',
    barcode: item.barcode ?? '',
    barcode2: item.barcode2 ?? '',
    offer_discount: item.offerDiscount ?? 0,
    offer_id: item.offerId ?? '',
}));

/**
 * Save an edited bill in place (migration 027 `fn_update_sale`): same id, invoice
 * number and date; new lines, discount, payment method, customer. Stock moves only
 * by the net change; loyalty moves from the old total to the new one.
 */
export async function updateSaleRPC(sale: SalesRecord): Promise<void> {
    const { error } = await supabase.rpc('fn_update_sale', {
        p_sale_id: sale.id,
        p_subtotal: sale.subtotal,
        p_discount: sale.discount,
        p_tax: sale.tax,
        p_total_amount: sale.totalAmount,
        p_total_cost: sale.totalCost,
        p_payment_method: sale.paymentMethod,
        p_customer_id: asUuidOrNull(sale.customerId),
        p_customer_name: sale.customerName ?? null,
        p_items: saleItemsPayload(sale).map((i, n) => ({
            ...i,
            product_id: sale.items[n].unlinked ? '' : (asUuidOrNull(i.product_id) ?? ''),
        })),
        p_cash_amount: sale.paymentMethod === 'Cash+Card' ? (sale.cashAmount ?? 0) : null,
        p_card_amount: sale.paymentMethod === 'Cash+Card' ? (sale.cardAmount ?? 0) : null,
    });
    if (!error) return;
    if (/Could not find the function \w+\.fn_update_sale/.test(String(error.message ?? ''))) {
        throw new Error('Editing bills needs a database update. Apply migration 027_update_sale.sql in Supabase, then retry.');
    }
    throw error;
}

export async function completeSaleRPC(sale: SalesRecord): Promise<string> {
    const payloadWithSplit = {
        p_invoice_number: sale.invoiceNumber,
        p_date: sale.date,
        p_subtotal: sale.subtotal,
        p_discount: sale.discount,
        p_tax: sale.tax,
        p_total_amount: sale.totalAmount,
        p_total_cost: sale.totalCost,
        p_payment_method: sale.paymentMethod,
        p_customer_id: asUuidOrNull(sale.customerId),
        p_customer_name: sale.customerName ?? null,
        p_branch_id: sale.branchId,
        p_branch_name: sale.branchName,
        p_cash_amount: sale.cashAmount ?? null,
        p_card_amount: sale.cardAmount ?? null,
        p_items: saleItemsPayload(sale),
        p_offer_discount: sale.offerDiscount ?? 0,
        p_applied_offers: sale.appliedOffers ?? [],
    };

    const isMissingSignature = (err: any) =>
        /Could not find the function \w+\.fn_complete_sale/.test(String(err?.message ?? ''));

    const first = await supabase.rpc('fn_complete_sale', payloadWithSplit);
    if (!first.error) return first.data as string;
    if (!isMissingSignature(first.error)) throw first.error;

    // Pre-021 server (no offer params). A sale WITH offers must not be saved
    // without them — the discount would silently vanish from the books.
    if ((sale.offerDiscount ?? 0) > 0) {
        throw new Error('Database is outdated for offers. Apply migration 021_offers.sql in Supabase, then retry.');
    }
    const { p_offer_discount, p_applied_offers, ...pre021Payload } = payloadWithSplit;
    const pre021 = {
        ...pre021Payload,
        p_items: pre021Payload.p_items.map(({ offer_discount, offer_id, ...rest }) => rest),
    };
    const second = await supabase.rpc('fn_complete_sale', pre021);
    if (!second.error) return second.data as string;
    if (!isMissingSignature(second.error)) throw second.error;

    // Pre-008 server (no Cash+Card split params).
    if (sale.paymentMethod === 'Cash+Card') {
        throw new Error('Database is outdated for Cash+Card checkout. Apply migration 008_cash_card_split_payments.sql in Supabase, then retry.');
    }
    const { p_cash_amount, p_card_amount, ...legacyPayload } = pre021;
    const { data: legacyData, error: legacyError } = await supabase.rpc('fn_complete_sale', legacyPayload);
    if (legacyError) throw legacyError;
    return legacyData as string;
}

export async function voidSaleRPC(saleId: string): Promise<void> {
    const { error } = await supabase.rpc('fn_void_sale', { p_sale_id: saleId });
    if (!error) return;

    const message = String(error.message ?? '');
    if (/Could not find the function \w+\.fn_void_sale/.test(message)) {
        throw new Error('Database is outdated for sale voiding. Apply migration 009_void_sale.sql in Supabase, then retry.');
    }

    throw error;
}

export const mapSale = (r: any): SalesRecord => ({
    id: r.id,
    invoiceNumber: r.invoice_number,
    date: r.date,
    items: (r.sale_items ?? r.items ?? []).map((si: any) => ({
        id: (si.product_id || si.id) as string,
        name: (si.product_name || si.name || si.products?.name) as string,
        quantity: si.quantity as number,
        price: Number(si.price),
        costPrice: Number(si.cost_price || si.costPrice),
        discount: Number(si.discount ?? 0),
        offerDiscount: Number(si.offer_discount ?? si.offerDiscount ?? 0),
        offerId: si.offer_id ?? si.offerId ?? undefined,
        ...(si.sale_id && !si.product_id ? { unlinked: true } : {}),
        category: '',
        brand: '',
        stock: 0,
        branchStock: {},
        minStockLevel: 0,
        sku: si.sku || si.products?.sku || '',
        size: si.size || si.products?.size || '',
        color: si.color || si.products?.color || '',
        barcode: si.barcode || si.products?.barcode || '',
        barcode2: si.barcode2 || si.products?.barcode2 || '',
        description: '',
    })),
    subtotal: Number(r.subtotal),
    discount: Number(r.discount),
    offerDiscount: Number(r.offer_discount ?? r.offerDiscount ?? 0),
    appliedOffers: Array.isArray(r.applied_offers) ? r.applied_offers : (r.appliedOffers ?? []),
    tax: Number(r.tax),
    totalAmount: Number(r.total_amount),
    totalCost: Number(r.total_cost),
    paymentMethod: r.payment_method,
    cashAmount: r.cash_amount != null ? Number(r.cash_amount) : undefined,
    cardAmount: r.card_amount != null ? Number(r.card_amount) : undefined,
    customerId: r.customer_id ?? undefined,
    customerName: r.customer_name ?? undefined,
    branchId: r.branch_id,
    branchName: r.branch_name,
});

export interface FetchSalesOptions {
    branchId?: string;
    dateFrom?: string;
    dateTo?: string;
    paymentMethod?: string;
    limit?: number;
    offset?: number;
    customerId?: string;
    search?: string;
}

export async function fetchSales(options: FetchSalesOptions = {}): Promise<SalesRecord[]> {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    const build = (from: number, to: number) => {
        let query = supabase
            .from('sales')
            .select('*, sale_items(*, products(id, name, sku, size, color, barcode, barcode2))')
            .order('date', { ascending: false })
            .order('id', { ascending: false })
            .range(offset + from, offset + to);
        if (options.branchId) query = query.eq('branch_id', options.branchId);
        if (options.dateFrom) query = query.gte('date', options.dateFrom);
        if (options.dateTo) query = query.lte('date', options.dateTo);
        if (options.paymentMethod) query = query.eq('payment_method', options.paymentMethod);
        if (options.customerId) query = query.eq('customer_id', options.customerId);
        if (options.search) {
            const s = options.search.replace(/'/g, "''");
            query = query.or(`invoice_number.ilike.%${s}%,customer_name.ilike.%${s}%`);
        }
        return query;
    };
    // More than 1000 rows (e.g. Items Sold, Accounting) needs several requests: the
    // server silently stops at 1000 per request.
    const data = limit > PAGE_SIZE
        ? await fetchAllPages<any>(build, limit)
        : await (async () => { const r = await build(0, limit - 1); if (r.error) throw r.error; return r.data ?? []; })();
    return data.map(mapSale);
}

const mapExchangeItem = (i: any) => ({
    id: (i.product_id || i.id) as string,
    name: i.product_name as string,
    sku: i.sku || '',
    quantity: Number(i.quantity),
    price: Number(i.price ?? 0),
    costPrice: Number(i.cost_price ?? 0),
    discount: Number(i.unit_item_discount ?? 0),
    size: i.size ?? '',
    color: i.color ?? '',
    category: '',
    brand: '',
    stock: 0,
    branchStock: {},
    minStockLevel: 0,
    description: '',
    sourceType: i.source_type ?? undefined,
    sourceSaleId: i.source_sale_id ?? undefined,
    sourceInvoiceNumber: i.source_invoice_number ?? undefined,
    sourceSaleItemIndex: i.source_sale_item_index ?? undefined,
    sourceLineKey: i.source_line_key ?? undefined,
    originalQuantity: i.original_quantity ?? undefined,
    manualReturnUnitPrice: i.manual_return_unit_price != null ? Number(i.manual_return_unit_price) : undefined,
    unitItemDiscount: Number(i.unit_item_discount ?? 0),
    unitBillDiscountShare: Number(i.unit_bill_discount_share ?? 0),
    unitOfferDiscount: Number(i.unit_offer_discount ?? 0),
    effectiveUnitPrice: Number(i.effective_unit_price ?? 0),
    lineEffectiveTotal: Number(i.line_effective_total ?? 0),
});

export const mapExchange = (r: any): ExchangeRecord => {
    const items = r.exchange_items ?? [];
    return {
        id: r.id,
        exchangeNumber: r.exchange_number,
        date: r.date,
        originalSaleId: r.original_sale_id ?? undefined,
        originalInvoiceNumber: r.original_invoice_number ?? undefined,
        returnedItems: items.filter((i: any) => i.item_type === 'RETURN').map(mapExchangeItem),
        newItems: items.filter((i: any) => i.item_type === 'NEW').map(mapExchangeItem),
        returnedTotal: Number(r.returned_total ?? 0),
        newTotal: Number(r.new_total ?? 0),
        difference: Number(r.difference ?? 0),
        paymentMethod: r.payment_method,
        refundMethod: r.refund_method ?? undefined,
        settlementType: r.settlement_type ?? undefined,
        exchangeBillDiscount: Number(r.exchange_bill_discount ?? 0),
        customerId: r.customer_id ?? undefined,
        customerName: r.customer_name ?? undefined,
        branchId: r.branch_id,
        branchName: r.branch_name,
        description: r.description ?? '',
    };
};

export interface FetchExchangesOptions {
    branchId?: string;
    dateFrom?: string;
    dateTo?: string;
    originalSaleId?: string;
}

export async function fetchExchanges(options: FetchExchangesOptions = {}): Promise<ExchangeRecord[]> {
    const data = await fetchAllPages<any>((from, to) => {
        let query = supabase
            .from('exchanges')
            .select('*, exchange_items(*)')
            .order('date', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to);
        if (options.branchId) query = query.eq('branch_id', options.branchId);
        if (options.dateFrom) query = query.gte('date', options.dateFrom);
        if (options.dateTo) query = query.lte('date', options.dateTo);
        if (options.originalSaleId) query = query.eq('original_sale_id', options.originalSaleId);
        return query;
    });
    return data.map(mapExchange);
}

export async function insertExchange(exchange: ExchangeRecord): Promise<string> {
    const { data, error } = await supabase.from('exchanges').insert({
        exchange_number: exchange.exchangeNumber,
        date: exchange.date,
        original_sale_id: asUuidOrNull(exchange.originalSaleId),
        original_invoice_number: exchange.originalInvoiceNumber ?? null,
        returned_total: exchange.returnedTotal,
        new_total: exchange.newTotal,
        difference: exchange.difference,
        payment_method: exchange.paymentMethod,
        refund_method: exchange.refundMethod ?? null,
        settlement_type: exchange.settlementType ?? null,
        exchange_bill_discount: exchange.exchangeBillDiscount ?? 0,
        customer_id: asUuidOrNull(exchange.customerId),
        customer_name: exchange.customerName ?? null,
        branch_id: exchange.branchId,
        branch_name: exchange.branchName,
        description: exchange.description ?? '',
    }).select('id').single();
    if (error) throw error;

    const exchangeId = data.id as string;
    const itemRows = [
        ...exchange.returnedItems.map(item => ({ item_type: 'RETURN', item })),
        ...exchange.newItems.map(item => ({ item_type: 'NEW', item })),
    ].map(({ item_type, item }) => ({
        exchange_id: exchangeId,
        item_type,
        product_id: asUuidOrNull(item.id),
        product_name: item.name,
        sku: item.sku ?? '',
        size: item.size ?? '',
        color: item.color ?? '',
        quantity: item.quantity,
        price: item.price,
        cost_price: item.costPrice ?? 0,
        unit_item_discount: item.unitItemDiscount ?? item.discount ?? 0,
        unit_bill_discount_share: item.unitBillDiscountShare ?? 0,
        effective_unit_price: item.effectiveUnitPrice ?? Math.max(0, item.price - (item.unitItemDiscount ?? item.discount ?? 0) - (item.unitBillDiscountShare ?? 0)),
        line_effective_total: item.lineEffectiveTotal ?? 0,
        source_type: item.sourceType ?? null,
        source_sale_id: asUuidOrNull(item.sourceSaleId),
        source_invoice_number: item.sourceInvoiceNumber ?? null,
        source_sale_item_index: item.sourceSaleItemIndex ?? null,
        source_line_key: item.sourceLineKey ?? null,
        original_quantity: item.originalQuantity ?? null,
        manual_return_unit_price: item.manualReturnUnitPrice ?? null,
        // Only sent when set, so exchanges without offers still save on a pre-021 database.
        ...(item.unitOfferDiscount ? { unit_offer_discount: item.unitOfferDiscount } : {}),
    }));

    if (itemRows.length > 0) {
        const { error: itemsError } = await supabase.from('exchange_items').insert(itemRows);
        if (itemsError) throw itemsError;
    }

    return exchangeId;
}

export interface SalesDailyTotal {
    date: string;        // YYYY-MM-DD
    branchId: string;
    sumAmount: number;
    sumCost: number;
    txCount: number;
}

export interface FetchSalesDailyTotalsOptions {
    branchId?: string;   // omitted/undefined → all branches grouped by branch
    dateFrom: string;
    dateTo: string;
}

export async function fetchSalesDailyTotals(
    options: FetchSalesDailyTotalsOptions
): Promise<SalesDailyTotal[]> {
    const { data, error } = await supabase.rpc('fn_sales_daily_totals', {
        p_branch_id: options.branchId ?? null,
        p_date_from: options.dateFrom,
        p_date_to: options.dateTo,
    });
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
        date: r.date,
        branchId: r.branch_id,
        sumAmount: Number(r.sum_amount),
        sumCost: Number(r.sum_cost),
        txCount: Number(r.tx_count),
    }));
}

export async function fetchSalesForTopPerformers(options: {
    branchId?: string;
    dateFrom?: string;
    dateTo?: string;
} = {}): Promise<{ id: string; totalAmount: number; items: { id: string; name: string; price: number; quantity: number; discount: number; offerDiscount: number }[] }[]> {
    const run = (itemCols: string) => fetchAllPages<any>((from, to) => {
        let query = supabase
            .from('sales')
            .select(`id, total_amount, sale_items(${itemCols})`)
            .order('date', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to);
        if (options.branchId) query = query.eq('branch_id', options.branchId);
        if (options.dateFrom) query = query.gte('date', options.dateFrom);
        if (options.dateTo) query = query.lte('date', options.dateTo);
        return query;
    });
    let data: any[];
    try {
        data = await run('product_id, product_name, price, quantity, discount, offer_discount');
    } catch (error) {
        // Pre-021 database: no offer_discount column yet.
        if (!isMissingOfferColumn(error)) throw error;
        data = await run('product_id, product_name, price, quantity, discount');
    }
    return data.map((r: any) => ({
        id: r.id,
        totalAmount: Number(r.total_amount),
        items: (r.sale_items ?? []).map((si: any) => ({
            id: si.product_id as string,
            name: si.product_name as string,
            price: Number(si.price),
            quantity: Number(si.quantity),
            discount: Number(si.discount ?? 0),
            offerDiscount: Number(si.offer_discount ?? 0),
        })),
    }));
}

/** True when a select failed only because migration 021's offer columns don't exist yet. */
const isMissingOfferColumn = (error: any): boolean => {
    const msg = String(error?.message ?? '');
    return /offer_discount|applied_offers/.test(msg) && /does not exist|Could not find/i.test(msg);
};

export interface FetchSalesSummaryOptions {
    branchId?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    /** Include payment_method, cash_amount, card_amount, offers and sale_items(quantity) for reporting */
    extended?: boolean;
}

export async function fetchSalesSummary(options: FetchSalesSummaryOptions = {}): Promise<(Pick<SalesRecord, 'id' | 'invoiceNumber' | 'date' | 'branchId' | 'totalAmount' | 'totalCost' | 'customerName'> & { subtotal?: number; discount?: number; paymentMethod?: string; cashAmount?: number; cardAmount?: number; offerDiscount?: number; appliedOffers?: AppliedOffer[]; items?: { quantity: number }[] })[]> {
    const base = 'id, invoice_number, date, branch_id, total_amount, total_cost, customer_name';
    const extendedCols = `${base}, subtotal, discount, payment_method, cash_amount, card_amount, sale_items(quantity)`;
    // Every page, not just the first 1000 rows (the server's cap per request), so a
    // month or "all time" adds up to the real total.
    const run = (selectCols: string) => fetchAllPages<any>((from, to) => {
        let query = supabase
            .from('sales')
            .select(selectCols)
            .order('date', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to);
        if (options.branchId) query = query.eq('branch_id', options.branchId);
        if (options.dateFrom) query = query.gte('date', options.dateFrom);
        if (options.dateTo) query = query.lte('date', options.dateTo);
        return query;
    }, options.limit);
    let data: any[];
    try {
        data = await run(options.extended ? `${extendedCols}, offer_discount, applied_offers` : base);
    } catch (error) {
        // Pre-021 database: report without the offer columns rather than failing.
        if (!(options.extended && isMissingOfferColumn(error))) throw error;
        data = await run(extendedCols);
    }
    return data.map((r: any) => ({
        id: r.id,
        invoiceNumber: r.invoice_number,
        date: r.date,
        branchId: r.branch_id,
        totalAmount: Number(r.total_amount),
        totalCost: Number(r.total_cost),
        customerName: r.customer_name ?? undefined,
        ...(options.extended ? {
            subtotal: Number(r.subtotal ?? 0),
            discount: Number(r.discount ?? 0),
            paymentMethod: r.payment_method,
            cashAmount: r.cash_amount != null ? Number(r.cash_amount) : undefined,
            cardAmount: r.card_amount != null ? Number(r.card_amount) : undefined,
            offerDiscount: Number(r.offer_discount ?? 0),
            appliedOffers: Array.isArray(r.applied_offers) ? r.applied_offers : [],
            items: (r.sale_items ?? []).map((si: any) => ({ quantity: Number(si.quantity) })),
        } : {}),
    }));
}
