# 25 Beans Coffee

Angular website for 25 Beans Coffee in Nemjo, Paro, Bhutan. Cloudflare Workers serves the site and its API. Cloudflare D1 stores the menu, orders and function requests.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run db:local
npm run build
npm run dev
```

Set a local staff password of at least 16 characters in `.dev.vars`. Open the address shown by Wrangler. Browse the menu from the homepage and sign in at `/staff` to manage orders, change prices or issue a quote.

Run `npm run typecheck` to check the Worker and `npm test` with the local site running to test the main workflows. For integration tests, set `TEST_STAFF_PASSWORD` to the local password and, if needed, `TEST_BASE_URL` to the Wrangler localhost URL. Tests create sample records, so use a local database.

## Deploy to Cloudflare

1. Run `npx wrangler login` with the Cloudflare account that will own the café site.
2. Run `npx wrangler d1 create 25beans`. Set the resulting database ID for the existing `DB` binding in `wrangler.jsonc`. If the café already has a D1 database, use its ID.
3. Run `npm run deploy`. This builds the Angular app, applies the D1 migrations and deploys the Worker.
4. Run `npx wrangler secret put STAFF_PASSWORD` and enter a unique password of at least 16 characters. Open the Worker URL and check the menu and staff sign-in.

## Running the café

- **Menu.** The initial menu uses the published drinks prices in Bhutanese ngultrum. Pastries and signature food say “Ask in café” until a staff member sets a price in the dashboard. In **Staff → Menu**, upload a JPEG, PNG or WebP for the printed menu or for an individual item. Item pictures apply to every option for that item. Removing an upload restores the original picture if there was one. Update listed prices in the editor when the printed menu changes.
- **Orders.** Customers can order at their table immediately or choose a date and time in Bhutan for a table pre-order. Table numbers are optional for pre-orders. The requested time appears for staff and on the customer’s tracking page. Delivery customers provide an address and phone number, and staff enter the fee at confirmation.
- **Functions.** Staff send a quote through the dashboard. The customer reviews and responds from their tracking link, then staff confirm the booking. Orders and function requests are handled in the dashboard.

## New-order notifications

Generate the Web Push keys once and deploy them with the app. Use the live site's HTTPS origin in the first command.

```sh
npm ci
npm run notifications:keys -- https://25.beanss.workers.dev
npm run deploy -- --secrets-file .push-secrets.json
```

The deploy script applies the subscription migration to the existing D1 database. Keep a private copy of `.push-secrets.json`. Future deployments can use `npm run deploy` normally. If the keys change, each device will need to subscribe again.

Sign in to **Staff** on each device that should receive alerts, choose **Enable order notifications**, then check **Send test notification**. On iPhone and iPad, add 25 Beans to the Home Screen in Safari and open that installed web app before enabling alerts.

The browser can receive alerts when a table, pre-order or delivery order is saved, including while the dashboard tab is closed. Delivery depends on the browser and device’s notification settings. Alerts stay enabled on that browser until staff turn them off in the dashboard or revoke the site permission.
