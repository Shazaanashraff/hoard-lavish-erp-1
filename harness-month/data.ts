// Sample data only (made-up names and amounts). Nothing here comes from the shop.
import type { CartItem, ExchangeRecord, Expense, SalesRecord } from '../types';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];

export const BRANCH = { id: 'b1', name: 'Ethul Kotte', address: '', phone: '' } as any;
const P = [
  { id: 'p1', name: 'Linen Relax Pant', price: 4990, costPrice: 2100, category: 'Pants', size: '32', color: 'Beige' },
  { id: 'p2', name: 'Cotton Chino', price: 3990, costPrice: 1700, category: 'Pants', size: '34', color: 'Navy' },
  { id: 'p3', name: 'Linen Shirt', price: 3490, costPrice: 1500, category: 'Shirts', size: 'M', color: 'White' },
  { id: 'p4', name: 'Cargo Pant', price: 4490, costPrice: 1900, category: 'Pants', size: '32', color: 'Olive' },
  { id: 'p5', name: 'Leather Belt', price: 1990, costPrice: 700, category: 'Accessories', size: '', color: 'Brown' },
];
export const PRODUCTS = P.map(p => ({ ...p, brand: 'HL', stock: 40, branchStock: { b1: 40 }, minStockLevel: 5, sku: p.id.toUpperCase(), description: '' }));
const pad = (n: number) => String(n).padStart(2, '0');
const today = new Date();
const ym = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const THIS_MONTH = ym(today);
export const LAST_MONTH = ym(new Date(today.getFullYear(), today.getMonth() - 1, 1));

const line = (p: typeof PRODUCTS[number], q: number, disc = 0, offer = 0): CartItem => ({ ...(p as any), quantity: q, discount: disc, offerDiscount: offer || undefined, offerId: offer ? 'o1' : undefined });

export const sales: SalesRecord[] = [];
let inv = 4100;
function addSale(date: string, items: CartItem[], billDisc: number, method: SalesRecord['paymentMethod'], cust?: string) {
  const subtotal = items.reduce((a, i) => a + i.price * i.quantity, 0);
  const itemDisc = items.reduce((a, i) => a + (i.discount || 0) * i.quantity, 0);
  const offer = items.reduce((a, i) => a + (i.offerDiscount || 0), 0);
  const total = subtotal - offer - itemDisc - billDisc;
  sales.push({
    id: `s${inv}`, invoiceNumber: `INV-${inv++}`, date, items, subtotal, discount: itemDisc + billDisc, offerDiscount: offer,
    appliedOffers: offer ? [{ offerId: 'o1', name: 'Buy 2 Get 3', units: 5, freeUnits: 3, discount: offer } as any] : [],
    tax: 0, totalAmount: total, totalCost: items.reduce((a, i) => a + i.costPrice * i.quantity, 0), paymentMethod: method,
    cashAmount: method === 'Cash' ? total : 0, cardAmount: method === 'Cash' ? 0 : total,
    customerId: cust, customerName: cust ? 'Walk-in customer' : undefined, branchId: 'b1', branchName: 'Ethul Kotte',
  });
}
// Two months of bills.
for (const [m, n] of [[LAST_MONTH, 46], [THIS_MONTH, 58]] as const) {
  const [y, mo] = m.split('-').map(Number);
  const days = m === THIS_MONTH ? today.getDate() : new Date(y, mo, 0).getDate();
  for (let i = 0; i < n; i++) {
    const d = 1 + Math.floor(rnd() * days);
    const date = `${m}-${pad(d)}T${pad(10 + Math.floor(rnd() * 10))}:${pad(Math.floor(rnd() * 60))}:00.000`;
    const r = rnd();
    if (r < 0.3) { const p = pick(PRODUCTS.slice(0, 4)); addSale(date, [line(p, 5, 0, p.price * 3)], 0, pick(['Card', 'Cash', 'COD'])); }
    else if (r < 0.6) addSale(date, [line(pick(PRODUCTS), 1 + Math.floor(rnd() * 2), 300)], 0, pick(['Card', 'Cash']));
    else addSale(date, [line(pick(PRODUCTS), 1), line(pick(PRODUCTS), 1)], 500, pick(['Card', 'Cash', 'PayHere']));
  }
}
// Today's bills for the editable list.
const t = `${THIS_MONTH}-${pad(today.getDate())}`;
addSale(`${t}T10:12:00.000`, [line(PRODUCTS[0], 2, 200), line(PRODUCTS[4], 1)], 500, 'Card', 'c1');
addSale(`${t}T11:40:00.000`, [line(PRODUCTS[1], 5, 0, PRODUCTS[1].price * 3)], 0, 'Cash');
addSale(`${t}T12:05:00.000`, [line(PRODUCTS[2], 1)], 0, 'Card');
sales.sort((a, b) => b.date.localeCompare(a.date));

export const exchanges: ExchangeRecord[] = [
  { id: 'e1', exchangeNumber: 'EX-1001', date: `${THIS_MONTH}-03T00:00:00.000`, originalInvoiceNumber: 'INV-4170', returnedItems: [{ ...(PRODUCTS[0] as any), quantity: 1, lineEffectiveTotal: 4690 }], newItems: [{ ...(PRODUCTS[1] as any), quantity: 1, lineEffectiveTotal: 3990 }], returnedTotal: 4690, newTotal: 3990, difference: -700, paymentMethod: 'Cash', refundMethod: 'Cash', settlementType: 'STORE_REFUND', branchId: 'b1', branchName: 'Ethul Kotte', description: 'Size change' },
  { id: 'e2', exchangeNumber: 'EX-1002', date: `${LAST_MONTH}-20T00:00:00.000`, originalInvoiceNumber: 'INV-4120', returnedItems: [{ ...(PRODUCTS[2] as any), quantity: 1, lineEffectiveTotal: 3490 }], newItems: [], returnedTotal: 3490, newTotal: 0, difference: -3490, paymentMethod: 'Cash', refundMethod: 'Cash', settlementType: 'STORE_REFUND', branchId: 'b1', branchName: 'Ethul Kotte', description: 'Return' },
] as any;

const cats = ['Rent', 'Salaries', 'Utilities', 'Transport', 'Packaging', 'Marketing'];
export const expenses: Expense[] = [];
for (let i = 0; i < 12; i++) {
  const d = new Date(today.getFullYear(), today.getMonth() - Math.floor(i / 4), 2 + (i % 4) * 6);
  expenses.push({ id: `x${i}`, description: `${cats[i % cats.length]} payment`, amount: [85000, 120000, 14500, 6200, 9800, 22000][i % 6], category: cats[i % cats.length], date: `${ym(d)}-${pad(d.getDate())}T00:00:00.000Z`, branchId: 'b1', branchName: 'Ethul Kotte', paymentMethod: 'Cash' } as Expense);
}
