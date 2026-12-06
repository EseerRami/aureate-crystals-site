import Stripe from 'stripe';
import { cardStore } from '../lib/card-store.mjs';
import mail from '../lib/gift-card-mail.js';

export const config = { schedule: '*/5 * * * *' };

export default async function handler() {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.RESEND_API_KEY) return;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2024-11-20.acacia', timeout: 4000, maxNetworkRetries: 0
  });
  await mail.retryGiftCopies(cardStore('live'), stripe);
}
