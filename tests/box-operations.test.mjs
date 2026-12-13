import test from 'node:test';import assert from 'node:assert/strict';
import {purchaseInput,cents,totals,saleFromSession} from '../box-dashboard/shared/box-operations.mjs';
import handler from '../netlify/functions/box-operations.mjs';
const order={supplier:'Paper',reference:'123',ordered_on:'2026-09-28',status:'ordered',paid:true,items:[{name:'Stickers',quantity:'100',cost:'12.34'}],shipping:'5.99',tax:'1.00',notes:'',url:''};
test('Landed costs use integer cents and line totals, not unit costs',()=>{assert.equal(purchaseInput(order).total_cents,1933);assert.equal(cents('0.29'),29);for(const bad of ['-2','NaN','1.999','Infinity'])assert.throws(()=>cents(bad));assert.throws(()=>purchaseInput({...order,items:[{name:'Item',quantity:0,cost:'4'}]}));assert.throws(()=>purchaseInput({...order,ordered_on:'2026-02-30'}));assert.throws(()=>purchaseInput({...order,url:'javascript:alert(1)'}));});
test('Cash totals exclude unpaid purchases but do not assume a cancelled paid purchase was refunded',()=>{const paid=purchaseInput(order);const t=totals([paid,{...paid,paid:false},{...paid,status:'cancelled'}],[{total_cents:3000,refunded_cents:500,tax_cents:200,fee_cents:100,postage_cents:600,fulfillment:'unfulfilled'}]);assert.equal(t.costs,3866);assert.equal(t.receipts,2500);assert.equal(t.balance,-2266);assert.equal(t.unpaid,1933);});
test('Stripe normalization excludes fulfillment data and handles missing fees',()=>{const s=saleFromSession({id:'cs_test',created:1,currency:'usd',amount_total:3000,total_details:{amount_tax:200},payment_intent:{id:'pi_test',latest_charge:{amount_refunded:500,balance_transaction:{fee:100,currency:'usd'}}}});assert.equal(s.fee_cents,100);assert.equal(s.refunded_cents,500);assert.equal('fulfillment' in s,false);assert.equal('postage_cents' in s,false);assert.equal(saleFromSession({created:1}).fee_cents,null);});
test('Private endpoint denies requests without authentication',async()=>{const r=await handler(new Request('https://claircircle.com/.netlify/functions/box-operations'));assert.equal(r.status,401);});
test('Verified non-owner users cannot access operations',async()=>{
 const previous=globalThis.fetch;const oldUrl=process.env.BOX_SUPABASE_URL,oldKey=process.env.BOX_SUPABASE_SERVICE_ROLE_KEY;
 process.env.BOX_SUPABASE_URL='https://auth-test.supabase.co';process.env.BOX_SUPABASE_SERVICE_ROLE_KEY='test-service';
 globalThis.fetch=async()=>new Response(JSON.stringify({id:'other-user',email:'other@example.com',app_metadata:{circle_role:'admin'}}),{headers:{'Content-Type':'application/json'}});
 try{const r=await handler(new Request('https://claircircle.com/.netlify/functions/box-operations',{headers:{Authorization:'Bearer test'}}));assert.equal(r.status,403);}
 finally{globalThis.fetch=previous;if(oldUrl===undefined)delete process.env.BOX_SUPABASE_URL;else process.env.BOX_SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.BOX_SUPABASE_SERVICE_ROLE_KEY;else process.env.BOX_SUPABASE_SERVICE_ROLE_KEY=oldKey;}
});
test('Verified box managers can read operations through the authenticated endpoint',async()=>{
 const previous=globalThis.fetch;const oldUrl=process.env.BOX_SUPABASE_URL,oldKey=process.env.BOX_SUPABASE_SERVICE_ROLE_KEY;
 process.env.BOX_SUPABASE_URL='https://auth-test.supabase.co';process.env.BOX_SUPABASE_SERVICE_ROLE_KEY='test-service';
 globalThis.fetch=async input=>new Response(JSON.stringify(String(input).includes('/auth/v1/user')?{id:'box-manager',email:'manager@example.com',email_confirmed_at:'2026-10-03',app_metadata:{box_operations:true}}:[]),{headers:{'Content-Type':'application/json'}});
 try{const r=await handler(new Request('https://claircircle.com/.netlify/functions/box-operations',{headers:{Authorization:'Bearer test'}}));assert.equal(r.status,200);const body=await r.json();assert.deepEqual(body.boxes,[]);assert.deepEqual(body.sales,[]);}
 finally{globalThis.fetch=previous;if(oldUrl===undefined)delete process.env.BOX_SUPABASE_URL;else process.env.BOX_SUPABASE_URL=oldUrl;if(oldKey===undefined)delete process.env.BOX_SUPABASE_SERVICE_ROLE_KEY;else process.env.BOX_SUPABASE_SERVICE_ROLE_KEY=oldKey;}
});
