import {monthLengths,sunSign} from './zodiac.mjs';
const el=id=>document.getElementById(id);
const catalog=await fetch('/crystal-therapy/catalog.json').then(r=>r.json());
const currency=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
const monthField=el('birthMonth'),dayField=el('birthDay');
const monthNames=new Intl.DateTimeFormat('en-US',{month:'long',timeZone:'UTC'});
for(let m=1;m<=12;m++) monthField.add(new Option(monthNames.format(Date.UTC(2000,m-1,1)),m));
function updateBirthday(){
  const month=Number(monthField.value);
  const limit=monthLengths[month-1] || 31;
  while(dayField.options.length>limit+1)dayField.remove(dayField.options.length-1);
  while(dayField.options.length<=limit){const day=dayField.options.length;dayField.add(new Option(day,day))}
  monthField.required=Boolean(dayField.value);
  dayField.required=Boolean(month);
  el('sunSign').textContent=sunSign(month,Number(dayField.value));
}
monthField.onchange=dayField.onchange=updateBirthday;
el('consult').addEventListener('reset',()=>queueMicrotask(updateBirthday));
updateBirthday();
let reading,playing;
function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
function stopTone(){if(playing){playing();playing=null}}
function listen(hz,button){
  if(button.dataset.active){stopTone();return}
  stopTone();
  const context=new (window.AudioContext||window.webkitAudioContext)();
  const tone=context.createOscillator(),volume=context.createGain();
  tone.frequency.value=hz;volume.gain.setValueAtTime(0,context.currentTime);volume.gain.linearRampToValueAtTime(.035,context.currentTime+.15);
  tone.connect(volume);volume.connect(context.destination);tone.start();tone.stop(context.currentTime+60);
  button.dataset.active='true';button.textContent='Stop tone';
  const finish=()=>{delete button.dataset.active;button.textContent='Listen · '+hz+' Hz';context.close();if(playing===stop)playing=null};
  const stop=()=>{tone.onended=null;tone.stop();finish()};tone.onended=finish;playing=stop;
}
const selected=()=>Array.from(el('stones').querySelectorAll('input:checked'),e=>e.value);
function updateTotal(){
  const chosen=selected();
  const subtotal=catalog.stones.filter(s=>chosen.includes(s.id)).reduce((cents,s)=>cents+Math.round(s.price*100),0);
  el('price').textContent='Subtotal '+currency(subtotal/100+(el('kit').checked?catalog.kit.price:0));
  el('add').disabled=!chosen.length;
}
function show(result){
  reading=result;el('reflection').textContent=result.reflection;el('stones').replaceChildren();
  for(const entry of result.stones){
    const stone=catalog.stones.find(s=>s.id===entry.id);
    const article=node('article',''),image=document.createElement('img');
    image.src=stone.image;image.alt=stone.name;
    const audio=node('button','Listen · '+stone.hz+' Hz');audio.type='button';audio.onclick=()=>listen(stone.hz,audio);
    const choice=node('label','');choice.className='choice';
    const check=document.createElement('input');check.type='checkbox';check.value=stone.id;check.disabled=!stone.available;
    choice.append(check,document.createTextNode('Choose '+stone.name+' · '+currency(stone.price)));
    const details=node('a','View product details');details.href='/pieces/'+encodeURIComponent(stone.productId)+'/';details.target='_blank';details.rel='noopener';
    if(stone.image) article.append(image);
    const availability=node('strong',stone.available?'Available now':'Sold out');
    article.append(node('h3',stone.name),availability,node('p',''),details,node('p',entry.reason),node('blockquote',entry.affirmation),node('p',entry.practice),node('p','Recommended listening frequency: '+stone.hz+' Hz'),audio);if(stone.available) article.append(choice);el('stones').append(article);
  }
  el('consult').hidden=true;el('result').hidden=false;el('recommendations').focus();updateTotal();
}
el('consult').onsubmit=async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;el('status').textContent='Choosing your crystals…';
  try{const response=await fetch('/.netlify/functions/crystal-therapy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({intention:el('intention').value,zodiac:sunSign(Number(monthField.value),Number(dayField.value))})});
    const result=await response.json();if(!response.ok)throw Error(result.error);show(result);el('status').textContent='';
  }catch(error){el('status').textContent=error.message||'Please try again.'}finally{button.disabled=false}
};
el('selection').onchange=updateTotal;
el('selection').onsubmit=event=>{
  event.preventDefault();const chosen=selected();if(!chosen.length)return;
  const items=catalog.stones.filter(s=>s.available && chosen.includes(s.id)).map(s=>({id:s.productId,variant:s.variantName,therapyCard:reading.stones.find(entry=>entry.id===s.id).therapyCard}));
  if(el('kit').checked)items.push({id:catalog.kit.id});
  sessionStorage.setItem('ac_therapy_items',JSON.stringify(items));location.href=new URLSearchParams(location.search).get('mode')==='test'?'/testing/#cart':'/#cart';
};
el('save').onclick=()=>{
  const paragraphs=reading.stones.map(s=>{const c=catalog.stones.find(item=>item.id===s.id);return [c.name,s.reason,s.affirmation,s.practice,'Recommended listening frequency: '+c.hz+' Hz: '+location.origin+'/crystal-therapy/#listen-'+c.hz].join('\n')});
  const url=URL.createObjectURL(new Blob([[reading.reflection,...paragraphs].join('\n\n')],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='my-crystal-practice.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
el('again').onclick=()=>{stopTone();el('selection').reset();el('consult').reset();el('result').hidden=true;el('consult').hidden=false;el('intention').focus()};

const savedTone = catalog.stones.find(stone=>location.hash==='#listen-'+stone.hz);
if(savedTone){
  const audio=node('button','Listen · '+savedTone.hz+' Hz');
  audio.type='button';audio.onclick=()=>listen(savedTone.hz,audio);
  el('consult').before(node('h2',savedTone.name),audio);
}

if(!catalog.stones.length){el('consult').hidden=true;el('consult').before(node('p','Intuitively chosen crystals are coming soon.'));}
