const $=id=>document.getElementById(id);
const sampleMode=false;
let records=[], next=null, completed=false, current, busy=false;
function message(s){$('msg').textContent=s}
function money(o){return new Intl.NumberFormat('en-US',{style:'currency',currency:o.currency}).format(o.total/100)}
function date(d){return new Date(d).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}
async function api(id,body,cursor){
  if(sampleMode)return sampleRequest(id,body);
  const user=window.netlifyIdentity?.currentUser();if(!user)throw Error('Sign in to view orders.');
  const url=new URL('/.netlify/functions/inventory-orders',location.origin);
  if(id)url.searchParams.set('id',id);if(cursor)url.searchParams.set('after',cursor);
  const r=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+await user.jwt(),...(body?{'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body),cache:'no-store'});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Could not load orders.');return data;
}
function render(){
  $('detail').hidden=true;$('list').hidden=false;$('open').setAttribute('aria-pressed',String(!completed));$('done').setAttribute('aria-pressed',String(completed));
  $('rows').replaceChildren();const matches=records.filter(o=>Boolean(o.fulfillment)===completed);
  for(const order of matches){const b=document.createElement('button');b.className='order';const title=document.createElement('strong');title.textContent=order.name;
  const detail=document.createElement('span');detail.textContent=[date(order.date),money(order),order.fulfillment?.tracking,order.fulfillment?.emailPending?'Email pending':''].filter(Boolean).join(' · ');b.append(title,detail);b.onclick=()=>openOrder(order.id);$('rows').append(b)}
  if(!matches.length)$('rows').textContent=completed?'No completed orders on the loaded pages.':'No orders to fulfill on the loaded pages.';
  $('more').hidden=!next;
}
async function load(older=false){if(busy)return;busy=true;message('Loading orders…');try{const page=await api(null,null,older?next:null);records=older?[...new Map([...records,...page.orders].map(o=>[o.id,o])).values()]:page.orders;next=page.next;message('');render()}catch(e){message(e.message)}finally{busy=false}}
async function openOrder(id){if(busy)return;busy=true;message('Opening order…');try{
 current=await api(id);$('list').hidden=true;$('detail').hidden=false;$('title').textContent=current.name;$('meta').textContent=date(current.date)+' · '+money(current)+' · Order '+current.id.slice(-8);
 $('items').replaceChildren(...current.items.map(i=>{const li=document.createElement('li');li.textContent=i.quantity+' × '+i.name;return li}));
 const a=current.address||{};$('address').textContent=[current.name,a.line1,a.line2,[a.city,a.state,a.postal_code].filter(Boolean).join(', '),a.country,current.email].filter(Boolean).join('\n');
 $('completed').textContent=current.fulfillment?'Completed '+date(current.fulfillment.completedAt):'Awaiting fulfillment';
 $('tracking').value=current.fulfillment?.tracking||'';$('save').textContent=current.fulfillment?.emailPending?'Retry shipment email':current.fulfillment?'Update tracking':'Mark completed';message('');
 }catch(e){message(e.message)}finally{busy=false}}
$('finish').onsubmit=async e=>{e.preventDefault();if(busy)return;const tracking=$('tracking').value.trim();if(!/^[A-Za-z0-9][A-Za-z0-9 -]{2,79}$/.test(tracking)){message('Enter a valid tracking number.');return}
 busy=true;$('save').disabled=true;try{const f=await api(current.id,{tracking,version:current.fulfillment?.version??null});records.find(o=>o.id===current.id).fulfillment=f;completed=true;render();message(f.emailPending?'Tracking saved. Shipment email pending.':'Completed · Tracking '+f.tracking)}
 catch(e){message(e.message)}finally{busy=false;$('save').disabled=false}};
$('open').onclick=()=>{completed=false;message('');render()};$('done').onclick=()=>{completed=true;message('');render()};$('more').onclick=()=>load(true);$('back').onclick=()=>{if(!busy){message('');render()}};
if(sampleMode){$('preview').hidden=false;load()}else{
 const identity=window.netlifyIdentity;
 function session(){records=[];current=null;$('list').hidden=true;$('detail').hidden=true;$('login').hidden=Boolean(identity?.currentUser());if(identity?.currentUser())load();else message('Sign in with your inventory account.')}
 $('login').onclick=()=>identity?.open('login');identity?.on('init',session);identity?.on('login',()=>{identity.close();session()});identity?.on('logout',session);session();
}
