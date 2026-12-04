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

- **Menu.** The initial menu uses the published drinks prices in Bhutanese ngultrum. Pastries and signature food say “Ask in café” until a staff member sets a price in the dashboard. Staff can also mark a menu option sold out.
- **Orders.** Customers enter a table number for table service or give an address and phone number for delivery. Staff add the delivery fee when confirming a delivery. The customer’s tracking link shows the fee and status as the order progresses.
- **Functions.** Staff send a quote through the dashboard. The customer reviews and responds from their tracking link, then staff confirm the booking. Orders and function requests are handled in the dashboard.
