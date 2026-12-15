import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {launch} from './server.js';
const app=await launch(),errors=[];
let b;
try{
 b=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
  args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
 const p=await b.newPage({viewport:{width:880,height:555}});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,420));});
 p.setDefaultTimeout(16000);
 const shot=async name=>{
   if(!process.env.BR_SHOTS)return;
   mkdirSync(process.env.BR_SHOTS,{recursive:true});
   await p.screenshot({path:process.env.BR_SHOTS+'/'+name+'.jpg',quality:90});
 };
 const arrive=async i=>{
   await p.waitForSelector('#screen[data-level="'+i+'"]');
   await p.waitForTimeout(520);
   console.log('Arrived',await p.title());
 };
 const hold=async(key,fn)=>{
   await p.keyboard.down(key);
   try{await fn();}finally{await p.keyboard.up(key);}
 };
 await p.goto(app.url);
 await arrive(0);
 await p.keyboard.press('Escape');await p.click('#audio');await p.keyboard.press('Escape');
 for(const i of [0,1,2,3,4,5,6,7,11,8,9,10]){
   if(i)await arrive(i);
   assert.ok(await p.isHidden('#name')&&await p.isHidden('#guide')&&await p.isHidden('#menu'));
   if(i===6){await p.keyboard.press('f');await p.waitForTimeout(320);}
   if(i===11){
     await p.waitForTimeout(900);
     await p.keyboard.press('p');await p.click('[data-input=keys]');
     assert.equal(await p.locator('[data-action=crouch],[data-action=jump]').count(),0);
     assert.ok(await p.isVisible('[data-action=dive]'));
     await shot('water-bindings');
     await p.click('[data-input=view]');
     assert.equal(await p.locator('#impact').count(),0);
     assert.equal(await p.locator('#waterRoll').count(),1);
     await p.keyboard.press('Escape');
     await shot('surface');
     await p.keyboard.press('Space');
     await p.waitForSelector('#screen[data-depth="5"]');await p.waitForTimeout(1200);await shot('dive');
   }
   if(i===10)break;
   const z=({0:-4,2:.25,5:-.58,6:.55})[i];
   if(z!==undefined){
     await hold('w',()=>p.waitForFunction(z=>Number(document.getElementById('screen').dataset.position.split(',')[1])<z,z));
     await p.waitForTimeout(480);
     await hold('a',()=>p.waitForSelector('#interactHint:visible'));
   }else await hold('w',()=>p.waitForSelector('#interactHint:visible'));
   await p.waitForTimeout(470);
   await p.keyboard.press('e');
 }
 await hold('w',()=>p.waitForFunction(()=>+document.getElementById('screen').dataset.scroll>=2));
 await p.keyboard.press('Escape');await p.click('#menu');
 assert.match(await p.innerText('#count'),/11.*11/);
 await shot('journal');
 await p.click('#list [value="4"]');await p.click('#jump');await arrive(4);
 const q=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 await q.goto(app.url+'/?level=4');
 await q.waitForSelector('#screen[data-peers="1"]');
 await q.tap('#pauseTouch');await q.tap('#menu');
 assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#journal').clientWidth>=document.querySelector('#journal').scrollWidth),true);
 await q.close();
 assert.deepEqual(errors,[]);
 console.log('PASS: keyboard tour of 11 levels, dive, rolling window, archive jump, second touch client');
}finally{
 if(errors.length)console.error(errors.slice(0,3));
 await b?.close();await app.close();
}
