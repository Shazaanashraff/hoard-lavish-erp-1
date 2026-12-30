// In-memory stand-in for services/supabaseService and services/db/expenses (sample data only).
import { sales, expenses, exchanges } from './data';
const wait = (ms = 120) => new Promise(r => setTimeout(r, ms));
const inRange = (d: string, from?: string, to?: string) => (!from || d >= from) && (!to || d <= to);
export async function fetchSales(o: any = {}) { await wait(); return sales.filter(s => inRange(s.date, o.dateFrom, o.dateTo) && (!o.branchId || s.branchId === o.branchId)).slice(o.offset ?? 0, (o.offset ?? 0) + (o.limit ?? 50)).map(s => JSON.parse(JSON.stringify(s))); }
export async function fetchSalesSummary(o: any = {}) { await wait(); return sales.filter(s => inRange(s.date, o.dateFrom, o.dateTo) && (!o.branchId || s.branchId === o.branchId)).map(s => ({ ...s, items: s.items.map(i => ({ quantity: i.quantity })) })); }
export async function fetchSalesForTopPerformers(o: any = {}) { await wait(); return sales.filter(s => inRange(s.date, o.dateFrom, o.dateTo)).map(s => ({ id: s.id, totalAmount: s.totalAmount, items: s.items.map(i => ({ id: i.id, name: i.name, price: i.price, quantity: i.quantity, discount: i.discount || 0, offerDiscount: i.offerDiscount || 0 })) })); }
export async function fetchStockMovements() { await wait(); return []; }
export async function fetchExpenses(o: any = {}) { await wait(); return expenses.filter(e => inRange(e.date, o.dateFrom, o.dateTo)); }
export async function fetchExchanges() { await wait(); return exchanges; }
