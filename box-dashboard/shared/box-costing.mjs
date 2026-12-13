import {cents} from './box-operations.mjs';
export const FOUNDING_BOX='00000000-0000-4000-8000-000000000001';
export const isId=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export function boxInput(b){
 if(typeof b.name!=='string'||!b.name.trim()||b.name.length>160||typeof b.notes!=='string'||b.notes.length>3000)throw Error('Enter a box name and shorter notes.');
 const planned_units=Number(b.planned_units);if(!Number.isInteger(planned_units)||planned_units<1||planned_units>100000)throw Error('Planned quantity must be a whole number from 1 to 100,000.');
 let income_tax_bps=null;if(b.income_tax_rate!==''&&b.income_tax_rate!=null){income_tax_bps=cents(b.income_tax_rate);if(income_tax_bps>10000)throw Error('Tax reserve percentage must be between 0 and 100.');}
 if(!Array.isArray(b.recipe)||b.recipe.length>50||typeof b.costing_complete!=='boolean')throw Error('Check the material list.');
 const recipe=b.recipe.map(r=>{const quantity=Number(r.quantity);if(!isId(r.purchase_id)||!isId(r.item_id)||!Number.isFinite(quantity)||quantity<=0||quantity>1000000||Math.abs(quantity*1000-Math.round(quantity*1000))>.000001)throw Error('Choose a material and a quantity greater than zero (up to three decimal places).');return {purchase_id:r.purchase_id,item_id:r.item_id,quantity};});
 if(new Set(recipe.map(r=>r.purchase_id+':'+r.item_id)).size!==recipe.length)throw Error('Combine duplicate material lines.');
 if(b.costing_complete&&!recipe.length)throw Error('Add materials before marking the list complete.');
 return {name:b.name.trim(),notes:b.notes.trim(),planned_units,price_cents:cents(b.price),shipping_charge_cents:cents(b.shipping_charge),estimated_postage_cents:cents(b.estimated_postage),estimated_fee_cents:cents(b.estimated_fee),overhead_cents:cents(b.overhead),income_tax_bps,recipe,costing_complete:b.costing_complete};
}
// Preserve fractional cents in allocations; round only the displayed/aggregate totals.
export function materialLots(purchases){return purchases.flatMap(p=>{const subtotal=p.items.reduce((n,i)=>n+i.cost_cents,0),units=p.items.reduce((n,i)=>n+i.quantity,0),shared=p.shipping_cents+p.tax_cents;return p.items.map(i=>({...i,purchase_id:p.id,supplier:p.supplier,reference:p.reference,status:p.status,ordered_on:p.ordered_on,unit_cost:i.cost_cents/i.quantity+shared*(subtotal?i.cost_cents/subtotal:i.quantity/units)/i.quantity}));});}
export function costBox(box,purchases,sales){
 const lots=materialLots(purchases),lines=box.recipe.map(r=>{const lot=lots.find(l=>l.purchase_id===r.purchase_id&&l.id===r.item_id);return {...r,lot,line_cost:lot&&lot.status!=='cancelled'?lot.unit_cost*r.quantity:null};});
 const complete=box.costing_complete&&lines.length>0&&lines.every(l=>l.line_cost!=null);const rawMaterial=lines.reduce((n,l)=>n+(l.line_cost||0),0),unitMaterials=Math.round(rawMaterial);
 const assigned=sales.filter(s=>s.box_id===box.id);const sum=key=>assigned.reduce((n,s)=>n+Number(s[key]||0),0);
 const units=sum('units'),costUnits=sum('cost_units'),tax=sum('tax_cents'),refunds=sum('refunded_cents');
 const revenue=sum('total_cents')-refunds-tax;
 const materialCost=Math.round(rawMaterial*costUnits),postage=assigned.reduce((n,s)=>n+(s.postage_recorded?s.postage_cents:box.estimated_postage_cents*s.cost_units),0);
 const fees=assigned.reduce((n,s)=>n+(s.fee_cents==null?box.estimated_fee_cents:s.fee_cents),0),overhead=box.overhead_cents*costUnits;
 const profit=complete?revenue-materialCost-postage-fees-overhead:null;
 const reserve=profit!=null&&box.income_tax_bps!=null?Math.round(Math.max(0,profit)*box.income_tax_bps/10000):null;
 const projectedProfit=complete?box.price_cents+box.shipping_charge_cents-unitMaterials-box.estimated_postage_cents-box.estimated_fee_cents-box.overhead_cents:null;
 const projectedTax=projectedProfit!=null&&box.income_tax_bps!=null?Math.round(Math.max(0,projectedProfit)*box.income_tax_bps/10000):null;
 return {lines,complete,unitMaterials,rawMaterial,assigned,units,costUnits,revenue,tax,refunds,materialCost,postage,fees,overhead,profit,reserve,projectedProfit,projectedTax,estimatedPostage:assigned.filter(s=>!s.postage_recorded&&s.cost_units>0).length,estimatedFees:assigned.filter(s=>s.fee_cents==null).length};
}
export function materialDemand(boxes,purchases){const lots=materialLots(purchases);return lots.map(l=>{const uses=boxes.flatMap(b=>b.recipe.filter(r=>r.purchase_id===l.purchase_id&&r.item_id===l.id).map(r=>({box:b.name,quantity:r.quantity*b.planned_units})));const needed=uses.reduce((n,u)=>n+u.quantity,0);return {...l,uses,needed,shortfall:Math.max(0,needed-l.quantity)};}).filter(l=>l.uses.length);}
