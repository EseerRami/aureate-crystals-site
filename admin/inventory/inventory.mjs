import { isSale, saleFields } from './products/sale.mjs';
import { analysisPhoto, localPhoto } from './photos.mjs';
import { readDraft, writeDraft } from './drafts.mjs';

const el = id => document.getElementById(id);
const adminEndpoint = '/.netlify/functions/inventory-admin';
const descriptionEndpoint = '/.netlify/functions/inventory-description';
const maxPhotos = 100;
const pickers = {
  category: {field:'categories', options:'categories', placeholder:'Choose a category'},
  chakra: {field:'chakra', options:'chakras', placeholder:'Choose a chakra'},
  zodiac: {field:'zodiac', options:'zodiac', placeholder:'Choose a sign'},
};
const textFields = ['name','notes','price','stock','description','keywords'];
let owner, draft, taxonomy, selectedSlot, authCheck, savingTimer, busy = false;
const identity = window.netlifyIdentity;
const previewURLs = new Map();
const copyNotice = document.createElement('p');
copyNotice.className = 'hint';
copyNotice.hidden = true;
copyNotice.textContent = 'AI was unavailable. This editable draft was written from your item details using the shop catalog.';
el('listing-details').after(copyNotice);

function makeDraft() {
  return {id:crypto.randomUUID(), name:'', notes:'', price:'', stock:'1',
    description:'', keywords:'', categories:[], chakra:[], zodiac:[],
    photos:[], details:false, stage:'edit', pending:false, reviewed:null, published:null};
}

function status(message = '', failed = false, focus = false) {
  const node = el('status');
  node.hidden = !message;
  node.classList.toggle('error', failed);
  node.textContent = message;
  if (focus && message) node.focus();
}

async function save() {
  clearTimeout(savingTimer);
  if (!owner || !draft) return;
  try {
    await writeDraft(owner, draft);
    el('save-notice').hidden = true;
  } catch {
    el('save-notice').textContent = 'Your browser could not save this draft on this device. Keep this tab open until the listing is published.';
    el('save-notice').hidden = false;
  }
}
function queueSave() {
  clearTimeout(savingTimer);
  savingTimer = setTimeout(save, 220);
}

async function api(path, options = {}) {
  const user = identity?.currentUser();
  if (!user || (owner && user.id !== owner) || (options.method && !owner)) throw Error('Your session changed. Sign in again to continue.');
  const token = await user.jwt().catch(() => { throw Error('Your sign-in expired. Sign in again to continue.'); });
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer '+token);
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),60_000);
  let response;
  try {
    response = await fetch(path,{...options,headers,cache:'no-store',signal:controller.signal});
  } catch {
    throw Object.assign(Error('Could not reach the store.'),{status:0});
  } finally {clearTimeout(timer);}
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = Error(result.error || ('The store returned an error ('+response.status+'). Please try again.'));
    error.status = response.status;
    throw error;
  }
  return result;
}
const post = (path,body) => api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const pretty = value => value.split('-').map(x => x[0]?.toUpperCase()+x.slice(1)).join(' ');
function optionsFor(id) {
  return (taxonomy[pickers[id].options] || []).map(item => typeof item === 'string' ? {value:item,label:pretty(item)} : item);
}
function populatePickers() {
  const collections=taxonomy.collections || [];
  const standardCollections=collections.filter(key=>!isSale(key));
  const checks=el('collection-checks');
  checks.replaceChildren();
  el('sale-options').replaceChildren(saleFields(
    () => draft.categories,
    categories => { draft.categories = categories; queueSave(); }
  ));
  for(const key of standardCollections){

    const label=document.createElement('label');
    const box=document.createElement('input');
    box.type='checkbox';
    const inCollection=value=>value===key || value.startsWith(key+'/');
    box.checked=draft.categories.some(inCollection);
    box.onchange=()=>{
      draft.categories=box.checked ? [...new Set([...draft.categories,key])] : draft.categories.filter(value=>!inCollection(value));
      populatePickers();
      checks.querySelectorAll('input')[standardCollections.indexOf(key)].focus();
      queueSave();
    };
    const title=optionsFor('category').find(option=>option.value===key)?.label || pretty(key);
    label.append(box,title);
    checks.append(label);
  }
  for (const [id, picker] of Object.entries(pickers)) {
    const values = draft[picker.field], options = optionsFor(id);
    const menu = el(id);
    menu.replaceChildren(new Option(picker.placeholder,''));
    for (const option of options) {
      if (!(id==='category' && collections.includes(option.value)) && !values.includes(option.value)) menu.add(new Option(option.label,option.value));
    }
    const list = el(id+'-chips');
    list.replaceChildren();
    for (const value of values) {
      if(id==='category' && collections.includes(value))continue;
      const label = options.find(o=>o.value===value)?.label || value;
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label+' ×';
      button.setAttribute('aria-label','Remove '+label);
      button.onclick = () => { draft[picker.field] = values.filter(v=>v!==value); populatePickers(); queueSave(); };
      list.append(button);
    }
  }
}
function releasePhotos() {
  for (const url of previewURLs.values()) URL.revokeObjectURL(url);
  previewURLs.clear();
}
function imageURL(photo) {
  if (!previewURLs.has(photo.slot)) previewURLs.set(photo.slot,URL.createObjectURL(photo.blob));
  return previewURLs.get(photo.slot);
}
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWX';
for (const letter of alphabet) el('last-letter').add(new Option(letter,letter));
function variationRows() { return draft.hasVariations ? draft.letters.slice(0,alphabet.indexOf(draft.lastLetter)+1) : []; }
function updateTotal() {
  const rows = variationRows();
  const prices=rows.map(row=>Number(row.price ?? draft.price)).filter(p=>p>0);
  el('price').readOnly=!!rows.length;
  el('price').value=rows.length?(prices.length?Math.min(...prices).toFixed(2):''):draft.price;
  el('stock').readOnly = !!rows.length;
  el('stock').value = rows.length ? rows.reduce((sum,row)=>sum+Number(row.stock||0),0) : draft.stock;
}
function displayVariations() {
  el('has-variations').checked = !!draft.hasVariations;
  el('variation-editor').hidden = !draft.hasVariations;
  el('last-letter').value = draft.lastLetter || 'N';
  const container = el('variation-rows');
  container.replaceChildren();
  for (const row of variationRows()) {
    const section = document.createElement('div'); section.className='variation-row';
    const heading=document.createElement('strong'); heading.textContent='Piece '+row.label; section.append(heading);
    const photo=draft.photos.find(p=>p.slot===row.slot);
    if (photo) {const img=document.createElement('img');img.src=imageURL(photo);img.alt='Piece '+row.label;section.append(img);}
    function field(title,input) {
      const label=document.createElement('label');label.textContent=title;input.id='variation-'+row.label+'-'+title.split(' ')[0].toLowerCase();
      label.htmlFor=input.id;input.setAttribute('aria-label',title+' for piece '+row.label);section.append(label,input);
    }
    const file=document.createElement('input'); file.type='file';file.accept=el('photos').accept;
    file.multiple=!photo;
    field(photo?'Replace photo':'Upload photos (up to 4)',file);
    if (!photo && draft.photos.length) {
      const chooser=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent='Use a photo already in this listing';
      chooser.append(summary);
      chooser.ontoggle=()=>{
        if (!chooser.open || chooser.children.length>1) return;
        for (const [index,view] of draft.photos.entries()) {
          const button=document.createElement('button');
          button.type='button';
          button.setAttribute('aria-label','Use photo '+(index+1)+' for piece '+row.label);
          const thumb=document.createElement('img');
          thumb.src=imageURL(view); thumb.alt=view.name; thumb.loading='lazy';
          button.append(thumb);
          button.onclick=()=>{
            row.slot=view.slot;
            row.extraSlots=(row.extraSlots || []).filter(slot=>slot!==view.slot);
            displayVariations(); save();
          };
          chooser.append(button);
        }
      };
      section.append(chooser);
    }
    file.onchange=()=>{const files=Array.from(file.files);file.value='';if(files.length)run(async()=>{
      const extraCount=row.extraSlots?.length || 0;
      if(files.length+extraCount>4) throw Error('Choose up to four photos total for piece '+row.label+'.');
      const exclusive = photo && !draft.letters.some(v=>(v!==row && v.slot===photo.slot) || v.extraSlots?.includes(photo.slot));
      if (draft.photos.length+files.length-(exclusive?1:0)>maxPhotos) throw Error('Remove unused photos from the listing gallery first.');
      const prepared=[];
      for(const file of files) prepared.push(await localPhoto(file));
      let slot=photo?.slot;
      if(!exclusive){slot=0;while(draft.photos.some(p=>p.slot===slot))slot++;}
      const replacement={slot,name:files[0].name,blob:prepared[0].blob,digest:null};
      if(exclusive){
        if(photo.attempted || photo.digest){draft.id=crypto.randomUUID();for(const p of draft.photos){p.digest=null;p.attempted=false;}}
        URL.revokeObjectURL(previewURLs.get(slot));previewURLs.delete(slot);
        draft.photos[draft.photos.indexOf(photo)] = replacement;
      } else draft.photos.push(replacement);
      row.slot=slot;
      for(let i=1;i<files.length;i++){
        while(draft.photos.some(p=>p.slot===slot))slot++;
        draft.photos.push({slot,name:files[i].name,blob:prepared[i].blob,digest:null});
        (row.extraSlots ||= []).push(slot);
      }
      displayPhotos();await save();
    });};
    const price=document.createElement('input');price.type='number';price.min='0.01';price.step='0.01';price.inputMode='decimal';price.value=row.price ?? draft.price;
    field('Price (USD)',price);price.oninput=()=>{row.price=price.value;updateTotal();queueSave();};
    const extras=row.extraSlots || [];
    for (const [i,slot] of extras.entries()) {
      const view=draft.photos.find(p=>p.slot===slot);
      if(!view) continue;
      const thumb=document.createElement('img');thumb.src=imageURL(view);thumb.alt='Piece '+row.label+', photo '+(i+2);
      const remove=document.createElement('button');remove.type='button';remove.textContent='Remove photo '+(i+2);
      remove.onclick=()=>{row.extraSlots=extras.filter(s=>s!==slot);displayVariations();save();};
      section.append(thumb,remove);
    }
    if(photo && extras.length<3){
      const more=document.createElement('input');more.type='file';more.multiple=true;more.accept=file.accept;
      field('Add more photos ('+(3-extras.length)+' remaining)',more);
      more.onchange=()=>{const files=Array.from(more.files);if(files.length)run(async()=>{
        if(files.length+extras.length>3)throw Error('Choose up to four photos total for piece '+row.label+'.');
        if(draft.photos.length+files.length>maxPhotos)throw Error('Remove unused photos from the listing gallery first.');
        const prepared=await Promise.all(files.map(localPhoto));
        row.extraSlots ||= [];
        for(const [i,p] of prepared.entries()){
          let slot=0;while(draft.photos.some(view=>view.slot===slot))slot++;
          draft.photos.push({slot,blob:p.blob,name:files[i].name,digest:null});row.extraSlots.push(slot);
        }
        displayPhotos();await save();
      });};
    }
    const qty=document.createElement('input');qty.type='number';qty.min='0';qty.step='1';qty.inputMode='numeric';qty.value=row.stock;
    field('Quantity',qty);qty.oninput=()=>{row.stock=qty.value;updateTotal();queueSave();};
    container.append(section);
  }
  updateTotal();
}
el('has-variations').onchange=()=>{
  draft.hasVariations=el('has-variations').checked;draft.lastLetter ||= 'N';
  draft.letters ||= [...alphabet].map(label=>({label,stock:'1',slot:null}));
  displayVariations();save();
};
el('last-letter').onchange=()=>{draft.lastLetter=el('last-letter').value;displayVariations();save();};
function displayPhotos() {
  displayVariations();
  const photos = draft.photos;
  const list = el('photo-list');
  list.replaceChildren();
  el('photo-manager').hidden = !photos.length;
  if (!photos.length) { selectedSlot = undefined; return; }
  if (!photos.some(photo=>photo.slot === selectedSlot)) selectedSlot=photos[0].slot;
  for (const [index,photo] of photos.entries()) {
    const button = document.createElement('button');
    button.className = 'photo'; button.type = 'button';
    button.setAttribute('aria-label',(index===0?'Cover photo, ':'Photo '+(index+1)+', ')+photo.name);
    button.setAttribute('aria-pressed',String(selectedSlot===photo.slot));
    const thumb = document.createElement('img');
    thumb.src = imageURL(photo); thumb.alt = '';
    button.append(thumb);
    if (!index) { const badge=document.createElement('small'); badge.textContent='Cover'; button.append(badge); }
    button.onclick = () => { selectedSlot = photo.slot; displayPhotos(); list.children[index].focus({preventScroll:true}); };
    list.append(button);
  }
  const index = photos.findIndex(photo=>photo.slot===selectedSlot);
  el('photo-position').textContent = 'Photo '+(index+1)+' of '+photos.length;
  el('cover').disabled = !index;
  el('earlier').disabled = !index;
  el('later').disabled = index === photos.length-1;
}
function movePhoto(direction) {
  const index = draft.photos.findIndex(photo=>photo.slot===selectedSlot);
  const destination = direction==='cover' ? 0 : index+direction;
  if (index<0 || destination<0 || destination>=draft.photos.length) return;
  const [photo] = draft.photos.splice(index,1);
  draft.photos.splice(destination,0,photo);
  displayPhotos(); save();
}
function showStage() {
  const done = draft.stage === 'done';
  const review = draft.stage === 'review';
  el('editor').hidden = done || review;
  el('confirmation').hidden = !review;
  el('done').hidden = !done;
  el('page-title').textContent = done ? 'Inventory' : review ? 'Review listing' : 'Add a listing';
  el('details-panel').hidden = !draft.details;
  copyNotice.hidden = !draft.details || draft.copySource !== 'catalog';
  el('manual').hidden = draft.details;
  el('edit').disabled = draft.pending;
  el('save-draft').hidden=draft.pending;
  el('publish').textContent=draft.pending?'Retry publish':'Publish listing';
  if (done) {
    el('done-name').textContent = draft.published.name;
    const link = el('public-link');
    el('done').querySelector('h2').textContent=draft.published.isDraft?'Draft saved':'Listing published';
    link.href=draft.published.isDraft?'products/#drafts':draft.published.url;link.textContent=draft.published.isDraft?'Open Drafts':draft.published.url;
  } else if (review) {
    const product = draft.reviewed.product;
    el('review-cover').src = imageURL(draft.photos[0]);
    el('review-name').textContent = product.name;
    el('review-price').textContent = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(product.price);
    el('review-quantity').textContent = 'Quantity '+product.stock+' · '+draft.photos.length+' '+(draft.photos.length===1?'photo':'photos');
    el('review-description').textContent = product.description;
    if(product.variations) el('review-quantity').textContent += ' · '+product.variations.map(v=>v.label+' $'+Number(v.price ?? product.price).toFixed(2)+' × '+v.stock).join(', ');
    const facts = el('review-facts');
    facts.replaceChildren();
    for (const [key,values] of [['Categories',product.categories.map(value=>optionsFor('category').find(o=>o.value===value)?.label || value)],
      ['Chakras',product.chakra.map(pretty)],['Zodiac',product.zodiac],['Keywords',product.properties]]) {
      const term = document.createElement('dt'), definition = document.createElement('dd');
      term.textContent = key; definition.textContent = values.join(', '); facts.append(term,definition);
    }
  }
}
function refreshFields() {
  for (const id of textFields) el(id).value = draft[id];
  populatePickers(); displayPhotos(); showStage();
}
function setBusy(active) {
  busy=active; el('edit-fields').disabled=active; el('publish').disabled=active;
  el('edit').disabled=active || Boolean(draft?.pending); el('sign-out').disabled=active;
  el('studio').setAttribute('aria-busy',String(active));
}
async function run(task, buttonId, workingLabel) {
  if (busy || !owner) return;
  setBusy(true); status();
  const button = buttonId && el(buttonId);
  const originalLabel=button?.textContent;
  if (button) button.textContent=workingLabel;
  try { await task(); }
  catch(error) { status(error.message || 'Could not complete that action. Please try again.',true,true); }
  finally {
    if (button) button.textContent=buttonId==='publish' && draft?.pending?'Retry publish':originalLabel;
    setBusy(false);
  }
}

async function addFiles(files) {
  if (!files.length) return;
  const free = maxPhotos-draft.photos.length;
  if (files.length>free) throw Error('There is room for '+free+' more photos. Choose fewer files.');
  let reduced=0, converted=0, count=0;
  const issues = [];
  for (const file of files) {
    status('Preparing photo '+(count+1)+' of '+files.length+'…');
    count++;
    try {
      const {blob,reduced:changed,converted:toJpeg} = await localPhoto(file);
      if (changed) reduced++;
      if (toJpeg) converted++;
      let slot=0;
      while (draft.photos.some(photo=>photo.slot===slot)) slot++;
      draft.photos.push({slot,blob,name:file.name,digest:null});
    } catch(e) { issues.push(file.name+' — '+e.message); }
  }
  displayPhotos(); await save();
  el('photo-notice').textContent = [converted ? 'iPhone photos were converted to JPEG.' : '', reduced ? 'Large photos were reduced in size to fit the upload limit.' : '', converted || reduced ? 'Their full framing was kept.' : ''].filter(Boolean).join(' ');
  el('photo-notice').hidden = !reduced && !converted;
  status(issues.join('\n'),Boolean(issues.length),Boolean(issues.length));
}
function openDetails() {
  draft.details = true; showStage(); queueSave();
  el('listing-details').focus();
}
function useSuggestion(suggestion, source) {
  if (!suggestion || !Array.isArray(suggestion.properties) || typeof suggestion.description!=='string' || !suggestion.description.trim()) {
    throw Error('The description was incomplete. Try again or write your own.');
  }
  if (!draft.name.trim()) draft.name = suggestion.name || '';
  draft.copySource = source === 'catalog' ? 'catalog' : null;
  draft.description = suggestion.description;
  draft.keywords = suggestion.properties.join(', ');
  for (const [id,picker] of Object.entries(pickers)) {
    const allowed = new Set(optionsFor(id).map(option=>option.value));
    const keep=id==='category' ? draft.categories.filter(value=>taxonomy.collections?.some(key=>value===key || value.startsWith(key+'/'))) : [];
    const suggestions=(suggestion[picker.field] || []).filter(value=>id!=='category' || !isSale(value));
    draft[picker.field]=[...new Set([...keep,...suggestions])].filter(value=>allowed.has(value));
  }
  draft.details=true;
  for (const id of ['name','description','keywords']) el(id).value=draft[id];
  populatePickers(); openDetails();
}
async function generate() {
  if (!draft.photos.length && !draft.name.trim() && !draft.notes.trim()) throw Error('Add a photo, an item name, or a few identifying notes first.');
  if (draft.details && (draft.description.trim() || draft.keywords.trim() || draft.categories.length)) {
    if (!window.confirm('Replace the current description and associations with a new suggestion?')) return;
  }
  status('Generating a description…');
  await save();
  const photos=[];
  for (const photo of draft.photos.slice(0,2)) photos.push(await analysisPhoto(photo.blob));
  try {
    const data = await post(descriptionEndpoint,{name:draft.name.trim(),notes:draft.notes.trim(),photos});
    useSuggestion(data.draft, data.source);
    status(data.source === 'catalog' ? '' : 'Suggestion ready. Check the details before reviewing the listing.');
  } catch(e) {
    openDetails();
    throw Error(e.message+' You can edit the listing manually or try generating again.');
  }
}
function validatedProduct() {
  function required(id,message) {
    if (!draft[id].trim()) { el(id).focus(); throw Error(message); }
  }
  if (!draft.photos.length) throw Error('Add at least one photo before reviewing.');
  required('name','Enter an item name.'); required('description','Enter a product description.');
  const price = Number(el('price').value), stock = Number(el('stock').value);
  const variations = variationRows().map(v=>{
    if(!draft.photos.some(p=>p.slot===v.slot)) throw Error('Piece '+v.label+' needs a cover. Choose “Use a photo already in this listing” under that piece, or upload a photo.');
    if(!/^\d+$/.test(String(v.stock)) || !Number.isSafeInteger(Number(v.stock))) throw Error('Enter a whole-number quantity for piece '+v.label+'.');
    const price=Number(v.price ?? draft.price);
    if(!Number.isFinite(price)||price<=0||price>999999.99||Number(price.toFixed(2))!==price) throw Error('Enter a price for piece '+v.label+'.');
    return {label:v.label,slot:v.slot,...(v.extraSlots?.length?{extraSlots:v.extraSlots}:{}),stock:Number(v.stock),price};
  });
  if (!/^\d*(\.\d{1,2})?$/.test(el('price').value) || !Number.isFinite(price) || price<=0 || price>999999.99) throw Error('Enter a USD price from $0.01 to $999,999.99 with up to two decimal places.');
  if (!Number.isSafeInteger(stock) || stock<1) throw Error('Enter a whole-number quantity of at least one.');
  if (!draft.categories.length) throw Error('Choose a shop category.');
  if (!draft.chakra.length || !draft.zodiac.length) throw Error('Choose at least one chakra and one zodiac sign.');
  const properties=draft.keywords.split(',').map(v=>v.trim());
  if (properties.length!==3 || properties.some(v=>!v) || new Set(properties.map(v=>v.toLowerCase())).size!==3) throw Error('Enter exactly three different keywords, separated by commas.');
  return {name:draft.name.trim(),description:draft.description.trim(),price,stock,...(variations.length?{variations}:{}),
    categories:draft.categories,chakra:draft.chakra,zodiac:draft.zodiac,properties};
}
async function retryReviewStep(action,label) {
  for(let attempt=0;;attempt++){
    try { return await action(); }
    catch(error){
      if(![0,408,429,500,502,503,504].includes(error.status)) throw error;
      if(attempt===2) throw Error(label+' timed out or is temporarily unavailable. Keep this tab open and tap Review listing to resume.');
      status('Retrying '+label.toLowerCase()+'…');
      await new Promise(resolve=>setTimeout(resolve,1000 * (attempt+1)));
    }
  }
}
async function uploadPhoto(photo,parameters,label) {
  const chunk=256*1024;
  const send=(params,body)=>retryReviewStep(()=>api(adminEndpoint+'?'+params,{method:'PUT',headers:{'Content-Type':photo.blob.type},body}),label);
  if(photo.blob.size<=chunk) return send(parameters,photo.blob);
  const hash=await crypto.subtle.digest('SHA-256',await photo.blob.arrayBuffer());
  parameters.set('digest',Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''));
  parameters.set('size',photo.blob.size);
  for(let start=0;start<photo.blob.size;start+=chunk){
    parameters.set('part',start/chunk);
    status(label+' · '+Math.round(100*start/photo.blob.size)+'%');
    const result=await send(parameters,photo.blob.slice(start,start+chunk));
    if(result.digest) return result;
  }
  throw Error('The upload was interrupted. Tap Review listing to resume.');
}
async function review() {
  const product=validatedProduct();
  const photos=[];
  for (const [i,photo] of draft.photos.entries()) {
    if (!photo.digest) {
      status('Uploading photo '+(i+1)+' of '+draft.photos.length+'…');
      const parameters = new URLSearchParams({draftId:draft.id,slot:String(photo.slot)});
      photo.attempted=true;
      await save();
      const ref = await uploadPhoto(photo,parameters,'Photo '+(i+1)+' of '+draft.photos.length);
      if (Number(ref.slot)!==photo.slot || !ref.digest) throw Error('The store could not confirm the photo upload. Please try again.');
      photo.digest=ref.digest;
      await save();
    }
    photos.push({slot:photo.slot,digest:photo.digest});
  }
  const payload={draftId:draft.id,product,photos};
  status('Checking the listing…');
  const verified = await retryReviewStep(()=>post(adminEndpoint,{action:'review',...payload}),'Listing review');
  if (!verified.product?.id || !verified.url) throw Error('The store could not verify the listing. Please try again.');
  draft.reviewed = payload; draft.stage='review'; draft.pending=false;
  await save(); showStage(); status(); el('publish').focus();
}
async function publish(saveAsDraft=false) {
  if (!draft.reviewed) throw Error('Review your listing before publishing.');
  if(!draft.pending)draft.saveAsDraft=saveAsDraft;
  draft.pending=true; await save();
  status('Publishing your listing…');
  let result;
  try {
    result=await post(adminEndpoint,{action:'publish',...draft.reviewed,saveAsDraft:draft.saveAsDraft===true});
  } catch(e) {
    if (e.status>=400 && e.status<500 && e.status!==408) { draft.pending=false; await save(); }
    throw Error(e.message+' Retry Publish to check this same listing.');
  }
  const url = new URL(result.url || '/', location.origin);
  const expectedPath = '/pieces/'+encodeURIComponent(result.product?.id || '')+'/';
  if (!result.product?.id || url.origin!==location.origin || url.pathname!==expectedPath) {
    throw Error('The store did not confirm the public listing link. Retry Publish to check this same listing.');
  }
  draft.published={isDraft:result.product.available===false,name:result.product.name || draft.reviewed.product.name,url:url.href};
  draft.stage='done'; draft.pending=false; draft.reviewed=null; draft.photos=[];
  releasePhotos(); await save(); showStage(); status(); el('public-link').focus();
}

function lock(message, retry=false) {
  clearTimeout(savingTimer);
  if (owner && draft) { save(); }
  owner=null; draft=null; releasePhotos(); selectedSlot=undefined;
  el('studio').hidden=true; el('gate').hidden=false;
  el('gate-message').textContent=message;
  el('gate-actions').hidden=false;
  const user=identity?.currentUser();
  el('sign-in').hidden=Boolean(user);
  el('check-session').hidden=!retry;
  el('switch-user').hidden=!user;
}
async function checkSession() {
  if (authCheck) return authCheck;
  authCheck=(async()=>{
    if (!identity) { lock('Seller sign-in could not load. Refresh this page to try again.'); return; }
    const user = identity.currentUser();
    if (!user) { lock('Sign in with the seller account for Aureate Crystals.'); return; }
    if (owner===user.id && draft) return;
    if (owner) lock('Checking your seller account…');
    try {
      const access=await api(adminEndpoint);
      if (access.authorized!==true) throw Error('This account does not have inventory access.');
      if (!taxonomy) {
        const response=await fetch('/admin/inventory/options.json',{cache:'no-cache'});
        if (!response.ok) throw Error('The shop categories could not load. Please check sign-in again.');
        taxonomy=await response.json();
        if (!Array.isArray(taxonomy.categories) || !Array.isArray(taxonomy.chakras) || !Array.isArray(taxonomy.zodiac)) {
          taxonomy=null; throw Error('The shop categories could not load. Please try again.');
        }
      }
      let saved;
      try { saved=await readDraft(user.id); } catch { /* The current tab can still edit. */ }
      if (identity.currentUser()?.id !== user.id) {lock('Sign in with the seller account for Aureate Crystals.');return;}
      owner=user.id; draft=saved || makeDraft(); selectedSlot=undefined;
      el('account-email').textContent=user.email || 'Seller account';
      el('gate').hidden=true; el('studio').hidden=false;
      refreshFields(); status(draft.pending?'Publication is awaiting confirmation. Retry Publish to check the same listing.':'');
    } catch(e) { lock(e.message || 'Could not verify inventory access.',true); }
  })();
  try { await authCheck; } finally { authCheck=null; }
}
for (const id of textFields) el(id).addEventListener('input',()=>{
  if (draft) { draft[id]=el(id).value; queueSave(); }
});
for (const [id,picker] of Object.entries(pickers)) el(id).onchange=()=>{
  const value=el(id).value;
  if (value && !draft[picker.field].includes(value)) draft[picker.field].push(value);
  populatePickers(); queueSave();
};
el('photos').onchange=e=>{ const files=Array.from(e.target.files); e.target.value=''; run(()=>addFiles(files)); };
const zone=el('drop-zone');
zone.ondragover=e=>{e.preventDefault(); if (!busy) zone.classList.add('dragging');};
zone.ondragleave=()=>zone.classList.remove('dragging');
zone.ondrop=e=>{e.preventDefault(); zone.classList.remove('dragging'); run(()=>addFiles(Array.from(e.dataTransfer.files)));};
el('cover').onclick=()=>movePhoto('cover');
el('earlier').onclick=()=>movePhoto(-1);
el('later').onclick=()=>movePhoto(1);
el('remove').onclick=()=>{
  const index=draft.photos.findIndex(photo=>photo.slot===selectedSlot);
  if (index===-1) return;
  const [removed]=draft.photos.splice(index,1);
  for(const row of draft.letters || []) {row.extraSlots=(row.extraSlots||[]).filter(s=>s!==removed.slot);if(row.slot===removed.slot) row.slot=row.extraSlots.shift() ?? null;}
  URL.revokeObjectURL(previewURLs.get(removed.slot)); previewURLs.delete(removed.slot);
  // Uploaded slots are immutable. A replacement must never reuse that slot in the old draft.
  if (removed.digest || removed.attempted) {
    draft.id=crypto.randomUUID();
    for (const photo of draft.photos) {photo.digest=null;photo.attempted=false;}
  }
  selectedSlot=draft.photos[Math.min(index,draft.photos.length-1)]?.slot;
  displayPhotos(); save();
};
el('editor').onsubmit=e=>e.preventDefault();
el('manual').onclick=()=>{ status(); openDetails(); };
el('generate').onclick=()=>run(generate,'generate','Generating…');
el('review').onclick=()=>run(review,'review','Checking listing…');
el('save-draft').onclick=()=>run(()=>publish(true),'save-draft','Saving draft.');
el('publish').onclick=()=>run(()=>publish(false),'publish','Publishing…');
el('edit').onclick=()=>{ if (!draft.pending) {draft.stage='edit';draft.reviewed=null;showStage();save();status();el('name').focus();} };
el('new').onclick=()=>{draft=makeDraft();selectedSlot=undefined;refreshFields();save();status();el('name').focus();};
el('check-session').onclick=()=>checkSession().catch(e=>lock(e.message));
el('sign-in').onclick=()=>{if(!identity){location.reload();return;} identity.open('login');};
el('switch-user').onclick=async()=>{try {await identity.logout();identity.open('login');} catch {lock('Could not switch accounts. Please try again.',true);}};
el('sign-out').onclick=async()=>{await save();try {await identity.logout();lock('You signed out.');} catch {status('Could not sign out. Please try again.',true);}};
window.addEventListener('focus',()=>checkSession().catch(e=>lock(e.message)));
document.addEventListener('visibilitychange',()=>{if(document.hidden && owner && draft) save();});
identity?.on('init',()=>checkSession().catch(e=>lock(e.message)));
identity?.on('login',()=>{identity.close();checkSession().catch(e=>lock(e.message));});
identity?.on('logout',()=>lock('You signed out.'));
checkSession().catch(e=>lock(e.message));
