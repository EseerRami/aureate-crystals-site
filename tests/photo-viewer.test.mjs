import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function viewer(){
  const element=()=>({style:{},setAttribute(){},append(){},before(){},insertAdjacentHTML(){},focus(){},addEventListener(){},setPointerCapture(){}});
  const main={...element(),src:'https://example.com/a.jpg',getAttribute(){return this.src}};
  const photo={...element(),naturalWidth:600,naturalHeight:900};
  const stage={...element(),clientWidth:360,clientHeight:540,getBoundingClientRect:()=>({left:0,top:0,width:360,height:540}),querySelector:s=>s==='img'?photo:element()};
  const controls=Array.from({length:6},element);
  const launch=element(),dialog={...element(),showModal(){},querySelectorAll:()=>controls,querySelector:s=>s==='.photo-stage'?stage:element()};
  const thumbs=['a','b','c'].map(name=>({dataset:{photo:'/'+name+'.jpg'},hidden:name==='b'}));
  const document={baseURI:'https://example.com/',documentElement:{classList:{add(){}}},body:element(),createElement:t=>t==='button'?launch:dialog,querySelector:()=>main,querySelectorAll:()=>thumbs};
  runInNewContext(readFileSync(new URL('../assets/photo-viewer.js',import.meta.url),'utf8'),{document,window:{HTMLDialogElement:true},URL,ResizeObserver:class{observe(){}}});
  launch.onclick();
  const touch=(type,pointerId,clientX,clientY=270)=>stage['onpointer'+type]({pointerId,clientX,clientY,button:0});
  return {touch,photo,controls,main};
}
test('pinch zooms around the fingers, bounds panning, and resets',()=>{
  const {touch,photo,controls}=viewer();
  touch('down',1,130);touch('down',2,230);touch('move',1,80);touch('move',2,280);
  assert.equal(controls[3].textContent,'200%');
  touch('up',2,280);touch('move',1,800);touch('up',1,800);
  assert.equal(photo.style.transform,'translate(180px,0px) scale(2)');
  controls[3].onclick();
  assert.equal(photo.style.transform,'translate(0px,0px) scale(1)');
});
test('swiping skips hidden lettered photos and preserves the purchase selection',()=>{
  const {touch,photo,controls,main}=viewer();
  touch('down',1,220);touch('up',1,80);
  assert.equal(photo.src,'https://example.com/c.jpg');
  assert.equal(main.src,'https://example.com/a.jpg');
  controls[4].onclick();controls[1].onclick();
  assert.equal(photo.src,main.src);
  assert.equal(controls[3].textContent,'100%');
});
