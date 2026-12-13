import test from 'node:test';
import assert from 'node:assert/strict';
import {sendOrderMail,receipt} from '../netlify/lib/order-mail.mjs';
import {californiaTaxReady} from '../netlify/lib/shop-tax.mjs';

const session = {
  id:'cs_live_12345678',status:'complete',payment_status:'paid',livemode:true,
  success_url:'https://aureatecrystals.com/?checkout=success',currency:'usd',
  customer_details:{email:'buyer@example.com'},
  shipping_details:{name:'Sample Buyer',address:{line1:'1 Sample Road',city:'Test',state:'CA',postal_code:'90001',country:'US'}},
  amount_subtotal:2000,total_details:{amount_discount:200,amount_shipping:1000,amount_tax:150},amount_total:2950
};
const items = [{quantity:2,description:'Bracelet - Piece A',amount_subtotal:2000}];
test('confirmation itemizes payment and shipping details',()=>{
  const {subject,text}=receipt(session,items);
  assert.match(subject,/#12345678/);
  for (const detail of ['2 × Bracelet - Piece A','1 Sample Road','CA 90001','$20.00','$2.00','$10.00','$1.50','$29.50']) assert.ok(text.includes(detail));
});
test('paid order and shipment send once per recipient across retries',async t=>{
  const original=process.env.RESEND_API_KEY;
  t.after(()=>{if(original===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=original});
  process.env.RESEND_API_KEY='mock';
  const markers=new Map(), messages=[];
  const send=async (_url,options)=>{
    const body=JSON.parse(options.body);
    assert.equal(body.to.length,1);
    messages.push(body);
    return {ok:messages.length!==2};
  };
  const deliver=(tracking='',s=session)=>sendOrderMail(s,async()=>items,tracking,markers,send);
  await deliver('',{...session,payment_status:'unpaid'});
  await deliver('',{...session,livemode:false});
  assert.equal(messages.length,0);
  await assert.rejects(deliver());
  await deliver();
  await deliver();
  assert.deepEqual(messages.map(m=>m.to[0]),['buyer@example.com','aureatecrystals@gmail.com','aureatecrystals@gmail.com']);
  await deliver('9400 1111');
  await deliver('94001111');
  assert.equal(messages.length,5);
  assert.match(messages[3].text,/Tracking number: 9400 1111/);
  await deliver('94002222');
  assert.equal(messages.length,7);
});
test('automatic tax requires active settings and California registration',async()=>{
  const registrations=[];
  const stripe={tax:{settings:{retrieve:async()=>({status:'active'})},registrations:{list:async()=>({data:registrations})}}};
  assert.equal(await californiaTaxReady(stripe),false);
  registrations.push({country:'US',country_options:{us:{state:'CA'}}});
  assert.equal(await californiaTaxReady(stripe),true);
});
