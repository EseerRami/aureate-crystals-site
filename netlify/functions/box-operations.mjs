import {createClient} from '@supabase/supabase-js';
import Stripe from 'stripe';
import {canManageBoxes} from '../../box-dashboard/shared/access.mjs';
import {purchaseInput,cents,FULFILLMENT_STATES,BOX_LINKS,SELLER_ACCOUNT,saleFromSession} from '../../box-dashboard/shared/box-operations.mjs';
import {boxInput,isId} from '../../box-dashboard/shared/box-costing.mjs';
import {syncBoxSales} from '../lib/box-sync.mjs';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function rows(db,table,sort){let all=[];for(let start=0;;start+=1000){const r=await db.from(table).select('*').order(sort,{ascending:false}).order('id').range(start,start+999);if(r.error)throw r.error;all.push(...r.data);if(r.data.length<1000)return all;if(all.length>=50000)throw Error('Record limit reached.');}}
export default async function(request){
 try{
  if(!['GET','POST'].includes(request.method))return reply({error:'Method not allowed.'},405);
  if (['deploy-preview','branch-deploy'].includes(process.env.CONTEXT)) return reply({error:'Use the production dashboard to manage orders.'},403);
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];if(!token)return reply({error:'Sign in to open your dashboard.'},401);
  const db=createClient(process.env.BOX_SUPABASE_URL,process.env.BOX_SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.auth.getUser(token);if(error||!data.user)return reply({error:'Your session expired. Sign in again.'},401);
  if(!canManageBoxes(data.user, process.env.BOX_OWNER_EMAIL))return reply({error:'This dashboard is private to authorized box managers.'},403);
  if(request.method==='GET'){const [purchases,sales,boxes,sync]=await Promise.all([rows(db,'box_material_orders','ordered_on'),rows(db,'box_sales','paid_at'),rows(db,'box_editions','created_at'),db.from('box_sync_state').select('last_success_at,last_complete_at,last_error,cursor').eq('id',true).maybeSingle()]);if(sync.error)throw sync.error;return reply({purchases,sales,boxes,sync:sync.data,stripeConfigured:!!process.env.BOX_STRIPE_SECRET_KEY,receiptConfigured:!!process.env.BOX_RECEIPT_API_KEY});}
  const raw=await request.text();if(raw.length>50000)return reply({error:'Request is too large.'},413);let b;try{b=JSON.parse(raw);}catch{return reply({error:'Invalid request.'},400);}if(!b||typeof b!=='object')return reply({error:'Invalid request.'},400);
  if(b.action==='sync-stripe'){
   if(!process.env.BOX_STRIPE_SECRET_KEY)return reply({error:'Box Stripe is not configured.'},503);
   return reply(await syncBoxSales(db,new Stripe(process.env.BOX_STRIPE_SECRET_KEY,{timeout:9000,maxNetworkRetries:0})));
  }
  if(b.action==='save-purchase'){
   let input;try{input=purchaseInput(b);}catch(e){return reply({error:e.message},400);}input.updated_at=new Date().toISOString();
   if(b.id&&!/^[0-9a-f-]{36}$/i.test(b.id))return reply({error:'Invalid order.'},400);
   const r=b.id?await db.from('box_material_orders').update(input).eq('id',b.id).eq('updated_at',b.version||'').select('id'):await db.from('box_material_orders').insert(input).select('id');
   if(r.error)throw r.error;if(!r.data.length)return reply({error:'This order changed in another tab. Refresh and reopen it.'},409);return reply({ok:true});
  }
  if(b.action==='save-box'){
   let input;try{input=boxInput(b);}catch(e){return reply({error:e.message},400);}input.updated_at=new Date().toISOString();
   if(b.id&&!isId(b.id))return reply({error:'Invalid box.'},400);
   const r=b.id?await db.from('box_editions').update(input).eq('id',b.id).eq('updated_at',b.version||'').select('id'):await db.from('box_editions').insert(input).select('id');
   if(r.error)throw r.error;if(!r.data.length)return reply({error:'This box changed in another tab. Refresh and reopen it.'},409);return reply({ok:true});
  }
  if(b.action==='delete-purchase'){
   if(!/^[0-9a-f-]{36}$/i.test(b.id||''))return reply({error:'Invalid order.'},400);
   const r=await db.from('box_material_orders').delete().eq('id',b.id).eq('updated_at',b.version||'').select('id');if(r.error)throw r.error;if(!r.data.length)return reply({error:'This order changed. Refresh before deleting.'},409);return reply({ok:true});
  }
  if(b.action==='save-sale'){
   if(typeof b.id!=='string'||!b.id.startsWith('cs_')||!FULFILLMENT_STATES.includes(b.fulfillment)||typeof b.notes!=='string'||b.notes.length>3000||typeof b.tracking!=='string'||b.tracking.length>200)return reply({error:'Check the order details.'},400);
   let postage;try{postage=cents(b.postage);}catch(e){return reply({error:e.message},400);}
   const extra={};
   if('box_id' in b){if(b.box_id&&!isId(b.box_id))return reply({error:'Choose a box edition.'},400);extra.box_id=b.box_id||null;}
   if('units' in b){const units=Number(b.units),cost_units=Number(b.cost_units);if(!Number.isInteger(units)||units<1||units>100000||!Number.isInteger(cost_units)||cost_units<0||cost_units>units)return reply({error:'Material-use quantity must be between zero and the quantity sold.'},400);extra.units=units;extra.cost_units=cost_units;}
   if('postage_recorded' in b){if(typeof b.postage_recorded!=='boolean')return reply({error:'Choose whether postage is actual.'},400);extra.postage_recorded=b.postage_recorded;}
   const r=await db.from('box_sales').update({...extra,fulfillment:b.fulfillment,postage_cents:postage,tracking:b.tracking.trim(),notes:b.notes.trim(),updated_at:new Date().toISOString()}).eq('id',b.id).eq('updated_at',b.version||'').select('id');if(r.error)throw r.error;if(!r.data.length)return reply({error:'This sale changed in another tab. Refresh and reopen it.'},409);return reply({ok:true});
  }
  if(b.action==='import-stripe'){
   if(!process.env.BOX_STRIPE_SECRET_KEY)return reply({error:'The box seller Stripe connection is not configured.'},503);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(b.from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(b.to||''))return reply({error:'Choose an import date range.'},400);
   const from=Date.parse(b.from+'T00:00:00Z')/1000,to=Date.parse(b.to+'T00:00:00Z')/1000+86400;
   if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||to-from>366*86400)return reply({error:'Import up to one year at a time.'},400);
   if(b.cursor&&(typeof b.cursor!=='string'||!/^cs_[A-Za-z0-9_]{1,250}$/.test(b.cursor)))return reply({error:'Invalid import cursor.'},400);
   const stripe=new Stripe(process.env.BOX_STRIPE_SECRET_KEY,{timeout:18000,maxNetworkRetries:1});
   const account=await stripe.accounts.retrieve();if(account.id!==SELLER_ACCOUNT)return reply({error:'Seller account mismatch. Import stopped.'},503);
   const page=await stripe.checkout.sessions.list({limit:25,created:{gte:from,lt:to},...(b.cursor?{starting_after:b.cursor}:{}),expand:['data.payment_intent.latest_charge.balance_transaction']});
   const matched=page.data.filter(s=>s.livemode&&s.payment_link && (BOX_LINKS.includes(s.payment_link)||s.payment_link===process.env.BOX_PAYMENT_LINK_ID)&&s.status==='complete'&&['paid','no_payment_required'].includes(s.payment_status));
   const usd=matched.filter(s=>s.currency==='usd').map(saleFromSession);
   if(usd.length){const r=await db.from('box_sales').upsert(usd,{onConflict:'id',ignoreDuplicates:false});if(r.error)throw r.error;}
   return reply({ok:true,saved:usd.length,scanned:page.data.length,skippedCurrency:matched.length-usd.length,cursor:page.has_more?page.data.at(-1)?.id:null});
  }
  return reply({error:'Unknown action.'},400);
 }catch(e){if(e.code==='23514'&&e.message?.includes('material'))return reply({error:e.message},409);if(e.code==='23503')return reply({error:'The linked box or material no longer exists. Refresh and try again.'},409);console.error('box-operations failed',e.code||e.type||e.name);return reply({error:'Could not complete the request. Your saved records are unchanged unless an import page already completed; retrying an import is safe.'},503);}
}

