const $=id=>document.getElementById(id);
const make=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
const origin='https://aureatecrystals.com';
const imageUrl=src=>src.startsWith('data:')?src:new URL(src,origin).href;
let catalog,options;
let liveStock = {};
async function refreshStock() {
 const response = await fetch('/.netlify/functions/create-checkout?stock=1',{cache:'no-store'});
 if (!response.ok) throw Error('Could not load current inventory. Please reload.');
 liveStock = (await response.json()).stock;
}
function availability(p) {
 if (p.available === false) return 'Draft';
 const units = liveStock[p.id];
 return units == null ? 'Stock unavailable' : units + ' available';
}
let view='all';
function addListingViews(){
 const group=make('div');group.setAttribute('role','group');group.setAttribute('aria-label','Listing status');
 for(const [value,label] of [['all','All products'],['published','Published'],['draft','Drafts']]){
  const button=make('button',label);button.type='button';button.setAttribute('aria-pressed',String(view===value));
  button.onclick=()=>{view=value;for(const item of group.children)item.setAttribute('aria-pressed',String(item===button));showList()};
  group.append(button);
 }
 $('list').prepend(group);
}
const service='/.netlify/functions/product-editor';
async function api(method='GET',body,type){
 const user=window.netlifyIdentity.currentUser();
 if(!user)throw Error('Sign in with your inventory account.');
 const token=await user.jwt();
 const r=await fetch(service,{method,headers:{Authorization:'Bearer '+token,...(type?{'Content-Type':type}:{})},body,cache:'no-store'});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Could not save inventory.');return data;
}
async function saveProduct(p,version){
 const product=structuredClone(p),uploads=new Map();
 async function photo(src){if(!src.startsWith('data:'))return src;
 if(!uploads.has(src)){const blob=await(await fetch(src)).blob();uploads.set(src,(await api('PUT',blob,blob.type)).url)}return uploads.get(src)}
 product.image=await photo(product.image);
 for(let i=0;i<product.photos.length;i++)product.photos[i]=await photo(product.photos[i]);
 for(const v of product.variations||[]){v.image=await photo(v.image);for(let i=0;i<(v.extraImages||[]).length;i++)v.extraImages[i]=await photo(v.extraImages[i]);}
 return api('POST',JSON.stringify({product,version}),'application/json');
}
function showList(){
 const query=$('search').value.trim().toLowerCase();
 const matches=catalog.filter(p=>(view==='all'||(view==='draft')===(p.available===false))&&(p.name+' '+(p.itemNumber||'')+' '+p.id.replaceAll('-',' ')).toLowerCase().includes(query)).sort((a,b)=>a.name.localeCompare(b.name));
 $('count').textContent=matches.length+' of '+catalog.length+' products';$('rows').replaceChildren();
 for(const p of matches){
 const btn=make('button');btn.className='product';btn.type='button';const img=make('img');img.src=imageUrl(p.image);img.alt='';img.loading='lazy';
 const info=make('span',p.name);if(p.itemNumber)info.append(make('small','Item #'+p.itemNumber));info.append(make('small',(p.variations?.length?'From ':'')+'$'+Number(p.price).toFixed(2)+' · '+availability(p)));
 btn.append(img,info,make('b','Edit'));btn.onclick=()=>editProduct(p);$('rows').append(btn);}
 $('detail').hidden=true;$('list').hidden=false;
}
function field(parent,label,value,onChange,type='text'){
 const wrap=make('label',label),el=make(type==='textarea'?'textarea':'input');
 if(type!=='textarea')el.type=type;else el.rows=5;
 el.value=value??'';el.oninput=()=>onChange(el.value);wrap.append(el);parent.append(wrap);return el;
}
function checks(parent,label,entries,current,update){
 const group=make('details'),box=make('div');box.className='choices';group.append(make('summary',label),box);
 const values=new Set(current||[]),choices=new Map(entries.map(e=>typeof e==='string'?[e,e]:[e.value,e.label]));
 for(const v of values)if(!choices.has(v))choices.set(v,v);
 for(const [v,name] of choices){const lbl=make('label'),cb=make('input');cb.type='checkbox';cb.checked=values.has(v);cb.onchange=()=>{if(cb.checked)values.add(v);else values.delete(v);update([...values])};lbl.append(cb,' '+name);box.append(lbl);}
 parent.append(group);
}
function photos(parent,initial,limit,update){
 let urls=[...new Set(initial.filter(Boolean))];
 const group=make('details'),gallery=make('div');gallery.className='gallery';const title=make('summary'),upload=make('input');upload.type='file';upload.accept='image/jpeg,image/png,image/webp';upload.multiple=true;
 const main=limit>=10;group.open=main;
 const clear=make('button','Remove all photos');clear.type='button';
 clear.onclick=()=>{if(confirm('Remove all main listing photos from this edit?')){urls=[];update([]);draw()}};
 if(main)group.append(clear);
 const label=make('label',main?'Add main listing photos (up to '+limit+' total)':'Add photos');label.append(upload);group.append(title,gallery,label);parent.append(group);
 function draw(){clear.disabled=!urls.length;title.textContent=(main?'Main listing photos':'Photos')+' ('+urls.length+'/'+limit+')';gallery.replaceChildren();urls.forEach((src,i)=>{const b=make('button');b.type='button';const img=make('img');img.className='thumb';img.src=imageUrl(src);img.alt='';b.append(img,'Remove '+(i+1));b.onclick=()=>{urls.splice(i,1);update([...urls]);draw()};gallery.append(b)});upload.disabled=urls.length>=limit;}
 upload.onchange=async()=>{const files=[...upload.files];upload.value='';if(files.length+urls.length>limit){alert('Choose up to '+limit+' photos total.');return}
 upload.disabled=true;clear.disabled=true;parent.closest('form').querySelector('[type=submit]')?.setAttribute('disabled','');gallery.inert=true;try{const added=await Promise.all(files.map(f=>new Promise((resolve,reject)=>{if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>4000000)return reject(Error('Use JPEG, PNG or WebP files under 4 MB.'));const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(f)})));urls.push(...added);update([...urls]);draw()}catch(e){alert(e.message)}finally{gallery.inert=false;parent.closest('form').querySelector('[type=submit]')?.removeAttribute('disabled');draw()}};draw();
}
function editProduct(original){
 const p=structuredClone(original),form=$('edit');form.replaceChildren();$('message').textContent='';$('list').hidden=true;$('detail').hidden=false;window.scrollTo(0,0);
 const statusLabel=make('label','Available to purchase'),status=make('input');status.type='checkbox';status.checked=p.available!==false;
 const hint=make('small',status.checked?'Published in the shop':'Draft — hidden from the shop');
 status.onchange=()=>{p.available=status.checked;hint.textContent=status.checked?'Published in the shop':'Draft — hidden from the shop'};
 statusLabel.style.cssText='display:flex;align-items:center;gap:.5rem';status.style.cssText='width:1.3rem;height:1.3rem;min-height:0;margin:0';
 statusLabel.prepend(status);form.append(statusLabel,hint);
 async function saveVisibility(){
   const updated=await api('PATCH',JSON.stringify({id:p.id,version:original.version,available:status.checked}),'application/json');
   delete liveStock[p.id];await refreshStock().catch(()=>{});catalog[catalog.findIndex(item=>item.id===p.id)]=updated;showList();$('message').textContent=p.name+(updated.available?' is published.':' was moved to Drafts.');
 }
 field(form,'Product name',p.name,v=>p.name=v.trim()).required=true;
 const number=field(form,'Item number (optional, private)',p.itemNumber||'',v=>p.itemNumber=v.trim());
 Object.assign(number,{maxLength:64,autocomplete:'off',spellcheck:false,placeholder:'e.g. 1151'});
 const description=field(form,'Description',p.description,v=>p.description=v,'textarea');
 const match=p.description?.match(/\n\s*([A-Za-z0-9_-]{1,64})[ \t]+item number\s*$/i);
 if(match && !p.itemNumber){
   const move=make('button','Move '+match[1]+' from description to item number');
   move.type='button';
   move.onclick=()=>{
     if(number.value.trim() || !description.value.endsWith(match[0]))return;
     number.value=p.itemNumber=match[1];
     description.value=p.description=description.value.slice(0,-match[0].length).trimEnd();
     move.remove();number.focus();
   };
   const toggle=()=>{move.hidden=!!number.value.trim() || !description.value.endsWith(match[0])};
   number.addEventListener('input',toggle);description.addEventListener('input',toggle);
   description.parentElement.before(move);
 }
 function amounts(parent,obj){const price=field(parent,'Price (USD)',obj.price,v=>obj.price=Number(v),'number');Object.assign(price,{min:'0.01',step:'0.01',required:true});
 const key = obj === p ? p.id : p.id + ':' + obj.label;
 const available = liveStock[key];
 const supplied = obj.stock ?? 1;
 const committed = supplied - (available ?? supplied);
 if (obj.stock == null) obj.stock = supplied;
 const stock = field(parent,available == null ? 'Total supplied' : 'Available quantity',available ?? supplied,
   value => obj.stock = Number(value) + committed,'number');
 Object.assign(stock,{min:'0',step:'1',required:true});
 if (obj.oneOfAKind) stock.max = String(Math.max(0,1-committed));
 if (committed) parent.append(make('small',committed+' sold or reserved. Enter the quantity still available.'));
 }
 if(p.variations?.length){form.append(make('h2','Lettered pieces'));for(const v of p.variations){const group=make('details');group.className='variation';group.append(make('summary','Piece '+v.label));form.append(group);amounts(group,v);photos(group,[v.image,...(v.extraImages||[])],4,urls=>{v.image=urls[0];v.extraImages=urls.slice(1)})}}else amounts(form,p);
 photos(form,[p.image,...(p.photos||[])],Math.max(10,1+(p.photos||[]).length),urls=>{p.image=urls[0];p.photos=urls.slice(1)});
 checks(form,'Categories and collections',options.categories,(p.categories||[]).filter(v=>v!=='sale'),v=>p.categories=[...v,...(p.categories||[]).filter(key=>key==='sale')]);
 checks(form,'Chakras',options.chakras,p.chakra.map(v=>v.toLowerCase().replaceAll(' ','-')),v=>p.chakra=v);checks(form,'Zodiac signs',options.zodiac,p.zodiac,v=>p.zodiac=v);
 field(form,'Three keywords, separated by commas',(p.properties||[]).join(', '),v=>p.properties=v.split(',').map(x=>x.trim()).filter(Boolean));
 const submit=make('button','Save changes');submit.className='primary';submit.type='submit';form.append(submit);
 form.onsubmit=async e=>{e.preventDefault();
 if(p.available!==original.available && JSON.stringify({...p,available:original.available})===JSON.stringify(original)){
   submit.disabled=true;try{await saveVisibility()}catch(error){$('message').textContent=error.message}finally{submit.disabled=false}return;
 }
 if(!p.name||p.properties?.length!==3||!p.image||p.variations?.some(v=>!v.image)){alert('Enter a name, exactly three keywords, and a cover photo for the listing and each piece.');return}
 if(p.variations?.length){p.stock=p.variations.reduce((n,v)=>n+v.stock,0);p.price=Math.min(...p.variations.map(v=>v.price));}
 submit.disabled=true;try{const before = liveStock;
 await refreshStock();
 const keys = [p.id,...(p.variations||[]).map(v=>p.id+':'+v.label)];
 if(keys.some(key=>liveStock[key]!==before[key])){
   liveStock=before;
   throw Error('Stock changed while you were editing. Reload before saving.');
 }
 const updated=await saveProduct(p,original.version);
 for(const key of keys)delete liveStock[key];
 await refreshStock().catch(()=>{});catalog[catalog.findIndex(x=>x.id===p.id)]=updated;showList();$('message').textContent='Saved changes to '+p.name+'.';window.scrollTo(0,0)}catch(e){$('message').textContent=e.message;window.scrollTo(0,0)}finally{submit.disabled=false}};
 $('back').onclick=()=>{if(JSON.stringify(p)!==JSON.stringify(original)&&!confirm('Discard your unsaved changes?'))return;showList();};
}
async function start(){
 const identity=window.netlifyIdentity;
 if(!identity?.currentUser()){location.replace('../');return}
 try{const [studio,taxonomy]=await Promise.all([api(),fetch('../options.json',{cache:'no-cache'}).then(r=>r.json())]);
 await refreshStock();
 document.addEventListener('visibilitychange',async()=>{
   if(document.hidden || $('list').hidden)return;
   try {await refreshStock();if(!$('list').hidden)showList()} catch(error){$('message').textContent=error.message}
 });
 options=taxonomy;catalog=studio;if(location.hash==="#drafts")view="draft";$('search').oninput=showList;addListingViews();showList();
 }catch(e){$('message').textContent=e.message}
}
window.addEventListener('load',start);
