# Store orders · December 13, 2026

The original December 12 source is on latest-production-source at c95b960. Run scripts/verify-dec12.cjs on that baseline only. This branch intentionally changes checkout and the mystery-box page. Keep production auto-publishing locked. Never deploy the older master branch over the current site.

## Checkout and fulfillment

Use /admin/inventory/orders/ for new crystal and mystery-box orders. Saving tracking sends a separate message to the buyer and shop. A retry skips recipients already acknowledged for that order and normalized tracking number. Do not enter placeholder tracking on live orders. Paid orders enter the receipt queue and order-sync runs every five minutes. Check delivery in Resend. Status snapshots can lag the queue by one run.

The checkout functions use the main store Stripe key. Live mystery-box checkout verifies that the account matches the store, uses US shipping only and applies Stripe Tax. The old external payment link and historical box accounting tools are separate. Do not distribute that link for new sales. Changing the storefront does not disable external links in another account.

Edition 01 starts with 10 units on the new checkout. Its SKU is mystery-box-grounding-01. To restock this edition increase total supply in the function by the number of added units. Use a distinct SKU for a new edition. Paid holds become sold once. Expired holds return to availability on reconciliation. Never subtract sales a second time. The order queue uses an empty unit map for untracked items.

## Release checks

Keep RESEND_API_KEY, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET private and scoped to the intended production functions. ORDER_FROM_EMAIL must be on the verified sending domain. Use a test key in previews. For a fresh build provide BOX_SUPABASE_PUBLISHABLE_KEY to the dashboard build. Compare generated public files with the intended release before publishing.

Run node --test tests/box-checkout.test.mjs tests/order-mail.test.mjs tests/stock.test.mjs tests/published-checkout.test.mjs. Verify the preview uses Stripe test mode. Check stock before and after expiring a test session. After publishing verify the order sync, signed webhook configuration, tax status and storefront stock.
