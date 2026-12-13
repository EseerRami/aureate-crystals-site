import {supabase} from './client.mjs';
async function prepareFile(file){
 let type=file.type||({'pdf':'application/pdf','txt':'text/plain','csv':'text/csv'}[file.name.split('.').pop().toLowerCase()]);
 if(!['image/jpeg','image/png','image/webp','application/pdf','text/plain','text/csv'].includes(type))throw Error('Use JPG, PNG, WebP, PDF, TXT, or CSV. Export HEIC photos as JPG first.');
 if(file.size>15*1024*1024)throw Error('Choose a file under 15 MB (PDF and text files must be under 3 MB).');
 let blob=file;
 if(type.startsWith('image/')){
  const bitmap=await createImageBitmap(file);try{const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));type='image/jpeg';}finally{bitmap.close();}
 }
 if(!blob||blob.size>3*1024*1024)throw Error('File is too large. Use a smaller image or a PDF under 3 MB.');
 if(type.startsWith('text/')&&blob.size>100000)throw Error('Text receipts must be under 100 KB.');
 const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('Could not open this file.'));r.readAsDataURL(blob);});
 return {name:file.name.slice(0,200),type,data};
}
export function receiptEditor(dialog,onDraft){
 const d=dialog('Autofill from a receipt',`<form id="receipt-form"><fieldset><p>Choose a receipt photo, screenshot, invoice, or order confirmation. AI will prepare a material order for you to review.</p><label>Receipt attachment<input id="receipt-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,text/csv,.pdf,.txt,.csv" required></label><p class="hint">JPG, PNG, WebP, PDF, TXT, or CSV. Photos up to 15 MB are resized; PDFs up to 3 MB; text up to 100 KB. You can also paste a screenshot into this dialog.</p><p class="hint">The attachment is sent to OpenAI to read it. It is not saved in this dashboard. Only the order fields you review and save are retained here.</p><p id="receipt-selection" class="hint"></p><p id="form-status" class="status" role="status"></p><div class="dialog-actions"><span></span><button class="primary">Read receipt</button></div></fieldset></form>`);
 const form=d.querySelector('form'),fileInput=d.querySelector('#receipt-file'),status=d.querySelector('#form-status');let pasted=null,controller=null;
 const selection=()=>{d.querySelector('#receipt-selection').textContent=(pasted||fileInput.files[0])?.name||'';};
 fileInput.onchange=()=>{pasted=null;fileInput.required=true;selection();};
 d.addEventListener('paste',e=>{const file=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(file&&!controller){e.preventDefault();pasted=file;fileInput.required=false;selection();}});
 d.addEventListener('close',()=>controller?.abort(),{once:true});
 form.onsubmit=async e=>{e.preventDefault();const file=pasted||fileInput.files[0];if(!file)return;const field=form.querySelector('fieldset');field.disabled=true;status.textContent='Reading receipt… this can take up to a minute.';controller=new AbortController();
  try{const body=await prepareFile(file);if(controller.signal.aborted)return;const {data}=await supabase.auth.getSession();if(!data.session)throw Error('Sign in again.');const r=await fetch('/.netlify/functions/box-receipt',{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await r.json();if(!r.ok)throw Error(result.error||'Could not read this receipt.');if(!d.open)return;controller=null;d.close();onDraft(result.draft);
  }catch(err){if(err.name!=='AbortError'&&d.open){status.textContent=err.message||'Could not read this receipt.';field.disabled=false;controller=null;}}
 };
}
