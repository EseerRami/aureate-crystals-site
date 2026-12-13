const el=id=>document.getElementById(id);
const catalog=await fetch('/.netlify/functions/crystal-therapy').then(r=>{if(!r.ok)throw Error();return r.json()}).catch(()=>null);
if(!catalog){el('status').textContent='Shop inventory is temporarily unavailable. Refresh to try again.';el('consult').querySelector('button').disabled=true;el('browse').hidden=true;throw Error('Inventory unavailable');}
const shopLink=id=>'https://aureatecrystals.com/pieces/'+encodeURIComponent(id)+'/';
if(catalog.kit){
  el('kit-link').href=shopLink(catalog.kit.id);el('kit-link').textContent=catalog.kit.name+' · $'+catalog.kit.price;
  if(catalog.kit.image){
    const photo=document.createElement('img');
    photo.src=catalog.kit.image;
    photo.alt=catalog.kit.name;
    photo.width=112;
    photo.height=112;
    photo.style.objectFit='contain';
    el('kit').parentElement.after(photo);
  }
  el('care').hidden=false;el('kit').parentElement.lastChild.textContent=' '+catalog.kit.name+' · $'+catalog.kit.price;
}else el('kit').closest('fieldset').hidden=true;
const tags=(stone,key)=>(stone[key]||[]).map(v=>v.trim().toLowerCase().replaceAll('-',' '));
const filters=[['chakra-filter','chakra','All chakras'],['zodiac-filter','zodiac','All signs'],['keyword-filter','properties','All keywords']];
for(const [id,key,label] of filters){
  const select=el(id);select.add(new Option(label,''));
  for(const tag of [...new Set(catalog.stones.flatMap(s=>tags(s,key)))].sort())select.add(new Option(tag[0].toUpperCase()+tag.slice(1),tag));
  select.onchange=browse;
}
function browse(){
 const found=catalog.stones.filter(stone=>filters.every(([id,key])=>{
   const selected=el(id).value;
   return !selected || tags(stone,key).includes(selected);
 }));
 el('matches').replaceChildren();el('match-count').textContent=found.length?found.length+' matching shop pieces':'No pieces match these selections. Try changing one filter.';
 for(const stone of found){
   const link=document.createElement('a');
   link.href=shopLink(stone.productId);
   const image=document.createElement('img');
   image.src=stone.image;
   image.alt='';
   image.loading='lazy';
   link.append(image,node('strong',stone.name));
   const details=document.createElement('dl');
   for(const [label,values] of [['Chakra',stone.chakra],['Zodiac',stone.zodiac],['Key Words',stone.properties]]){
     if(!values?.length)continue;
     const row=document.createElement('div');
     row.append(node('dt',label+':'),node('dd',values.join(', ')));
     details.append(row);
   }
   link.append(details);
   if(stone.choosePiece){
     const card=document.createElement('div');card.className='browse-piece';
     const add=node('button','Add to cart');add.type='button';add.hidden=true;
     link.onclick=e=>{
       e.preventDefault();choosePiece(stone,v=>{
         add.hidden=false;add.textContent='Add piece '+v.label+' to cart · '+currency(v.price);
         add.onclick=()=>{
           sessionStorage.setItem('ac_therapy_items',JSON.stringify([{id:stone.productId,variant:v.label}]));
           location.href=new URLSearchParams(location.search).get('mode')==='test'?'/testing/#cart':'/#cart';
         };
       });
     };
     card.append(link,add);el('matches').append(card);
   }else el('matches').append(link);
 }
}
if(new URLSearchParams(location.search).get('example')==='compassion'){el('intention').value='I want to be kinder to myself and practice self-compassion.';el('chakra-filter').value='heart';el('keyword-filter').value='compassion';}
browse();
const currency=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
let reading,playing;
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
function stopTone(){ if(playing) playing.pause(); playing=null; }
const toneUrls=new Map();
function toneUrl(hz){
  if(toneUrls.has(hz)) return toneUrls.get(hz);
  const rate=12000, samples=5*60*rate;
  const bytes=new ArrayBuffer(44+samples*2), view=new DataView(bytes);
  const tag=(offset,word)=>{for(let i=0;i<word.length;i++) view.setUint8(offset+i,word.charCodeAt(i));};
  tag(0,'RIFF'); view.setUint32(4,bytes.byteLength-8,true); tag(8,'WAVE'); tag(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,2*rate,true); view.setUint16(32,2,true);
  view.setUint16(34,16,true); tag(36,'data'); view.setUint32(40,samples*2,true);
  for(let i=0;i<samples;i++){
    const fade=Math.min(1,i/(rate*.1),(samples-1-i)/(rate*.1));
    view.setInt16(44+i*2,Math.round(4000*fade*Math.sin(2*Math.PI*hz*i/rate)),true);
  }
  const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})); toneUrls.set(hz,url); return url;
}
function tonePlayer(hz){
  const player=document.createElement('audio');
  player.controls=true; player.preload='metadata'; player.src=toneUrl(hz);
  player.style.maxWidth='100%'; player.setAttribute('aria-label','Listen to '+hz+' Hz');
  player.onplay=()=>{if(playing!==player)stopTone();playing=player;};
  return player;
}
const picked=new Map();
function choosePiece(stone,confirm){
  const dialog=el('piece-picker'), select=el('picker-letter');
  el('picker-title').textContent=stone.name;
  select.replaceChildren(new Option('Select a piece',''));
  for(const v of stone.pieces)select.add(new Option('Piece '+v.label+' — '+currency(v.price),v.label));
  select.value=picked.get(stone.id)?.label||'';
  function render(){
    const v=stone.pieces.find(p=>p.label===select.value);
    el('picker-use').disabled=!v;
    el('picker-photos').replaceChildren(...(v?.photos?.length?v.photos:[stone.image]).map((src,i)=>{
      const img=document.createElement('img');img.src=src;img.alt=stone.name+(v?' · Piece '+v.label:'')+' · View '+(i+1);return img;
    }));
  }
  select.onchange=render;render();
  el('picker-back').onclick=()=>dialog.close();
  el('picker-use').onclick=()=>{
    const v=stone.pieces.find(p=>p.label===select.value);if(!v)return;
    dialog.close();confirm(v);
  };
  dialog.showModal();
}
const selected=()=>Array.from(el('stones').querySelectorAll('input:checked'),e=>e.value);
function updateTotal(){
  const chosen=selected();
  const subtotal=catalog.stones.filter(s=>chosen.includes(s.id)).reduce((cents,s)=>cents+Math.round((picked.get(s.id)?.price??s.price)*100),0);
  const kitCents=el('kit').checked?Math.round(catalog.kit.price*100):0;
  const lines=catalog.stones.filter(s=>chosen.includes(s.id)).map(s=>({id:s.id,qty:1,cents:Math.round((picked.get(s.id)?.price??s.price)*100),therapyCard:true}));
  if(kitCents)lines.push({id:catalog.kit.id,qty:1,cents:kitCents});
  const {savings}=crystalBundlePricing(lines);
  el('price').textContent='Subtotal '+currency((subtotal+kitCents-savings)/100)+(savings?' · You save '+currency(savings/100):'');
  el('add').disabled=!chosen.length;
}
function show(result){
  reading=result;el('reflection').textContent=result.reflection;el('stones').replaceChildren();
  for(const entry of result.stones){
    const stone=catalog.stones.find(s=>s.id===entry.id);
    const article=node('article',''),image=document.createElement('img');
    image.src=stone.image;image.alt=stone.name;
    const audio=tonePlayer(stone.hz);
    const choice=node('label','');choice.className='choice';
    const check=document.createElement('input');check.type='checkbox';check.value=stone.id;check.disabled=!stone.available;
    choice.append(check,document.createTextNode('Choose '+stone.name+' · '+currency(stone.price)));
    const details=node('a','View product details');details.href=shopLink(stone.productId);details.target='_blank';details.rel='noopener';
    if(stone.image) article.append(image);
    const availability=node('strong',stone.available?'Available now':'Sold out');
    article.append(node('h3',stone.name),availability,node('p',''),details,node('p',entry.reason),node('blockquote',entry.affirmation),node('p',entry.practice),node('p','Meditation tone: '+stone.hz+' Hz'),audio);if(stone.choosePiece){
      const pick=node('button','Choose your crystal');pick.type='button';pick.className='pick-piece';
      check.disabled=true;choice.hidden=true;
      pick.onclick=()=>choosePiece(stone,v=>{
        picked.set(stone.id,v);article.dispatchEvent(new Event("piecechosen"));pick.textContent='Change piece '+v.label;
        choice.lastChild.textContent=' Piece '+v.label+' — '+currency(v.price);
        choice.hidden=false;check.disabled=false;check.checked=true;updateTotal();
      });
      details.replaceWith(pick);article.append(choice);
    }else if(stone.available)article.append(choice);
    if(stone.available && catalog.kit){
      const box=node('section','');box.className='pair-offer';
      const heading=node('h4','Pair it with a cleansing kit');
      const description=node('p',stone.name+' + '+catalog.kit.name);
      const price=node('p','');
      const quote=()=>{
        const v=picked.get(stone.id);
        const cents=Math.round((v?.price??stone.price)*100),kit=Math.round(catalog.kit.price*100);
        const {savings}=crystalBundlePricing([{id:stone.id,cents,qty:1,therapyCard:true},{id:catalog.kit.id,cents:kit,qty:1}]);
        price.textContent=(stone.choosePiece&&!v?'From ':'')+currency((cents+kit-savings)/100)+' for both · 5% off the Palo Santo kit';
      };
      quote();article.addEventListener('piecechosen',quote);
      const buy=node('button',stone.choosePiece&&!picked.has(stone.id)?'Choose piece & add bundle':'Add bundle to cart');
      buy.type='button';buy.className='primary';
      article.addEventListener('piecechosen',()=>buy.textContent='Add bundle to cart');
      function addPair(v){
        const card=v?entry.pieceCards[v.label]:entry.therapyCard;
        sendToCart([{id:stone.productId,variant:v?.label||stone.variantName,therapyCard:card},{id:catalog.kit.id}]);
      }
      buy.onclick=()=>stone.choosePiece&&!picked.has(stone.id)?choosePiece(stone,addPair):addPair(picked.get(stone.id));
      box.append(heading,description,price,buy);article.append(box);
    }
    el('stones').append(article);
  }
  el('consult').hidden=true;el('result').hidden=false;el('recommendations').focus();updateTotal();
}
el('consult').onsubmit=async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;el('status').textContent='Choosing your crystals…';
  try{const response=await fetch('/.netlify/functions/crystal-therapy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({intention:el('intention').value})});
    const result=await response.json();if(!response.ok)throw Error(result.error);show(result);el('status').textContent='';
  }catch(error){el('status').textContent=error.message||'Please try again.'}finally{button.disabled=false}
};
el('selection').onchange=updateTotal;
el('selection').onsubmit=event=>{
  event.preventDefault();const chosen=selected();if(!chosen.length)return;
  const items=catalog.stones.filter(s=>s.available && chosen.includes(s.id)).map(s=>({id:s.productId,variant:picked.get(s.id)?.label||s.variantName,therapyCard:s.choosePiece?reading.stones.find(e=>e.id===s.id).pieceCards[picked.get(s.id).label]:reading.stones.find(e=>e.id===s.id).therapyCard}));
  if(el('kit').checked)items.push({id:catalog.kit.id});
  sendToCart(items);
};
function sendToCart(items){
  sessionStorage.setItem('ac_therapy_items',JSON.stringify(items));location.href=new URLSearchParams(location.search).get('mode')==='test'?'/testing/#cart':'/#cart';
};
el('save').onclick=()=>{
  const paragraphs=reading.stones.map(s=>{const c=catalog.stones.find(item=>item.id===s.id);return [c.name,s.reason,s.affirmation,s.practice,'Meditation tone: '+c.hz+' Hz: '+location.origin+'/crystal-therapy/#listen-'+c.hz].join('\n')});
  const url=URL.createObjectURL(new Blob([[reading.reflection,...paragraphs].join('\n\n')],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='my-crystal-practice.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
el('again').onclick=()=>{picked.clear();stopTone();el('selection').reset();el('consult').reset();el('result').hidden=true;el('consult').hidden=false;el('intention').focus()};

const savedHz=Number(location.hash.match(/^#listen-([0-9]+(?:\.[0-9]+)?)$/)?.[1]);
if(savedHz>=20 && savedHz<=2000){
  el('meditation-guide').before(node('h2','Meditation tone · '+savedHz+' Hz'),tonePlayer(savedHz));
}

if(!catalog.stones.length){el('consult').hidden=true;el('consult').before(node('p','Intuitively chosen crystals are coming soon.'));}
