type LeanSaleForStats = {
  totalAmount: number;
  // discount = manual per-unit discount; offerDiscount = offer savings on the whole line.
  items: { id: string; name: string; price: number; quantity: number; discount?: number; offerDiscount?: number }[];
};

// What the line actually earned before the bill-level discount: list − manual − offer.
// Weighting by this (not gross) stops a "free" offer unit taking revenue credit
// from the units that were actually paid for.
const netLineValue = (item: LeanSaleForStats['items'][number]): number =>
  Math.max(0, item.price * item.quantity - (item.discount ?? 0) * item.quantity - (item.offerDiscount ?? 0));

export type ProductRevenueStat = {
  name: string;
  revenue: number;
  quantity: number;
};

export const buildProductRevenueStats = (sales: LeanSaleForStats[]): Map<string, ProductRevenueStat> => {
  const stats = new Map<string, ProductRevenueStat>();

  sales.forEach(sale => {
    if (!sale.items.length) return;

    const grossItemTotal = sale.items.reduce((sum, item) => sum + netLineValue(item), 0);
    const fallbackShare = 1 / sale.items.length;

    sale.items.forEach(item => {
      const current = stats.get(item.id) || { name: item.name, revenue: 0, quantity: 0 };
      const itemGross = netLineValue(item);
      const share = grossItemTotal > 0 ? itemGross / grossItemTotal : fallbackShare;
      const allocatedRevenue = sale.totalAmount * share;

      stats.set(item.id, {
        name: item.name,
        revenue: current.revenue + allocatedRevenue,
        quantity: current.quantity + item.quantity,
      });
    });
  });

  return stats;
};

export const getTopRevenueAndQuantityProducts = (sales: LeanSaleForStats[]) => {
  const stats = buildProductRevenueStats(sales);

  let bestRev = { name: 'No Sales Yet', value: 0 };
  let bestQty = { name: 'No Sales Yet', value: 0 };

  stats.forEach(val => {
    if (val.revenue > bestRev.value) bestRev = { name: val.name, value: val.revenue };
    if (val.quantity > bestQty.value) bestQty = { name: val.name, value: val.quantity };
  });

  return { bestRev, bestQty };
};