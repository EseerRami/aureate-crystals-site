import {interpretDream, applyNarrative} from '../lib/dream-narrative.mjs';
import Stripe from 'stripe';
import {getStore} from '@netlify/blobs';
import {makeReading} from '../lib/dream-reading.mjs';

import {withCrystalGuidance, readingSections} from '../lib/dream-keepsake.mjs';
import {makePdf} from '../lib/dream-pdf.mjs';
import {createHash} from 'node:crypto';

const priceCents = 555;
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default async function handler(request) {
  if (request.method !== 'POST') return reply({error:'Use the dream interpretation form.'},405);
  let body;
  try { body = await request.json(); } catch { return reply({error:'Invalid request.'},400); }
  if (!body || typeof body !== 'object') return reply({error:'Invalid request.'},400);
  const preview = ['deploy-preview','branch-deploy','dev'].includes(process.env.CONTEXT) || process.env.NETLIFY_DEV === 'true';
  const key = preview ? process.env.STRIPE_TEST_KEY : process.env.STRIPE_SECRET_KEY;
  try {
    if (!['verify','read','pdf','email'].includes(body.action)) return reply({error:'Unknown reading action.'},400);
    let saved, session, store;
    if (!body.order) {
      if (body.action === 'verify') return reply({reading:null});
      if (body.action === 'read') return reply({error:'Dream readings have been retired.'},410);
      const base = makeReading(body.dream);
      if (!base) return reply({error:'Enter your dream in 12,000 characters or fewer. Optional notes can be up to 1,000 characters each.'},400);
      saved = withCrystalGuidance(body.action === 'read' ? await interpretDream(body.dream) : applyNarrative(base,body.narrative));
      if (!saved) return reply({error:'Enter your dream in 12,000 characters or fewer. Optional notes can be up to 1,000 characters each.'},400);
    } else {
      if (!/^cs_(test|live)_[a-zA-Z0-9]+$/.test(body.order)) return reply({error:'Invalid purchase reference.'},403);
      if (!key) return reply({error:'Your saved reading is temporarily unavailable.'},503);
      session = await new Stripe(key).checkout.sessions.retrieve(body.order);
      const expected = session.metadata?.offering === 'dream-interpretation-v1' ? 222
        : session.metadata?.offering === 'dream-interpretation-v2' ? priceCents : 0;
      if (!expected || session.livemode !== !preview || session.status !== 'complete' || session.payment_status !== 'paid' || session.amount_total !== expected || session.currency !== 'usd') return reply({error:'Payment has not been confirmed.'},403);
      store = getStore({name:'dream-readings-'+(preview?'test':'live'),consistency:'strong'});
      saved = withCrystalGuidance(await store.get(session.id,{type:'json'}));
    }
    if (['email','pdf'].includes(body.action)) {
      if (!saved) return reply({error:'Complete your interpretation first.'},409);
      if (body.action === 'pdf') return new Response(await makePdf(saved), {headers:{
        'Content-Type':'application/pdf','Cache-Control':'no-store',
        'Content-Disposition':'attachment; filename="aureate-dream-reading.pdf"'
      }});
      const recipient = session?.customer_details?.email;
      const subject = 'Your Aureate Crystals dream interpretation';
      const text = readingSections(saved).map(([title,lines])=>[title,...lines].join('\n\n')).join('\n\n');
      const compose = () => reply({compose:true,recipient:recipient || '',subject,text});
      if (!recipient || !process.env.RESEND_API_KEY) return compose();
      const result = await fetch('https://api.resend.com/emails',{method:'POST',headers:{
        Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
        'Idempotency-Key':'dream-'+createHash('sha256').update(session.id).digest('hex')
      },body:JSON.stringify({from:process.env.GIFT_CARD_FROM_EMAIL || 'Aureate Crystals <giftcards@gifts.aureatecrystals.com>',to:[recipient],subject,text})});
      return result.ok ? reply({sent:true}) : compose();
    }
    if (saved || body.action === 'verify') return reply({reading:saved});
    const reading = await interpretDream(body.dream);
    if (!reading) return reply({error:'Enter your dream in 12,000 characters or fewer. Optional notes can be up to 1,000 characters each.'},400);
    await store.setJSON(session.id,reading,{onlyIfNew:true});
    return reply({reading:withCrystalGuidance(await store.get(session.id,{type:'json'}))});
  } catch (error) {
    return error.code === 'resource_missing' ? reply({error:'This purchase could not be verified.'},403) : reply({error:'Your reading is temporarily unavailable. Your description is still in the form. Please try again.'},503);
  }
}
