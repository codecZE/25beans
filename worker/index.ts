import { orderFlows, type MenuOption, type OrderLine, type OrderMode, type StaffEnquiry, type StaffOrder } from '../shared/models';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  STAFF_PASSWORD?: string;
  LOGIN_LIMIT: RateLimit;
  WRITE_LIMIT: RateLimit;
}

class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const cookieName = 'beans_staff';
const sessionSeconds = 8 * 60 * 60;
const orderCode = /^[a-f0-9]{32}$/;
const requestKey = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const encoder = new TextEncoder();
const pageSize = 30;
const terminalOrders = "'served', 'delivered', 'cancelled'";
const terminalEnquiries = "'booked', 'declined'";

function json(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
      ...headers
    }
  });
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'Enter valid form details.');
  }
  return value as Record<string, unknown>;
}

async function body(request: Request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    throw new ApiError(415, 'Use a JSON request.');
  }
  const origin = request.headers.get('Origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new ApiError(403, 'Submit this form from the 25 Beans website.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Enter valid form details.');
  let bytes = 0;
  let input = '';
  const decoder = new TextDecoder();
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 16_384) {
      await reader.cancel();
      throw new ApiError(413, 'This form is too long.');
    }
    input += decoder.decode(chunk.value, { stream: true });
  }
  try {
    return object(JSON.parse(input + decoder.decode()) as unknown);
  } catch {
    throw new ApiError(400, 'Enter valid form details.');
  }
}

function field(input: Record<string, unknown>, key: string, label: string, max: number, required = true) {
  const raw = input[key];
  const value = typeof raw === 'string' ? raw.trim() : '';
  if ((required && !value) || value.length > max || (raw != null && typeof raw !== 'string')) {
    throw new ApiError(400, `Enter a valid ${label}.`);
  }
  return value;
}

function phoneField(input: Record<string, unknown>) {
  const phone = field(input, 'phone', 'phone number', 30);
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
    throw new ApiError(400, 'Enter a phone number with 7 to 15 digits.');
  }
  return phone;
}

function integer(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ApiError(400, `Enter a valid ${label}.`);
  }
  return value;
}

function idempotencyKey(input: Record<string, unknown>) {
  const key = field(input, 'requestId', 'submission reference', 36);
  if (!requestKey.test(key)) throw new ApiError(400, 'Refresh the page and try again.');
  return key;
}

async function limit(request: Request, binding: RateLimit, purpose: string) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const result = await binding.limit({ key: `${purpose}:${ip}` });
  if (!result.success) throw new ApiError(429, 'Please wait a minute and try again.');
}

function staffSecret(env: Env) {
  if (!env.STAFF_PASSWORD || env.STAFF_PASSWORD.length < 16) {
    throw new ApiError(503, 'Staff access is being configured.');
  }
  return env.STAFF_PASSWORD;
}

function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function signature(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

function sameToken(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function sessionCookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName}=${value}; Path=/api/staff; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

async function requireStaff(request: Request, env: Env) {
  const cookie = request.headers.get('Cookie')?.match(/(?:^|;\s*)beans_staff=(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/);
  if (!cookie) throw new ApiError(401, 'Sign in to the staff dashboard.');
  const [, expires, nonce, signed] = cookie;
  const now = Math.floor(Date.now() / 1000);
  if (Number(expires) <= now || Number(expires) > now + sessionSeconds ||
      !sameToken(signed, await signature(staffSecret(env), `${expires}.${nonce}`))) {
    throw new ApiError(401, 'Sign in to the staff dashboard.');
  }
}

type OrderRow = Omit<StaffOrder, 'items'> & { items: string; request_id: string; updated_at: number };

function unpack(row: OrderRow): StaffOrder {
  const { request_id, updated_at, items, ...order } = row;
  return { ...order, items: JSON.parse(items) as OrderLine[] };
}

async function existingCode(db: D1Database, table: 'orders' | 'enquiries', key: string) {
  return db.prepare(`SELECT code FROM ${table} WHERE request_id = ?`).bind(key).first<string>('code');
}

async function createOrder(request: Request, env: Env) {
  await limit(request, env.WRITE_LIMIT, 'orders');
  const input = await body(request);
  const key = idempotencyKey(input);
  const existing = await existingCode(env.DB, 'orders', key);
  if (existing) return json({ code: existing });

  const mode = input['mode'];
  if (mode !== 'table' && mode !== 'delivery') throw new ApiError(400, 'Choose table service or delivery.');
  const name = field(input, 'name', 'name', 80);
  const location = field(input, 'location', mode === 'table' ? 'table number' : 'delivery address', mode === 'table' ? 20 : 300);
  const notes = field(input, 'notes', 'order note', 500, false);
  const phone = mode === 'delivery' ? phoneField(input) : null;
  const items = input['items'];
  if (!Array.isArray(items) || !items.length || items.length > 25) {
    throw new ApiError(400, 'Add between 1 and 25 different menu options.');
  }
  const lines = items.map(item => {
    const line = object(item);
    return {
      id: field(line, 'id', 'menu option', 80),
      quantity: integer(line['quantity'], 'quantity from 1 to 20', 1, 20),
      price: integer(line['price'], 'menu price', 0, 100_000)
    };
  });
  const ids = new Set(lines.map(line => line.id));
  if (ids.size !== lines.length || lines.reduce((count, line) => count + line.quantity, 0) > 60) {
    throw new ApiError(400, 'An order can contain up to 60 items. Add each option once.');
  }
  const placeholders = Array.from(ids, () => '?').join(', ');
  const { results } = await env.DB.prepare(`SELECT * FROM menu_options WHERE id IN (${placeholders})`).bind(...ids).all<MenuOption>();
  const menu = new Map(results.map(option => [option.id, option]));
  const snapshots = lines.map(({ id, quantity, price }): OrderLine => {
    const option = menu.get(id);
    if (!option || !option.available || option.price === null || option.price !== price) {
      throw new ApiError(409, 'The menu has changed. Review the latest prices and availability before ordering.');
    }
    return { id, name: option.name, variant: option.variant, price: option.price, quantity };
  });
  const subtotal = snapshots.reduce((value, line) => value + line.price * line.quantity, 0);
  const code = crypto.randomUUID().replaceAll('-', '');
  const now = Date.now();
  const result = await env.DB.prepare(`
    INSERT INTO orders (code, request_id, mode, name, phone, location, notes, items, subtotal, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(request_id) DO NOTHING
  `).bind(code, key, mode, name, phone, location, notes || null, JSON.stringify(snapshots), subtotal, now, now).run();
  return json({ code: result.meta.changes ? code : await existingCode(env.DB, 'orders', key) }, result.meta.changes ? 201 : 200);
}

async function trackOrder(env: Env, code: string) {
  const row = await env.DB.prepare(`
    SELECT code, mode, status, items, subtotal, delivery_fee, created_at FROM orders WHERE code = ?
  `).bind(code).first();
  if (!row) throw new ApiError(404, 'Order reference not found.');
  return json({ ...row, items: JSON.parse(String(row['items'])) });
}

function validateDate(date: string, time: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date;
  const bhutanToday = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (!validDate || date < bhutanToday || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new ApiError(400, 'Choose today or a future date and enter a start time.');
  }
}

async function createEnquiry(request: Request, env: Env) {
  await limit(request, env.WRITE_LIMIT, 'functions');
  const input = await body(request);
  const key = idempotencyKey(input);
  const existing = await existingCode(env.DB, 'enquiries', key);
  if (existing) return json({ code: existing });

  const name = field(input, 'name', 'name', 80);
  const phone = phoneField(input);
  const occasion = field(input, 'occasion', 'occasion', 80);
  const date = field(input, 'date', 'date', 10);
  const time = field(input, 'time', 'start time', 5);
  const guests = integer(input['guests'], 'guest count', 1, 999);
  const notes = field(input, 'notes', 'function details', 1000, false);
  validateDate(date, time);
  const code = crypto.randomUUID().replaceAll('-', '');
  const now = Date.now();
  const result = await env.DB.prepare(`
    INSERT INTO enquiries (code, request_id, name, phone, occasion, event_date, event_time, guests, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(request_id) DO NOTHING
  `).bind(code, key, name, phone, occasion, date, time, guests, notes || null, now, now).run();
  return json({ code: result.meta.changes ? code : await existingCode(env.DB, 'enquiries', key) }, result.meta.changes ? 201 : 200);
}

async function trackEnquiry(env: Env, code: string) {
  const row = await env.DB.prepare(`
    SELECT code, status, occasion, event_date, event_time, guests, quote_amount, quote_details, revision
    FROM enquiries WHERE code = ?
  `).bind(code).first();
  if (!row) throw new ApiError(404, 'Function reference not found.');
  return json(row);
}

async function respondToQuote(request: Request, env: Env, code: string) {
  await limit(request, env.WRITE_LIMIT, 'quote-reply');
  const input = await body(request);
  const status = input['status'];
  const revision = integer(input['revision'], 'quote version', 0, Number.MAX_SAFE_INTEGER);
  if (status !== 'accepted' && status !== 'declined') throw new ApiError(400, 'Choose a response to the quote.');
  const result = await env.DB.prepare(`
    UPDATE enquiries SET status = ?, updated_at = ?, revision = revision + 1
    WHERE code = ? AND status = 'quoted' AND revision = ?
  `).bind(status, Date.now(), code, revision).run();
  if (!result.meta.changes) throw new ApiError(409, 'This quote has changed. Refresh and review its current status.');
  return trackEnquiry(env, code);
}

async function staffList(env: Env, url: URL, table: 'orders' | 'enquiries') {
  const page = integer(Number(url.searchParams.get('page') ?? 0), 'page', 0, 10_000);
  const isHistory = url.searchParams.get('view') === 'history';
  const terminal = table === 'orders' ? terminalOrders : terminalEnquiries;
  const { results } = await env.DB.prepare(`
    SELECT * FROM ${table} WHERE status ${isHistory ? 'IN' : 'NOT IN'} (${terminal})
    ORDER BY created_at DESC, code DESC LIMIT ? OFFSET ?
  `).bind(pageSize + 1, page * pageSize).all<OrderRow | (StaffEnquiry & { request_id: string; updated_at: number })>();
  const records = results.slice(0, pageSize).map(row => {
    if ('items' in row) return unpack(row);
    const { request_id, updated_at, ...enquiry } = row;
    return enquiry;
  });
  return json({ records, hasMore: results.length > pageSize });
}

async function updateOrder(request: Request, env: Env, code: string) {
  const input = await body(request);
  const row = await env.DB.prepare('SELECT * FROM orders WHERE code = ?').bind(code).first<OrderRow>();
  if (!row) throw new ApiError(404, 'Order not found.');
  const flow: readonly string[] = orderFlows[row.mode as OrderMode];
  const index = flow.indexOf(row.status);
  const next = input['status'];
  const allowed = index >= 0 && index < flow.length - 1 && (next === flow[index + 1] || next === 'cancelled');
  if (!allowed || input['previousStatus'] !== row.status) throw new ApiError(409, 'The order status has changed. Refresh the order.');
  const fee = row.mode === 'delivery' && next === 'confirmed'
    ? integer(input['deliveryFee'], 'delivery fee in whole ngultrum', 0, 100_000)
    : row.delivery_fee;
  const result = await env.DB.prepare(`
    UPDATE orders SET status = ?, delivery_fee = ?, updated_at = ? WHERE code = ? AND status = ?
  `).bind(next, fee, Date.now(), code, row.status).run();
  if (!result.meta.changes) throw new ApiError(409, 'The order status has changed. Refresh the order.');
  return json({ updated: true });
}

async function updateEnquiry(request: Request, env: Env, code: string) {
  const input = await body(request);
  const row = await env.DB.prepare('SELECT * FROM enquiries WHERE code = ?').bind(code).first<StaffEnquiry>();
  if (!row) throw new ApiError(404, 'Function request not found.');
  const next = input['status'];
  const allowed = (row.status === 'received' || row.status === 'quoted')
    ? next === 'quoted' || next === 'declined'
    : row.status === 'accepted' && (next === 'booked' || next === 'declined');
  if (!allowed || input['revision'] !== row.revision) throw new ApiError(409, 'The function request has changed. Refresh it before saving.');
  const amount = next === 'quoted'
    ? integer(input['amount'], 'quote amount in whole ngultrum', 0, 1_000_000)
    : row.quote_amount;
  const details = next === 'quoted' ? field(input, 'details', 'quote details', 1200) : row.quote_details;
  const result = await env.DB.prepare(`
    UPDATE enquiries SET status = ?, quote_amount = ?, quote_details = ?, updated_at = ?, revision = revision + 1
    WHERE code = ? AND revision = ?
  `).bind(next, amount, details, Date.now(), code, row.revision).run();
  if (!result.meta.changes) throw new ApiError(409, 'The function request has changed. Refresh it before saving.');
  return json({ updated: true });
}

async function staff(request: Request, env: Env, url: URL, parts: string[]) {
  const [section, id] = parts;
  const method = request.method;
  if (section === 'login' && !id && method === 'POST') {
    await limit(request, env.LOGIN_LIMIT, 'staff');
    const input = await body(request);
    const supplied = field(input, 'password', 'password', 256);
    const secret = staffSecret(env);
    if (!sameToken(await signature(secret, supplied), await signature(secret, secret))) {
      throw new ApiError(401, 'The staff password is incorrect.');
    }
    const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
    const value = `${expires}.${crypto.randomUUID().replaceAll('-', '')}`;
    const token = `${value}.${await signature(secret, value)}`;
    return json({ signedIn: true }, 200, { 'Set-Cookie': sessionCookie(request, token, sessionSeconds) });
  }
  if (section === 'logout' && !id && method === 'POST') {
    await body(request);
    return json({ signedIn: false }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) });
  }
  await requireStaff(request, env);
  if (section === 'session' && !id && method === 'GET') return json({ signedIn: true });
  if (section === 'orders' && !id && method === 'GET') return staffList(env, url, 'orders');
  if (section === 'functions' && !id && method === 'GET') return staffList(env, url, 'enquiries');
  if (section === 'orders' && id && orderCode.test(id) && method === 'PATCH') return updateOrder(request, env, id);
  if (section === 'functions' && id && orderCode.test(id) && method === 'PATCH') return updateEnquiry(request, env, id);
  if (section === 'menu' && id && method === 'PATCH') {
    const input = await body(request);
    const price = input['price'] === null ? null : integer(input['price'], 'menu price', 0, 100_000);
    if (typeof input['available'] !== 'boolean') throw new ApiError(400, 'Choose the availability for this item.');
    const result = await env.DB.prepare('UPDATE menu_options SET price = ?, available = ? WHERE id = ?')
      .bind(price, input['available'] ? 1 : 0, id).run();
    if (!result.meta.changes) throw new ApiError(404, 'Menu option not found.');
    return json({ updated: true });
  }
  throw new ApiError(404, 'This page does not exist.');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      const [section, id, action, ...rest] = url.pathname.slice(5).split('/');
      const method = request.method;
      if (!rest.length) {
        if (section === 'menu' && !id && method === 'GET') {
          const { results } = await env.DB.prepare('SELECT * FROM menu_options ORDER BY position').all<MenuOption>();
          return json(results);
        }
        if (section === 'orders' && !id && method === 'POST') return await createOrder(request, env);
        if (section === 'orders' && id && !action && orderCode.test(id) && method === 'GET') return await trackOrder(env, id);
        if (section === 'functions' && !id && method === 'POST') return await createEnquiry(request, env);
        if (section === 'functions' && id && orderCode.test(id)) {
          if (!action && method === 'GET') return await trackEnquiry(env, id);
          if (action === 'response' && method === 'POST') return await respondToQuote(request, env, id);
        }
        if (section === 'staff') return await staff(request, env, url, [id, action]);
      }
      throw new ApiError(404, 'This page does not exist.');
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status);
      console.error('Request failed', error instanceof Error ? error.name : 'UnknownError');
      return json({ error: 'The café system is temporarily unavailable. Please try again.' }, 503);
    }
  }
} satisfies ExportedHandler<Env>;
