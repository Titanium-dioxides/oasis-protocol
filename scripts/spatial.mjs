import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {launch} from '../src/launch.js';

const live=process.argv[2],tmp=mkdtempSync(join(tmpdir(),'oasis-spatial-'));
const out='target/spatial-'+(live?'live':'local');
mkdirSync(out,{recursive:true});
if(!live)process.env.OASIS_ENCOUNTER_RATE='1';
let host,browser,a,b;
try{
  if(!live)host=await launch(tmp);
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const errors=[];
  const visit=async()=>{
    const page=await browser.newPage({viewport:{width:1100,height:680},hasTouch:true});
    page.setDefaultTimeout(16000);
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message);});
    page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,950));errors.push(m.text());}});
    await page.goto(live??host.url);
    await page.waitForSelector('#space[data-level="0"]');
    return page;
  };
  const shot=(page,name)=>page.screenshot({path:out+'/'+name+'.png'});
  const peers=(page,n)=>page.waitForSelector('#space[data-peers="'+n+'"]');
  const level=(page,n)=>page.waitForSelector('#space[data-level="'+n+'"]');
  async function forward(page,until){
    await page.keyboard.down('w');
    try{await page.waitForFunction(z=>Number(document.querySelector('#space').dataset.position.split(',')[1])<=z,until);}
    finally{await page.keyboard.up('w');}
    await page.waitForTimeout(500);
  }
  async function through(page,name){
    await forward(page,-11.9);
    const prompt=page.locator('#action');
    await prompt.waitFor();
    assert((await prompt.getAttribute('aria-label')).includes(name));
    await page.keyboard.press('e');
    await page.waitForFunction(()=>Number(document.querySelector('#space').dataset.position.split(',')[1])>5);
  }
  async function assist(page){
    await page.keyboard.press('Escape');await page.click('#menu');await page.click('#assist');await level(page,1);
  }
  a=await visit();await shot(a,'empty');b=await visit();
  await peers(a,0);await peers(b,0);
  // One uninterrupted press, no door input, loading overlay or layer transition.
  const samples=[];
  a.on('response',async response=>{
    if(response.url().endsWith('/spatial')&&response.ok()){
      const s=await response.json().catch(()=>null);
      if(s?.level===0)samples.push(s);
    }
  });
  await a.keyboard.down('w');
  try{
    await a.waitForFunction(()=>Number(document.querySelector('#space').dataset.crossings)>=4,null,{timeout:85000});
  }finally{await a.keyboard.up('w');}
  await a.waitForTimeout(550);
  assert.equal(new Set(samples.map(s=>s.frame)).size,1);
  const centers=[...new Set(samples.map(s=>s.seed))];
  assert(centers.length>=5);
  let distance=0;
  for(let i=1;i<samples.length;i++){
    const before=samples[i-1],after=samples[i];
    assert.equal(after.tiles.length,9);
    if(before.seed!==after.seed){
      assert.equal(before.tiles[1],after.seed);
      assert.equal(before.tiles.filter(id=>after.tiles.includes(id)).length,6);
      distance+=24;
    }
    distance+=before.self.z-after.self.z;
  }
  assert(distance>81);
  console.log('Continuous walk',distance.toFixed(1),'metres, regions',centers.length);
  await shot(a,'beyond');
  if(!live){
    await b.keyboard.down('w');
    try{await b.waitForSelector('#space[data-peers="1"]',{timeout:85000});}
    finally{await b.keyboard.up('w');}
    await peers(a,1);await peers(b,1);
    await shot(b,'encounter');
    console.log('Two independent browsers encountered one another');
  }
  await assist(a);await peers(b,0);await shot(a,'concourse');
  await assist(b);await peers(b,1);await peers(a,1);
  await b.setViewportSize({width:390,height:844});await shot(b,'mobile');
  const cdp=await b.context().newCDPSession(b);
  const pad=await b.locator('#joystick').boundingBox();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pad.x+54,y:pad.y+8}]});
  await b.waitForFunction(()=>Number(document.querySelector('#space').dataset.position.split(',')[1])<7);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await forward(a,-3.5);await through(a,'静水浴场');await level(a,2);await peers(b,0);
  await shot(a,'baths');await through(a,'交汇层');await level(a,1);await peers(a,1);
  assert.deepEqual(errors,[]);
  console.log('Independent spawns, physical co-presence, separation, touch and bath round trip passed');
}catch(e){await a?.screenshot({path:out+'/failure.png'}).catch(()=>{});throw e;}
finally{await browser?.close();await host?.close();rmSync(tmp,{recursive:true,force:true});}
