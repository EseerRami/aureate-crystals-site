import {BOX_LINKS,SELLER_ACCOUNT,saleFromSession} from '../../box-dashboard/shared/box-operations.mjs';
export const isBoxSale=s=>s.livemode&&(s.payment_link===process.env.BOX_PAYMENT_LINK_ID || BOX_LINKS.includes(s.payment_link)) && !!s.payment_link&&s.status==='complete'&&['paid','no_payment_required'].includes(s.payment_status)&&s.currency==='usd';
export async function syncBoxSales(db,stripe){
 const claim=await db.rpc('claim_box_sync');if(claim.error)throw claim.error;
 const state=claim.data?.[0];if(!state)return {busy:true,saved:0};
 try{
  if((await stripe.accounts.retrieve()).id!==SELLER_ACCOUNT)throw Error('Seller account mismatch.');
  const until=state.scan_before||Math.floor(Date.now()/1000);
  const page=await stripe.checkout.sessions.list({limit:100,created:{gte:Date.parse('2026-09-01')/1000,lt:until},...(state.cursor?{starting_after:state.cursor}:{}),expand:['data.payment_intent.latest_charge.balance_transaction']});
  const sales=page.data.filter(isBoxSale).map(saleFromSession);
  if(sales.length){const saved=await db.from('box_sales').upsert(sales,{onConflict:'id',ignoreDuplicates:false});if(saved.error)throw saved.error;}
  const now=new Date().toISOString(),more=page.has_more;
  if(more&&!page.data.length)throw Error('Stripe returned an empty page.');
  const result=await db.from('box_sync_state').update({cursor:more?page.data.at(-1).id:null,scan_before:more?until:null,last_success_at:now,...(!more?{last_complete_at:now}:{}),last_error:null,locked_until:null,lease:null}).eq('id',true).eq('lease',state.lease);
  if(result.error)throw result.error;
  return {saved:sales.length,scanned:page.data.length,more};
 }catch(e){await db.from('box_sync_state').update({last_error:'Stripe sync could not finish. It will retry automatically; you can also use Sync now.',locked_until:null,lease:null}).eq('id',true).eq('lease',state.lease);throw e;}
}
