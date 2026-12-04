export const categories = ['Espresso', 'Tea', 'Non-coffee', 'Pastry', 'Signature food'] as const;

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
