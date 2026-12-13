
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);


// netlify/functions/mystery-box-checkout.mjs
import Stripe from "stripe";
async function handler(request) {
  const origin = new URL(request.url);
  const fail = (text, status) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (request.method !== "POST") return fail("Use the Buy button on the mystery box page.", 405);
  const productionHost = ["aureatecrystals.com", "www.aureatecrystals.com", "aureatecrystals.netlify.app"].includes(origin.hostname);
  if (!productionHost || ["deploy-preview", "branch-deploy"].includes(process.env.CONTEXT)) {
    if (!process.env.STRIPE_TEST_KEY) return fail("Test checkout is unavailable.", 503);
    const stripe = new Stripe(process.env.STRIPE_TEST_KEY);
    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: 7999, product_data: { name: "Aureate Crystals Mystery Box \xB7 Grounding & New Beginnings" } } }],
        shipping_address_collection: { allowed_countries: ["US"] },
        shipping_options: [{ shipping_rate_data: { display_name: "US shipping", type: "fixed_amount", fixed_amount: { amount: 1e3, currency: "usd" } } }],
        success_url: origin.origin + "/mystery-boxes/?checkout=complete",
        cancel_url: origin.origin + "/mystery-boxes/"
      });
      return Response.redirect(session.url, 303);
    } catch {
      return fail("Test checkout is temporarily unavailable.", 503);
    }
  }
  const url = process.env.BOX_PAYMENT_URL || "";
  if (!/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(url)) {
    return fail("Box checkout is temporarily unavailable. Please contact aureatecrystals@gmail.com.", 503);
  }
  return Response.redirect(url, 303);
}
export {
  handler as default
};
