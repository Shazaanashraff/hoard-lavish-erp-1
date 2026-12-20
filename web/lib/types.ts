/** A sellable variant: one POS `products` row that is ticked "On website". */
export interface WebVariant {
  productId: string;
  name: string;
  color: string;
  size: string;
  price: number;
  /** Units at the fulfilment branch (already net of web reservations: they leave the shelf). */
  stock: number;
}

export interface WebMedia {
  id: string;
  color: string | null;
  kind: 'VIDEO' | 'IMAGE';
  url: string;
  posterUrl: string | null;
  alt: string;
  position: number;
}

export type WebSection = 'CLOTHING' | 'ACCESSORIES' | 'BUNDLES' | 'GIFT_CARDS';

/** One product page: a group of POS products (e.g. every colour/size of NT RELAX PANT). */
export interface WebProduct {
  id: string;
  slug: string;
  title: string;
  section: WebSection;
  description: string;
  details: Record<string, unknown>;
  /** Admin's custom "only N left" number (1–99), or null for none. See `availabilityLabel`. */
  urgencyLeft: number | null;
  compareAtPrice: number | null;
  variants: WebVariant[];
  media: WebMedia[];
  colors: string[];
  sizes: string[];
  minPrice: number;
  maxPrice: number;
  totalStock: number;
}

export interface WebCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  imageUrl: string | null;
  showInMenu: boolean;
  productIds: string[];
}

export interface StoreSettings {
  fulfilmentBranchId: string | null;
  pickupEnabled: boolean;
  pickupBranchId: string | null;
  lowStockThreshold: number;
  reservationMinutes: number;
  whatsappNumber: string;
  supportEmail: string;
  supportPhone: string;
}
