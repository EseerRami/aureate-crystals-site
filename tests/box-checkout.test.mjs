import test from 'node:test';
import assert from 'node:assert/strict';
import {boxCheckout} from '../netlify/functions/mystery-box-checkout.mjs';
import {settleStock} from '../netlify/lib/stock.mjs';

function fixture() {
  let row;
  const created=[];
  const db={
    async getWithMetadata(){return structuredClone(row)},
    async setJSON(k,data,opts){
      if (row ? opts.onlyIfMatch!==row.etag : !opts.onlyIfNew) return {modified:false};
      row={data,etag:String(Number(row?.etag??0)+1)};
      return {modified:true};
    }
  };
  const stripe={
    accounts:{retrieve:async()=>({id:'acct_1TP2cd2X1245o9GQ'})},
    tax:{settings:{retrieve:async()=>({status:'active'})},
      registrations:{list:async()=>({data:[{country:'US',country_options:{us:{state:'CA'}}}]})}},
    checkout:{sessions:{create:async params=>{
      created.push(params);return {id:'s'+created.length,url:'https://checkout.stripe.test/session'};
    },retrieve:async id=>({id,status:'open'}),expire:async()=>{}}}
  };
  const call=(method='POST',preview=false)=>boxCheckout(new Request(
    'https://'+(preview?'preview.test':'aureatecrystals.com')+'/.netlify/functions/mystery-box-checkout',{method}),{
      env:{CONTEXT:preview?'deploy-preview':'production',STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_TEST_KEY:'sk_test_fixture'},
      ledger:mode=>{assert.equal(mode,preview?'test':'live');return db},
      client:key=>{assert.equal(key,preview?'sk_test_fixture':'sk_live_fixture');return stripe}
    });
  return {db,stripe,call,created};
}
test('box uses store seller, US shipping, automatic tax, receipt queue and ten-unit limit',async()=>{
  const {call,db,created}=fixture();
  assert.equal((await (await call('GET')).json()).remaining,10);
  assert.equal((await call()).status,303);
  const p=created[0];
  assert.equal(p.line_items[0].price_data.unit_amount,7999);
  assert.equal(p.shipping_options[0].shipping_rate_data.fixed_amount.amount,1000);
  assert.deepEqual(p.shipping_address_collection.allowed_countries,['US']);
  assert.equal(p.automatic_tax.enabled,true);
  assert.equal(p.metadata.stock_hold,'1');
  for(let n=0;n<2;n++)await settleStock(db,{id:'s1',status:'complete',payment_status:'paid'});
  const {data}=await db.getWithMetadata();
  assert.deepEqual(data.pendingReceipts,{s1:true});
  assert.equal(data.sold[p.metadata.box_edition],1);
  for(let n=0;n<9;n++)await call();
  assert.equal((await (await call('GET')).json()).remaining,0);
  assert.match((await call()).headers.get('location'),/unavailable/);
  assert.equal(created.length,10);
  await settleStock(db,{id:'s2',status:'expired'});
  assert.equal((await (await call('GET')).json()).remaining,1);
});
test('preview isolates test credentials and live checkout rejects another seller',async()=>{
  const {call,stripe,created}=fixture();
  stripe.accounts.retrieve=async()=>({id:'wrong'});
  assert.equal((await call()).status,503);
  assert.equal(created.length,0);
  assert.equal((await call('POST',true)).status,303);
  assert.equal(created.length,1);
});

test('canonical host without a build context uses live stock, previews stay isolated',async()=>{
  for(const [host,context,expected] of [['aureatecrystals.com',undefined,'live'],['www.aureatecrystals.com',undefined,'live'],['aureatecrystals.com','deploy-preview','test'],['other.netlify.app',undefined,'test']]){
    const response=await boxCheckout(new Request('https://'+host+'/'),{
      env:{CONTEXT:context,STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_TEST_KEY:'sk_test_fixture'},
      ledger(mode){assert.equal(mode,expected);return {getWithMetadata:async()=>null}},
      client(key){assert.equal(key,'sk_'+expected+'_fixture');return {}}
    });
    assert.deepEqual(await response.json(),{remaining:10,mode:expected});
  }
});
