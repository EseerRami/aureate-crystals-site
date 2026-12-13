
import { getStore } from '@netlify/blobs';
import { requireInventoryAdmin } from '../lib/inventory-auth.mjs';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const sessionId=/^cs_live_[a-zA-Z0-9]+$/;
import { shippable, notifyShipment } from '../lib/order-mail.mjs';
function summarize(s,fulfillment){
  const shipping=s.collected_information?.shipping_details || s.shipping_details;
  return {id:s.id,date:s.created*1000,name:shipping?.name || s.customer_details?.name || 'Customer',
    email:s.customer_details?.email, address:shipping?.address,total:s.amount_total,currency:s.currency,fulfillment};
}
export default async function orders(request){
  try{await requireInventoryAdmin(request)}catch(e){return reply({error:e.message},e.status||503)}
  if(!['GET','POST'].includes(request.method))return reply({error:'Method unavailable.'},405);
  const url=new URL(request.url);
  if(!['aureatecrystals.com','www.aureatecrystals.com','aureatecrystals.netlify.app'].includes(url.hostname))return reply({error:'Live orders are available only on the shop domain.'},403);
  try{
    async function sessions(path='',params={}){
      const url=new URL('https://api.stripe.com/v1/checkout/sessions'+path);
      url.search=new URLSearchParams(params).toString();
      const r=await fetch(url,{headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,'Stripe-Version':'2024-11-20.acacia'},redirect:'error',signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error('Order lookup unavailable');
      return r.json();
    }
    const store=getStore({name:'aureate-order-fulfillment',consistency:'strong'});
    const id=url.searchParams.get('id');
    if(id&&!sessionId.test(id))return reply({error:'Invalid order.'},400);
    if(!id){
      if(request.method!=='GET')return reply({error:'Choose an order.'},400);
      const cursor=url.searchParams.get('after');
      if(cursor&&!sessionId.test(cursor))return reply({error:'Invalid page.'},400);
      const page=await sessions('',{status:'complete',limit:25,...(cursor?{starting_after:cursor}:{})});
      const list=await Promise.all(page.data.filter(shippable).map(async s=>summarize(s,await store.get(s.id,{type:'json'}))));
      return reply({orders:list,next:page.has_more?page.data.at(-1).id:null});
    }
    const session=await sessions('/'+id);
    if(!shippable(session))return reply({error:'Shipping order unavailable.'},404);
    async function loadLines(){
      const items=[];
      let after=null;
      do {
        const page=await sessions('/'+id+'/line_items',{limit:100,...(after?{starting_after:after}:{})});
        items.push(...page.data);
        after=page.has_more?page.data.at(-1).id:null;
      }while(after);
      return items;
    }
    if(request.method==='GET'){
      const items=(await loadLines()).map(line=>({name:line.description,quantity:line.quantity}));
      return reply({...summarize(session,await store.get(id,{type:'json'})),items});
    }
    const body=await request.json().catch(()=>null);
    const tracking=typeof body?.tracking==='string'?body.tracking.trim():'';
    if(!/^[A-Za-z0-9][A-Za-z0-9 -]{2,79}$/.test(tracking))return reply({error:'Enter a tracking number using letters, digits, spaces or hyphens.'},400);
    const previous=await store.getWithMetadata(id,{type:'json'});
    if(previous?.data.tracking===tracking)return reply(await notifyShipment(store,session,previous.data,loadLines));
    if((body.version??null)!==(previous?.data.version??null))return reply({error:'This order changed. Reopen it to see the latest tracking.'},409);
    const fulfillment={tracking,emailPending:true,completedAt:previous?.data.completedAt||new Date().toISOString(),version:crypto.randomUUID()};
    const write=await store.setJSON(id,fulfillment,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
    return write.modified?reply(await notifyShipment(store,session,fulfillment,loadLines)):reply({error:'This order changed. Reopen it before saving.'},409);
  }catch{return reply({error:'Could not access this order. Please try again.'},503)}
}
