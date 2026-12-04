import assert from 'node:assert/strict';
import test from 'node:test';

const base = new URL(process.env.TEST_BASE_URL || 'http://localhost:3000');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw new Error('Run integration tests against local Wrangler and D1.');
}

async function call(path, { method = 'GET', body, cookie, status = 200, origin } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const response = await fetch(new URL('/api/' + path, base), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

test('original menu, checkout, staff updates and function quote lifecycle', async () => {
  const password = process.env.TEST_STAFF_PASSWORD;
  assert.ok(password, 'Set TEST_STAFF_PASSWORD to the local staff password.');

  const { data: items } = await call('menu');
  assert.equal(items.length, 38);
  assert.equal(items.find(item => item.id === 'latte-hot').price, 175);
  assert.equal(items.find(item => item.id === 'black-orange-iced').price, 190);

  await call('staff/orders', { status: 401 });
  const { cookie } = await call('staff/login', { method: 'POST', body: { password } });
  assert.ok(cookie);
  await call('staff/session', { cookie });

  const initialFood = items.find(item => item.id === 'donut-regular');
  assert.ok(initialFood);
  try {
    await call('staff/menu/donut-regular', { cookie, method: 'PATCH', body: { price: 95, available: false } });
    const { data } = await call('menu');
    assert.deepEqual(data.find(item => item.id === 'donut-regular'), { ...initialFood, price: 95, available: 0 });
  } finally {
    await call('staff/menu/donut-regular', {
      cookie, method: 'PATCH', body: { price: initialFood.price, available: !!initialFood.available }
    });
  }

  const table = {
    requestId: crypto.randomUUID(), mode: 'table', name: 'Local test', location: '3',
    items: [{ id: 'latte-hot', price: 175, quantity: 2 }]
  };
  await call('orders', {
    method: 'POST', body: { ...table, items: [{ ...table.items[0], price: 174 }] }, status: 409
  });
  await call('orders', { method: 'POST', body: table, origin: 'https://example.invalid', status: 403 });
  const placeTableOrder = () => fetch(new URL('/api/orders', base), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(table)
  });
  const results = await Promise.all([placeTableOrder(), placeTableOrder()]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const [first, second] = await Promise.all(results.map(result => result.json()));
  assert.equal(first.code, second.code);
  const { data: duplicate } = await call('orders', { method: 'POST', body: table });
  assert.equal(duplicate.code, first.code);
  const { data: tableTracking } = await call('orders/' + duplicate.code);
  assert.equal(tableTracking.subtotal, 350);
  assert.equal(tableTracking.status, 'received');
  for (const key of ['name', 'phone', 'location', 'notes']) assert.ok(!(key in tableTracking));

  async function updateOrder(code, previousStatus, status, deliveryFee, expectedStatus = 200) {
    await call('staff/orders/' + code, {
      method: 'PATCH', cookie, body: { status, previousStatus, deliveryFee }, status: expectedStatus
    });
  }
  await updateOrder(duplicate.code, 'received', 'preparing', undefined, 409);
  await updateOrder(duplicate.code, 'received', 'confirmed');
  await updateOrder(duplicate.code, 'confirmed', 'preparing');
  await updateOrder(duplicate.code, 'preparing', 'ready');
  await updateOrder(duplicate.code, 'ready', 'served');
  const { data: served } = await call('orders/' + duplicate.code);
  assert.equal(served.status, 'served');

  const { data: delivery } = await call('orders', {
    method: 'POST', status: 201,
    body: { ...table, requestId: crypto.randomUUID(), mode: 'delivery', location: 'Test address', phone: '17000000' }
  });
  const { data: beforeFee } = await call('orders/' + delivery.code);
  assert.equal(beforeFee.delivery_fee, null);
  await updateOrder(delivery.code, 'received', 'confirmed', undefined, 400);
  await updateOrder(delivery.code, 'received', 'confirmed', 60);
  await updateOrder(delivery.code, 'confirmed', 'preparing');
  await updateOrder(delivery.code, 'preparing', 'on_the_way');
  const { data: enRoute } = await call('orders/' + delivery.code);
  assert.equal(enRoute.delivery_fee, 60);
  assert.equal(enRoute.status, 'on_the_way');
  await updateOrder(delivery.code, 'on_the_way', 'delivered');

  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const { data: enquiry } = await call('functions', {
    method: 'POST', status: 201,
    body: { requestId: crypto.randomUUID(), name: 'Local test', phone: '17000000', occasion: 'Birthday', date, time: '17:30', guests: 12 }
  });
  const { data: details } = await call('functions/' + enquiry.code);
  assert.equal(details.status, 'received');
  assert.ok(!('phone' in details));
  const functionPath = 'staff/functions/' + enquiry.code;
  await call(functionPath, { method: 'PATCH', cookie, body: { status: 'quoted', amount: 2500, details: 'Birthday function', revision: details.revision } });
  const { data: quote } = await call('functions/' + enquiry.code);
  assert.equal(quote.quote_amount, 2500);
  const responsePath = 'functions/' + enquiry.code + '/response';
  await call(responsePath, { method: 'POST', body: { status: 'accepted', revision: details.revision }, status: 409 });
  const { data: accepted } = await call(responsePath, { method: 'POST', body: { status: 'accepted', revision: quote.revision } });
  await call(functionPath, { method: 'PATCH', cookie, body: { status: 'booked', revision: accepted.revision } });
  const { data: booked } = await call('functions/' + enquiry.code);
  assert.equal(booked.status, 'booked');
  const { data: history } = await call('staff/functions?view=history', { cookie });
  assert.ok(history.records.some(item => item.code === enquiry.code));
  await call('staff/logout', { method: 'POST', cookie, body: {} });
});
