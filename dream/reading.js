let dreamData = {};
const dreamForm = document.getElementById('dreamForm');
const dreamStatus = document.getElementById('dreamStatus');
const dreamReturn = new URL(location.href);
let dreamOrder = dreamReturn.searchParams.get('dream_order') || localStorage.getItem('ac_dream_order');
if (dreamReturn.searchParams.has('dream_order')) {
  localStorage.setItem('ac_dream_order',dreamOrder);
  dreamReturn.searchParams.delete('dream_order');
  history.replaceState({},'',dreamReturn);
}
let currentNarrative;
async function dreamRequest(action) {
  const response = await fetch('/.netlify/functions/dream-interpretation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,order:dreamOrder,narrative:['pdf','email'].includes(action)?currentNarrative:undefined,dream:!dreamOrder || action==='read'?dreamData:undefined})});
  if (response.ok && action === 'pdf') return response.blob();
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status});
  return result;
}
async function keepDream(action,button) {
  const status = document.getElementById('dreamSaveStatus');
  button.disabled = true;
  status.textContent = action === 'pdf' ? 'Preparing your PDF…' : 'Preparing your email…';
  try {
    const result = await dreamRequest(action);
    if (action === 'pdf') {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(result);
      link.download = 'aureate-dream-reading.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      status.textContent = 'Your PDF is ready.';
    } else if (result.compose) {
      location.href = 'mailto:'+encodeURIComponent(result.recipient)+'?subject='+encodeURIComponent(result.subject)+'&body='+encodeURIComponent(result.text);
      status.textContent = 'Select Send in your email app to keep your reading.';
    } else {
      status.textContent = 'Your reading was sent to your checkout email.';
    }
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
}
async function reopenDreamReading() {
  try {
    const {reading} = await dreamRequest('verify');
    if (reading) renderDreamReading(reading);
  } catch (error) {
    dreamStatus.textContent = error.message;
    if (error.status === 403) { dreamOrder = null; localStorage.removeItem('ac_dream_order'); }
  }
}
const el = id => document.getElementById(id);
function node(tag,text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
dreamForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if (!el('story').value.trim()) { dreamStatus.textContent='Write a little about your dream first.'; el('story').focus(); return; }
  dreamData = {text:el('story').value.trim()};
  const button = dreamForm.querySelector('[type=submit]');
  button.disabled = true;
  dreamStatus.textContent = 'Preparing your personal reading…';
  try { renderDreamReading((await dreamRequest('read')).reading); }
  catch (error) { dreamStatus.textContent = error.message; }
  finally { button.disabled=false; }
});
let playing;
function renderDreamReading({narrative,interp,symbolText,seekText,crystals}) {
  currentNarrative = narrative;
  const article = el('dreamInterpretation');
  article.replaceChildren();
  const sections = narrative?.sections || [{title:'Your interpretation',paragraph:[interp.opening,interp.message,symbolText,seekText].filter(Boolean).join('\n\n')}];
  for (const section of sections) {
    if (section.title) article.append(node('h3',section.title));
    article.append(node('p',section.paragraph));
  }
  const grid = el('stones');
  grid.replaceChildren();
  for (const stone of crystals) {
    const card = document.createElement('details');
    card.className='stone';
    const summary=document.createElement('summary');
    if (stone.image) {
      const photo=document.createElement('img');
      photo.src=stone.image; photo.alt=stone.name; summary.append(photo);
    }
    summary.append(node('span',stone.name));
    card.append(summary,node('p',[stone.description,stone.meaning].filter(Boolean).join(' ')),node('p',[stone.use,stone.reflection].filter(Boolean).join(' ')));
    grid.append(card);
  }
  const sounds=el('sounds');
  sounds.replaceChildren();
  for (const hz of interp.frequencies) {
    const button=node('button','Play '+hz+' Hz');
    button.onclick=async ()=>{
      const same=playing?.button===button;
      if (playing) playing.stop();
      if (same) return;
      const ctx=new (window.AudioContext || window.webkitAudioContext)();
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.frequency.value=hz; gain.gain.value=.05;
      osc.connect(gain);gain.connect(ctx.destination);
      const track={button,stop:()=>{if(playing===track){playing=null;osc.stop();}}};
      playing=track;button.textContent='Stop '+hz+' Hz';
      osc.onended=()=>{ctx.close();button.textContent='Play '+hz+' Hz';if(playing===track) playing=null;};
      osc.start();osc.stop(ctx.currentTime+10);
    };
    sounds.append(button);
  }
  el('entry').hidden=true;el('result').hidden=false;el('readingTitle').focus();
}
el('pdf').onclick=e=>keepDream('pdf',e.currentTarget);
el('email').onclick=e=>keepDream('email',e.currentTarget);
el('again').onclick=()=>{
  playing?.stop(); dreamOrder=null; localStorage.removeItem('ac_dream_order');
  dreamForm.reset();dreamStatus.textContent='';el('dreamSaveStatus').textContent='';
  el('result').hidden=true;el('entry').hidden=false;el('story').focus();
};
if (dreamOrder) reopenDreamReading();
