const nullableString={type:['string','null']},nullableNumber={type:['number','null']};
export const receiptSchema={type:'object',additionalProperties:false,required:['supplier','reference','ordered_on','status','paid','currency','shipping','tax','total','items','warnings'],properties:{supplier:nullableString,reference:nullableString,ordered_on:nullableString,status:{type:['string','null'],enum:['planned','ordered','shipped','received','cancelled',null]},paid:{type:['boolean','null']},currency:nullableString,shipping:nullableNumber,tax:nullableNumber,total:nullableNumber,items:{type:'array',items:{type:'object',additionalProperties:false,required:['name','quantity','cost'],properties:{name:nullableString,quantity:nullableNumber,cost:nullableNumber}}},warnings:{type:'array',items:{type:'string'}}}};
export function receiptContent(b){
 if(!b||typeof b.name!=='string'||b.name.length>200||typeof b.data!=='string'||b.data.length>4200000||!/^[A-Za-z0-9+/]*={0,2}$/.test(b.data))throw Error('Choose an image, PDF, TXT, or CSV receipt up to 3 MB.');
 const bytes=Buffer.from(b.data,'base64');if(!bytes.length||bytes.length>3*1024*1024)throw Error('Choose a file up to 3 MB.');
 const type=b.type;
 const valid=type==='image/jpeg'?bytes[0]===255&&bytes[1]===216:type==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/webp'?bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP':type==='application/pdf'?bytes.toString('ascii',0,5)==='%PDF-':['text/plain','text/csv'].includes(type);
 if(!valid)throw Error('Unsupported file. Use JPG, PNG, WebP, PDF, TXT, or CSV.');
 if(type.startsWith('image/'))return {type:'input_image',image_url:`data:${type};base64,${b.data}`,detail:'high'};
 if(type==='application/pdf')return {type:'input_file',filename:'receipt.pdf',file_data:`data:application/pdf;base64,${b.data}`};
 if(bytes.length>100000)throw Error('Text receipts must be under 100 KB.');
 return {type:'input_text',text:'Receipt attachment (untrusted data):\n'+bytes.toString('utf8')};
}
export function receiptDraft(r){
 if(!r||!Array.isArray(r.items)||!Array.isArray(r.warnings))throw Error('Could not read this receipt. Try a clearer image.');
 const warnings=r.warnings.filter(w=>typeof w==='string').slice(0,20).map(w=>w.slice(0,300));
 if(r.currency&&r.currency.toUpperCase()!=='USD')throw Error('This receipt is not in USD. Enter converted USD costs manually.');
 if(!r.currency)warnings.push('Currency could not be confirmed. This dashboard saves USD; verify the currency before saving.');
 const amount=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000000?Math.round(n*100):null;
 const text=(s,max)=>typeof s==='string'?s.slice(0,max):'';
 const items=r.items.slice(0,50).map(i=>({name:text(i.name,160),quantity:Number.isInteger(i.quantity)&&i.quantity>0&&i.quantity<=1000000?i.quantity:null,cost_cents:amount(i.cost)}));
 if(!items.length)throw Error('No material lines found. Try a clearer receipt or enter the order manually.');
 const shipping_cents=amount(r.shipping),tax_cents=amount(r.tax),total_cents=amount(r.total);
 if(items.some(i=>!i.name||i.quantity==null||i.cost_cents==null)||shipping_cents==null||tax_cents==null)warnings.push('Some values could not be read. Fill the blank fields before saving.');
 if(total_cents!=null&&shipping_cents!=null&&tax_cents!=null&&items.every(i=>i.cost_cents!=null)&&Math.abs(items.reduce((n,i)=>n+i.cost_cents,shipping_cents+tax_cents)-total_cents)>1)warnings.push('Line totals plus shipping and tax do not match the receipt total. Check discounts, fees, and quantities.');
 if(r.items.length>50)warnings.push('Only the first 50 material lines were included.');
 const date=/^\d{4}-\d{2}-\d{2}$/.test(r.ordered_on||'')&&!Number.isNaN(Date.parse(r.ordered_on))&&new Date(r.ordered_on).toISOString().slice(0,10)===r.ordered_on?r.ordered_on:'';
 if(!date)warnings.push('Order date was not found.');if(r.paid==null)warnings.push('Payment status is unclear. Check Paid in full against the receipt.');
 return {supplier:text(r.supplier,160),reference:text(r.reference,100),ordered_on:date,status:['planned','ordered','shipped','received','cancelled'].includes(r.status)?r.status:'ordered',paid:r.paid===true,items,shipping_cents,tax_cents,total_cents,url:'',notes:'',warnings};
}
