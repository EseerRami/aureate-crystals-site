# Aureate Crystals | December 12 production handoff

## Baseline and verification

- Store https://aureatecrystals.com, Netlify site aureatecrystals, deployment `6b1e1ee36c4d81601f444b5c`. Published December 12, 2026 Pacific time (December 13 UTC).
- Recovered from local release commit `79a79791bddfbd7cedb388eb7f73d7e7bd3589d2` and the pinned Netlify artifacts. This branch is a snapshot for development. The local release history is not required.
- From the repository root run `node scripts/verify-dec12.cjs` before building. It checks 168 static files against Netlify SHA-1 values and 102 application entries extracted from 17 hash-matched function ZIPs. The four main payment and order entry points match the deployed modules exactly. Netlify packaged create-checkout.js and stripe-webhook.js as .mjs.
- `release/dec12/manifest.json` maps deployed paths to source, including copies under release/dec12 when Netlify compiled modules or embedded different catalog/library revisions. In particular, product-editor had its own inventory-store revision. Keep these copies as evidence, outside dist and the functions folder. They are not additional active functions. The ZIP digests are archival references. Dependencies, Netlify wrappers and original ZIPs are excluded.
- Two public artifacts are excluded from the byte check. The deploy lists a 1,251-byte netlify.toml that Netlify would not serve. The root netlify.toml is the working checkout version. The dashboard bundle was verified and omitted because it embedded a Supabase browser key. The dashboard now reads BOX_SUPABASE_PUBLISHABLE_KEY at build time. Supply that variable on a future build. No live setting was changed. Keep the dashboard bundle ignored.
- Original checkout had no root lockfile. package-lock.json was generated from the installed dependency tree and tested with npm ci. It does not establish the historical dependency versions of every older function ZIP. The nested netlify/functions/package.json enables ES modules.

## Architecture and inventory

Static storefront in index.html and assets, with crystal-therapy, dream, gift-cards, mystery-boxes, about, testing and box-dashboard. admin/config.yml configures Decap. The Inventory Loader is at /admin/inventory/, with products and orders subdirectories. Server handlers live in netlify/functions and shared code in netlify/lib. Netlify Identity verifies inventory access against the configured editor ID and the production Identity service.

The six original records in content/products generate data/products.json, variant prices, catalog IDs, admin/inventory/products/catalog.json, pages and therapy data. Build scripts also update navigation, testing and audit pages. The public catalog merges these with Netlify Blobs. The six JSON files alone cannot reproduce the live shop.

- inventory-studio-live holds catalog/v1 and uploaded originals under originals/{draft}/{slot}. Preview stores use a host-derived suffix. See inventory-store, listing-visibility, inventory-admin, product-editor, inventory-photo, published-catalog and inventory-piece. Visibility overrides include original products. inventory-draft-usage tracks generation use.
- checkout-stock-live and checkout-stock-test use the inventory key. Supplied quantities are cumulative. Remaining stock deducts sold units and pending holds, including lettered variations. One-of-a-kind fallback is one. Do not manually subtract paid units again. Conditional writes protect against concurrent updates.
- Netlify Blobs also hold gift-cards-, therapy-orders- and dream-readings- data separated by mode. The box dashboard uses separate Supabase Auth and box_material_orders, box_sales, box_editions and box_sync_state tables. The existing database, policies, RPCs, logins, Stripe orders, uploaded photos, newsletter submissions and customer records are external. No database export or customer data is included. Use isolated test resources for local development.

## Payments, tracking and notifications

create-checkout validates catalog prices, quantities, variations, bundles, shipping and gift credits server-side. Checkout reserves tracked inventory before returning the Stripe URL. Stripe Tax readiness checks active settings and a California registration. Checkout requests exclusive automatic tax for eligible sessions. Keep registration and shipping rules in Stripe. Separate Mystery Box payment links have their own settings. The owner reports California registration, Resend DNS and RESEND_API_KEY have since been configured. This handoff leaves them intact.

Stripe webhook URL is https://aureatecrystals.com/.netlify/functions/stripe-webhook. Verify the endpoint has checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed and checkout.session.expired. Raw signed requests require STRIPE_WEBHOOK_SECRET. Settlement uses hold IDs, processes gift credits and therapy fulfillment, and can update legacy products via GitHub. Never use a production write token in testing. The fallback GitHub branch is master. At the December 12 check the webhook secret was absent. Recheck before relying on instant settlement.

order-sync runs every five minutes on production with a live key. It reconciles holds, records service status and retries pending confirmations and tracking mail. box-sales-sync runs separately every 15 minutes. inventory-orders reads live Stripe Checkout sessions for verified staff and saves tracking with version checks in aureate-order-fulfillment. order-mail uses Resend for separate shop and customer messages with order number, items, shipping address and payment breakdown. Tracking changes trigger shipment notices. aureate-order-mail stores status and recipient markers, with idempotency keys for retries. Configure a verified sender and test both recipients. Do not replay historical orders automatically.

## Configuration names only

Use Netlify environment scopes and a private local environment. Never expose server secrets in client bundles.

| Area | Names and scope |
| --- | --- |
| Payments | STRIPE_SECRET_KEY, STRIPE_TEST_KEY, STRIPE_WEBHOOK_SECRET. Keep live values off development and previews. |
| Email and cards | RESEND_API_KEY, ORDER_FROM_EMAIL, GIFT_CARD_FROM_EMAIL, THERAPY_CARD_SECRET. Order sender falls back to gift sender and then the default in order-mail. |
| Inventory | INVENTORY_NETLIFY_EDITOR_ID and Netlify Identity. Netlify provides Blobs bindings and deployment context. |
| Legacy GitHub writes | GITHUB_TOKEN, GITHUB_REPO, GITHUB_BRANCH only where legacy fulfillment is needed. |
| Description, readings, receipts | DREAM_OPENAI_API_KEY, OPENAI_API_KEY, OPENAI_BASE_URL, BOX_RECEIPT_API_KEY according to provider. |
| Boxes | BOX_SUPABASE_PUBLISHABLE_KEY at build time, BOX_SUPABASE_URL, BOX_SUPABASE_SERVICE_ROLE_KEY, BOX_OWNER_EMAIL, BOX_STRIPE_SECRET_KEY, BOX_PAYMENT_LINK_ID, BOX_PAYMENT_URL. Never use the service role key for browser builds. |
| Platform | CONTEXT, DEPLOY_ID, DEPLOY_PRIME_URL and NETLIFY_DEV are supplied by Netlify as applicable. |

## Development and future release

1. Use Node 24, npm and a clean checkout. Run `node scripts/verify-dec12.cjs`, `npm ci` and `node --test tests/*.test.*`. Two existing association tests expect Taurus and Libra where the Rose Quartz data also includes Cancer. All 11 focused checkout, mail and stock tests passed.
2. Set the dashboard publishable key from the matching Supabase project in the build environment. Run `npm run build` then `node scripts/build-public.js`. This regenerates files in place. Review git diff and dist before releasing. No deployment is performed by these commands. The local Windows sandbox blocked esbuild reading a parent directory. The clean end-to-end rebuild needs verification on the receiving machine.
3. Use an isolated Netlify test site with test secrets only. The checked-in netlify.toml sets the build command, dist output, esbuild and functions directory. Verify /pieces/:id, inventory photo URLs, checkout test mode, stock holds, scheduled functions, admin authentication, bundles, draft visibility and order mail with test fixtures. Verify sender DNS and Stripe registration in the appropriate dashboards without changing live settings.
4. Only for a separately authorized release, compare current live changes with the candidate, use a Netlify draft deploy with the build above, confirm the site ID and review the draft. Promote the reviewed build only after authorization. Production previously used a locked manual deploy. Do not unlock, change the Git integration or push master as part of this handoff. Never publish the repository root, private archives or runtime configuration.
