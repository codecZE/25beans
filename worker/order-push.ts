import { buildPushPayload, type PushSubscription, type VapidKeys } from '@block65/webcrypto-web-push';

type ConfiguredPushKeys = { [Key in keyof VapidKeys]: NonNullable<VapidKeys[Key]> };

export interface OrderPushEnv {
  DB: D1Database;
  PUSH_VAPID_PUBLIC_KEY?: string;
  PUSH_VAPID_PRIVATE_KEY?: string;
  PUSH_VAPID_SUBJECT?: string;
}

interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
  expires_at: number | null;
}

const publicKeyPattern = /^B[A-Za-z0-9_-]{86}$/;
const authenticationKeyPattern = /^[A-Za-z0-9_-]{22}$/;
const deviceLimit = 20;

export function pushKeys(env: OrderPushEnv): ConfiguredPushKeys | null {
  const { PUSH_VAPID_PUBLIC_KEY: publicKey, PUSH_VAPID_PRIVATE_KEY: privateKey, PUSH_VAPID_SUBJECT: subject } = env;
  if (!publicKey || !publicKeyPattern.test(publicKey) || !privateKey ||
      !/^[A-Za-z0-9_-]{43}$/.test(privateKey) || !subject?.startsWith('https://')) return null;
  return { publicKey, privateKey, subject };
}

export function pushEndpoint(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.pathname === '/') return null;
    const host = url.hostname;
    if (host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' ||
        host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com')) return url.href;
    return null;
  } catch {
    return null;
  }
}

export function pushDevice(input: Record<string, unknown>): Device | null {
  const endpoint = pushEndpoint(input['endpoint']);
  const { keys, expirationTime } = input;
  if (!endpoint || !keys || typeof keys !== 'object') return null;
  const { p256dh, auth } = keys as Record<string, unknown>;
  if (typeof p256dh !== 'string' || !publicKeyPattern.test(p256dh) || typeof auth !== 'string' ||
      !authenticationKeyPattern.test(auth)) return null;
  if (expirationTime != null && (typeof expirationTime !== 'number' ||
      !Number.isSafeInteger(expirationTime) || expirationTime <= Date.now())) return null;
  return { endpoint, p256dh, auth, expires_at: expirationTime ?? null };
}

export async function savePushDevice(db: D1Database, key: string, device: Device) {
  const { endpoint, p256dh, auth, expires_at } = device;
  const result = await db.prepare(`
    INSERT INTO order_push_subscriptions (endpoint, vapid_key, p256dh, auth, expires_at)
    SELECT ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM order_push_subscriptions WHERE endpoint = ? AND vapid_key = ?)
       OR (SELECT COUNT(*) FROM order_push_subscriptions WHERE vapid_key = ? AND (expires_at IS NULL OR expires_at > ?)) < ?
    ON CONFLICT(endpoint) DO UPDATE SET vapid_key = excluded.vapid_key, p256dh = excluded.p256dh,
      auth = excluded.auth, expires_at = excluded.expires_at
  `).bind(endpoint, key, p256dh, auth, expires_at, endpoint, key, key, Date.now(), deviceLimit).run();
  return result.meta.changes > 0;
}

export async function removePushDevice(db: D1Database, endpoint: string) {
  await db.prepare('DELETE FROM order_push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
}

async function sendPush(db: D1Database, keys: ConfiguredPushKeys, device: Device, kind: 'order' | 'test') {
  const endpoint = pushEndpoint(device.endpoint);
  if (!endpoint) return false;
  const subscription: PushSubscription = {
    endpoint,
    expirationTime: device.expires_at,
    keys: { p256dh: device.p256dh, auth: device.auth }
  };
  const request = await buildPushPayload({
    data: JSON.stringify({ kind }),
    options: { ttl: kind === 'order' ? 180 : 45, urgency: 'high' }
  }, subscription, keys);
  const result = await fetch(endpoint, { ...request, redirect: 'manual', signal: AbortSignal.timeout(4500) });
  await result.body?.cancel();
  if (result.status === 404 || result.status === 410) {
    await db.prepare(`
      DELETE FROM order_push_subscriptions WHERE endpoint = ? AND vapid_key = ? AND p256dh = ? AND auth = ?
    `).bind(endpoint, keys.publicKey, device.p256dh, device.auth).run();
  }
  return result.ok;
}

export async function testPush(db: D1Database, keys: ConfiguredPushKeys, endpoint: string) {
  const device = await db.prepare(`
    SELECT endpoint, p256dh, auth, expires_at FROM order_push_subscriptions
    WHERE endpoint = ? AND vapid_key = ? AND (expires_at IS NULL OR expires_at > ?)
  `).bind(endpoint, keys.publicKey, Date.now()).first<Device>();
  if (!device) return null;
  try {
    return await sendPush(db, keys, device, 'test');
  } catch {
    return false;
  }
}

export async function notifyNewOrder(db: D1Database, keys: ConfiguredPushKeys) {
  const { results } = await db.prepare(`
    SELECT endpoint, p256dh, auth, expires_at FROM order_push_subscriptions
    WHERE vapid_key = ? AND (expires_at IS NULL OR expires_at > ?) LIMIT ?
  `).bind(keys.publicKey, Date.now(), deviceLimit).all<Device>();
  let failed = 0;
  for (let index = 0; index < results.length; index += 5) {
    const batch = await Promise.allSettled(results.slice(index, index + 5).map(device => sendPush(db, keys, device, 'order')));
    failed += batch.filter(result => result.status === 'rejected' || !result.value).length;
  }
  if (failed) console.warn('Order push delivery failed on one or more devices.', { failed });
}
