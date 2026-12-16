import {host} from '../examples/native-worlds/server.mjs';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import assert from 'node:assert/strict';

const dir='target/native-worlds';
await mkdir(dir,{recursive:true});
const service=await host({dir,backend:process.env.OASIS_RUNTIME_BIN?'rust':'auto'});
let browser,child,log='';
try{
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  const page=await browser.newPage({viewport:{width:1240,height:760}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const wait=(key,value)=>page.waitForFunction(([k,v])=>document.body.dataset[k]===v,[key,value]);
  await page.goto(service.url);
  await wait('near','ora');
  await page.locator('#play').click();
  const bin=process.env.GODOT??(process.platform==='win32'?'target/godot/Godot_v4.5.1-stable_win64_console.exe':'godot');
  child=spawn(bin,['--headless','--path','engine/native','--script','res://NativeVisitTest.gd','--','--unified','--server='+service.url],{windowsHide:true});
  const exited=once(child,'exit');
  for(const out of [child.stdout,child.stderr])out.on('data',d=>log+=d.toString());
  await wait('peers','1');
  await page.keyboard.press('e');
  await wait('event','blue-light');
  await page.screenshot({path:dir+'/unity.png'});
  await wait('peers','0');
  async function cross(near,world){
    await page.keyboard.down('w');await wait('near',near);
    await page.keyboard.up('w');await page.keyboard.press('e');
    await wait('world',world);
  }
  await cross('crypt','crypt');
  await wait('peers','1');await wait('event','amber-light');
  await page.screenshot({path:dir+'/unreal.png'});
  await cross('ramps','ramps');
  await wait('event','blue-light');await wait('peers','1');await wait('peers','0');
  const [code]=await exited;
  assert.equal(code,0,log);
  assert.ok(log.includes('OASIS_NATIVE_ROUND_TRIP')&&!log.includes('SCRIPT ERROR'),log);
  assert.deepEqual(errors,[]);
  await page.goto('about:blank');
  let counts;
  for(let i=0;i<20;i++){
    counts=await (await fetch(service.url+'/stats')).json();
    if(!counts.active)break;
    await page.waitForTimeout(100);
  }
  assert.equal(counts.active,0);
  const result={backend:service.backend,clients:['Three.js (Chromium)','Godot 4 (headless)'],
    route:['ramps','crypt','ramps'],activatedBy:{'blue-light':'browser','amber-light':'godot'},remaining:counts.active,log};
  await writeFile(dir+'/cross.json',JSON.stringify(result,null,2));
  console.log(result);
}catch(e){
  console.error(log);
  if(browser?.contexts()[0]?.pages()[0])console.error(await browser.contexts()[0].pages()[0].locator('body').innerText().catch(()=>'-'));
  throw e;
}finally{
  if(child&&child.exitCode===null)child.kill();
  await browser?.close();await service.close();
}
