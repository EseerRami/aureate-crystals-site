import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {getStore} from '@netlify/blobs';

function signature(card){
  const key=process.env.THERAPY_CARD_SECRET || process.env.STRIPE_SECRET_KEY || process.env.STRIPE_TEST_KEY;
  if(!key) throw Error('Card signing unavailable');
  return createHmac('sha256',key).update('aureate-therapy-card-v1\n').update(JSON.stringify(card)).digest('hex');
}
export function issueCard(stone,entry,reflection){
  const card={productId:stone.productId,variant:stone.variantName||'',name:stone.name,
    reflection,reason:entry.reason,affirmation:entry.affirmation,practice:entry.practice,hz:stone.hz};
  return {card,signature:signature(card)};
}
export function selectedCards(items){
  return items.filter(item=>item.therapyCard).map(item=>{
    const {card,signature:stamp}=item.therapyCard;
    if(!card || card.productId!==item.id || card.variant!==(item.variantName||'') ||
       typeof stamp!=='string'||!/^[0-9a-f]{64}$/.test(stamp)||
       !timingSafeEqual(Buffer.from(stamp,'hex'),Buffer.from(signature(card),'hex')))throw Error('Invalid therapy card');
    return {...card,quantity:item.qty||1};
  });
}
const store=mode=>getStore({name:'therapy-orders-'+mode,consistency:'strong'});
export async function saveCards(mode,cards){
  const id=randomUUID();
  await store(mode).setJSON('cards/'+id,cards);
  return id;
}
function formatCards(cards){
  return cards.map(c=>[c.name+' × '+c.quantity,'Affirmation: '+c.affirmation,
    'Recommended listening frequency: '+c.hz+' Hz','Meditation: '+c.practice,
    'Recommendation: '+c.reason,'Personal reflection: '+c.reflection].join('\n')).join('\n\n');
}
export async function bindCards(mode,id,session){
  await store(mode).set('session/'+id,session);
}
export async function readOrderCard(mode,id,stripe,orders=store){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return null;
  const db=orders(mode);
  const sessionId=await db.get('session/'+id);
  if(!sessionId)return null;
  const session=await stripe.checkout.sessions.retrieve(sessionId);
  if(session.metadata?.therapy_cards!==id || session.livemode!==(mode==='live') ||
    session.status!=='complete' || !['paid','no_payment_required'].includes(session.payment_status))return null;
  const cards=await db.get('cards/'+id,{type:'json'});
  return cards?.length ? formatCards(cards) : null;
}
export async function deliverCards(session,orders=store,send=fetch){
  if(!session.livemode || !['paid','no_payment_required'].includes(session.payment_status) || !session.metadata?.therapy_cards)return;
  const db=orders('live'),sent='sent/'+session.id;
  if(await db.get(sent))return;
  const cards=await db.get('cards/'+session.metadata.therapy_cards,{type:'json'});
  if(!cards?.length)throw Error('Order cards unavailable');
  const response=await send('https://api.resend.com/emails',{method:'POST',headers:{
    Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'therapy-'+session.id
  },body:JSON.stringify({from:process.env.GIFT_CARD_FROM_EMAIL||process.env.ORDER_FROM_EMAIL||'Aureate Crystals <giftcards@gifts.aureatecrystals.com>',
    to:['aureatecrystals@gmail.com'],subject:'Crystal Therapy · affirmation cards for '+(session.customer_details?.name||session.id),
    text:['Order '+session.id,session.customer_details?.name||'',formatCards(cards)].filter(Boolean).join('\n\n')})});
  if(!response.ok)throw Error('Card email pending');
  await db.set(sent,'delivered');
}
