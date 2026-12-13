export const ORDER_STATES=['planned','ordered','shipped','received','cancelled'];
export const FULFILLMENT_STATES=['unfulfilled','packed','shipped','cancelled'];
export const BOX_LINK='plink_1UUJWD2zHXwByD98nZVJDjNS';
export const BOX_LINKS=[BOX_LINK,'plink_1Ugz482zHXwByD98o4uwXZlL','plink_1UTBwZ2zHXwByD98CN4iKyFi','plink_1UTBnp2zHXwByD9835nC5OUP','plink_1UJyER2zHXwByD98KxykOFwP'];
export const SELLER_ACCOUNT='acct_1TwSV52zHXwByD98';
export function cents(value){if(!/^\d+(\.\d{1,2})?$/.test(String(value)))throw Error('Enter a positive amount with up to two decimal places.');const n=Math.round(Number(value)*100);if(!Number.isSafeInteger(n)||n>100000000)throw Error('Amount is too large.');return n;}
function text(v,max,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Check the required text fields.');return v.trim();}
export function purchaseInput(b){
 const date=text(b.ordered_on,10,true);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error('Choose a valid order date.');
 if(!ORDER_STATES.includes(b.status)||typeof b.paid!=='boolean')throw Error('Choose order and payment status.');
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>50)throw Error('Add between 1 and 50 items.');
 const items=b.items.map(i=>{const quantity=Number(i.quantity);if(!Number.isInteger(quantity)||quantity<1||quantity>1000000)throw Error('Quantity must be a whole number greater than zero.');if(i.id&&!/^[0-9a-f-]{36}$/i.test(i.id))throw Error('Invalid material reference.');return {id:i.id||crypto.randomUUID(),name:text(i.name,160,true),quantity,cost_cents:cents(i.cost)};});
 if(new Set(items.map(i=>i.id)).size!==items.length)throw Error('Materials need unique references.');
 const shipping_cents=cents(b.shipping),tax_cents=cents(b.tax),total_cents=items.reduce((n,i)=>n+i.cost_cents,shipping_cents+tax_cents);
 if(total_cents>100000000)throw Error('Order total is too large.');
 const url=text(b.url||'',1000);if(url&&!/^https?:\/\//i.test(url))throw Error('Supplier link must start with https:// or http://.');
 return {supplier:text(b.supplier,160,true),reference:text(b.reference||'',100),ordered_on:date,status:b.status,paid:b.paid,items,shipping_cents,tax_cents,total_cents,url,notes:text(b.notes||'',3000)};
}
export function totals(purchases,sales){
 const sum=(a,key)=>a.reduce((n,r)=>n+Number(r[key]||0),0);
 const active=purchases.filter(p=>p.status!=='cancelled');const paid=purchases.filter(p=>p.paid);
 const receipts=sum(sales,'total_cents')-sum(sales,'refunded_cents');const tax=sum(sales,'tax_cents');
 const fees=sum(sales,'fee_cents');const postage=sum(sales,'postage_cents');const costs=sum(paid,'total_cents');
 return {receipts,tax,fees,postage,costs,balance:receipts-tax-fees-postage-costs,unpaid:sum(active.filter(p=>!p.paid),'total_cents'),pending:active.filter(p=>['ordered','shipped'].includes(p.status)).length,unfulfilled:sales.filter(s=>s.fulfillment==='unfulfilled'&&s.refunded_cents<s.total_cents).length,unknownFees:sales.filter(s=>s.fee_cents==null).length};
}
export function saleFromSession(s){
 const pi=typeof s.payment_intent==='object'?s.payment_intent:null;const charge=typeof pi?.latest_charge==='object'?pi.latest_charge:null;const bt=typeof charge?.balance_transaction==='object'?charge.balance_transaction:null;
 return {id:s.id,stripe_account:SELLER_ACCOUNT,paid_at:new Date(s.created*1000).toISOString(),customer:s.customer_details?.name||'',email:s.customer_details?.email||'',currency:s.currency,total_cents:s.amount_total||0,tax_cents:s.total_details?.amount_tax||0,shipping_cents:s.total_details?.amount_shipping||0,refunded_cents:charge?.amount_refunded||0,fee_cents:bt?.currency==='usd'?bt.fee:null,payment_intent:pi?.id||s.payment_intent||'',payment_status:s.payment_status,imported_at:new Date().toISOString()};
}
