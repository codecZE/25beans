export const categories = ['Espresso', 'Tea', 'Non-coffee', 'Pastry', 'Signature food'] as const;

export const menuPhotoLimit = 450 * 1024;
export const menuPhotoRoute = '/api/menu-images/';
export const originalMenuPhoto = '/images/menu.webp';

export interface MenuOption {
  id: string;
  item_id: string;
  name: string;
  category: typeof categories[number];
  variant: 'Hot' | 'Iced' | 'Regular';
  price: number | null;
  available: 0 | 1;
  image: string | null;
  description: string | null;
}

export interface MenuEditorData {
  options: MenuOption[];
  printedImage: string;
}

export function groupMenu(options: MenuOption[], category: MenuOption['category']) {
  const items = new Map<string, { id: string; name: string; image: string | null; options: MenuOption[] }>();
  for (const option of options) {
    if (option.category !== category) continue;
    const item = items.get(option.item_id) ?? { id: option.item_id, name: option.name, image: option.image, options: [] };
    item.options.push(option);
    items.set(item.id, item);
  }
  return [...items.values()];
}

export function bhutanLocalTime() {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export const orderFlows = {
  table: ['received', 'confirmed', 'preparing', 'ready', 'served'],
  delivery: ['received', 'confirmed', 'preparing', 'on_the_way', 'delivered']
} as const;

export const orderLabels = {
  received: 'Order received',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready to serve',
  served: 'Served',
  on_the_way: 'On the way',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
} as const;

export const functionLabels = {
  received: 'Request received',
  quoted: 'Quote ready',
  accepted: 'Quote accepted',
  booked: 'Booking confirmed',
  declined: 'Declined'
} as const;

export type OrderMode = keyof typeof orderFlows;
export type OrderStatus = keyof typeof orderLabels;
export type FunctionStatus = keyof typeof functionLabels;

export interface OrderLine {
  id: string;
  name: string;
  variant: MenuOption['variant'];
  price: number;
  quantity: number;
}

export interface OrderTracking {
  code: string;
  mode: OrderMode;
  status: OrderStatus;
  items: OrderLine[];
  subtotal: number;
  delivery_fee: number | null;
  scheduled_for: string | null;
  created_at: number;
}

export interface StaffOrder extends OrderTracking {
  name: string;
  phone: string | null;
  location: string;
  notes: string | null;
}

export interface FunctionTracking {
  code: string;
  status: FunctionStatus;
  occasion: string;
  event_date: string;
  event_time: string;
  guests: number;
  quote_amount: number | null;
  quote_details: string | null;
  revision: number;
}

export interface StaffEnquiry extends FunctionTracking {
  name: string;
  phone: string;
  notes: string | null;
}

export interface Page<T> {
  records: T[];
  hasMore: boolean;
}
