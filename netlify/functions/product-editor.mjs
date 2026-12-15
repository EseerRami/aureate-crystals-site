import {allListings,originalListing,resolveListing} from '../lib/listing-visibility.mjs';
import {createHash} from 'node:crypto';
import {requireInventoryAdmin} from '../lib/inventory-auth.mjs';
import {inventoryStore, parseItemNumber, checkItemNumber, productFields, rasterType, maxPhotoBytes} from '../lib/inventory-store.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const version=p=>hash(JSON.stringify(p));
// Item numbers live on the private record, outside the storefront product.
const editorView=(product,number)=>{
 const data=number?{...product,itemNumber:number}:product;
 return {...data,version:version(data)};
};
const reply=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store'}});
const prefix='/.netlify/functions/product-editor?photo=';
const check=(test,message)=>{if(!test)throw Object.assign(Error(message),{inventoryValidation:true,status:400})};
export default function handler(req){
 return serveEditor(req,requireInventoryAdmin,inventoryStore);
}
export async function serveEditor(req,authorize,getStore){
 const photo=new URL(req.url).searchParams.get('photo');
 try{
 if(photo!==null && req.method==='GET'){
   if(!/^[a-f0-9]{64}$/.test(photo))return new Response(null,{status:404});
   const data=await getStore(req).getWithMetadata('edit-images/'+photo,{type:'arrayBuffer'});
   return data?new Response(data.data,{headers:{'Content-Type':data.metadata.type,'Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff'}}):new Response(null,{status:404});
 }
 await authorize(req);
 const store=getStore(req);
 if(req.method==='PUT'){
   if(Number(req.headers.get('content-length'))>maxPhotoBytes)return reply({error:'Photo exceeds 4 MB.'},413);
   const b=Buffer.from(await req.arrayBuffer());check(b.length>0&&b.length<=maxPhotoBytes,'Choose a photo under 4 MB.');
   const type=rasterType(b);check(type && type===req.headers.get('content-type'),'Use a JPEG, PNG or WebP photo.');
   const digest=hash(b);await store.set('edit-images/'+digest,b,{onlyIfNew:true,metadata:{type}});return reply({url:prefix+digest});
 }
 const key='catalog/v1';
 if(req.method==='GET'){const rows=await store.get(key,{type:'json'})||[];const numbers=new Map(rows.map(r=>[r.product.id,r.itemNumber]));return reply(allListings(rows.map(r=>r.product)).map(p=>editorView(p,numbers.get(p.id))))}
 if(req.method==='PATCH'){
   const {id,available,version:expected}=await req.json();
   check(typeof available==='boolean','Choose Draft or Published.');
   const snapshot=await store.getWithMetadata(key,{type:'json'}),rows=snapshot?.data??[];
   const row=rows.find(entry=>entry.product.id===id);
   const current=resolveListing(id,row?.product);
   if(!current)return reply({error:'Listing unavailable.'},404);
   if(editorView(current,row?.itemNumber).version!==expected)return reply({error:'Listing changed. Reload before saving.'},409);
   const product={...current,available};
   if(row)row.product=product;else rows.push({product,images:[]});
   const guard=snapshot?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true};
   const saved=await store.setJSON(key,rows,guard);
   return saved.modified?reply(editorView(product,row?.itemNumber)):reply({error:'Inventory changed. Reload and retry.'},409);
 }
 if(req.method!=='POST')return reply({error:'Method unavailable.'},405);
 const body=await req.json(),p=body.product;
 const snapshot=await store.getWithMetadata(key,{type:'json'}),rows=snapshot?.data||[],row=rows.find(r=>r.product.id===p?.id);
 const old=resolveListing(p?.id,row?.product);
 if(!old)return reply({error:'Listing unavailable.'},404);
 if(body.version!==editorView(old,row?.itemNumber).version)return reply({error:'Another edit was saved. Reload the list before editing again.'},409);
 const number=parseItemNumber(p.itemNumber ?? row?.itemNumber);
 checkItemNumber(rows,number,old.id);
 check(Number.isSafeInteger(p.stock)&&p.stock>=0,'Check inventory quantity.');
 const fields=productFields({...p,oneOfAKind:old.oneOfAKind,stock:p.stock||1,chakra:p.chakra.map(v=>v.trim().toLowerCase().replaceAll(' ','-'))});
 const allowed=new Set([old.image,...old.photos||[],...(old.variations||[]).flatMap(v=>[v.image,...v.extraImages||[]])]);
 const imgs=new Set();function photoUrl(url){check(typeof url==='string'&&(allowed.has(url)||url.startsWith(prefix)&&/^[a-f0-9]{64}$/.test(url.slice(prefix.length))),'Invalid listing photo.');imgs.add(url);return url}
 check(Array.isArray(p.photos)&&p.photos.length<=100,'Too many photos.');
 if(p.available!==undefined)check(typeof p.available==='boolean','Choose Draft or Published.');
 const product={...old,...fields,id:old.id,stock:p.stock,available:p.available??old.available,image:photoUrl(p.image),photos:p.photos.filter(v=>v!==p.image).map(photoUrl)};
 if(old.variations){
  check(old.variations.length===p.variations?.length,'Check the list of pieces.');
  product.variations=old.variations.map((v,i)=>{const n=p.variations[i];check(n.label===v.label&&Number.isSafeInteger(n.stock)&&n.stock>=0&&Number.isFinite(n.price)&&n.price>0&&n.price<=999999.99&&n.price===Number(n.price.toFixed(2)),'Check piece price and quantity.');
   check(Array.isArray(n.extraImages||[])&&(n.extraImages||[]).length<=3,'Choose up to four photos per piece.');
   return {...v,price:n.price,stock:n.stock,image:photoUrl(n.image),extraImages:(n.extraImages||[]).map(photoUrl)}});
  product.stock=product.variations.reduce((n,v)=>n+v.stock,0);product.price=Math.min(...product.variations.map(v=>v.price));
 }
 for(const u of imgs)if(!allowed.has(u))check(await store.getMetadata('edit-images/'+u.slice(prefix.length)),'Upload the new photo again.');
 if(originalListing(old.id))product.editedOriginal=true;
 const record=row ?? {images:[]};
 record.product=product;
 if(number)record.itemNumber=number;else delete record.itemNumber;
 if(!row)rows.push(record);
 const result=await store.setJSON(key,rows,snapshot?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true});return result.modified?reply(editorView(product,number)):reply({error:'Inventory changed. Reload and retry.'},409);
 }catch(e){return reply({error:e.inventoryValidation||[401,403].includes(e.status)?e.message:'Could not access inventory. Try again.'},e.status||503)}
}
