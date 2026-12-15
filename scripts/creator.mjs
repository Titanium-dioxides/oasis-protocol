import { chromium } from 'playwright';
import { launch } from '../src/launch.js';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,mkdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadWorld } from '../src/world.js';

const temp=mkdtempSync(join(tmpdir(),'oasis-creator-'));
const output=process.argv[2]?'target/creator-live':'target/creator-local';
mkdirSync(output,{recursive:true});
let group,browser;
try{
  if(!process.argv[2])group=await launch(temp,0,undefined,'layers/starport');
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const page=await browser.newPage({viewport:{width:1360,height:800}});
  page.setDefaultTimeout(25000);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',e=>{if(e.type()==='error')issues.push(e.text());});
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const see=text=>page.getByText(text,{exact:true}).waitFor();
  const shot=name=>page.screenshot({path:output+'/'+name+'.png'});
  await page.goto(new URL('/journey',process.argv[2]??group.url).href);
  await click('交还铜钥匙');
  await click('登车去云汀站 →');
  await see('下潜至回声井 ↓');
  await click('跃迁至星帆台 ↗');
  await see('星帆台');
  assert(await page.locator('#reset').isVisible());
  await page.waitForFunction(()=>document.querySelector('#sky').dataset.mesh==='starport');
  await shot('arrival');
  const startZ=await page.locator('#sky').evaluate(el=>Number(el.dataset.position.split(',')[1]));
  await page.keyboard.down('w');
  await page.waitForFunction(z=>Number(document.querySelector('#sky').dataset.position.split(',')[1])<z-.5,startZ);
  await page.keyboard.up('w');
  await click('重置视角');
  await click('询问迟星');
  await page.fill('#question','你是谁？');
  await click('发送');
  await page.getByText(/我是迟星/).waitFor();
  await click('把车票折成帆');
  await see('风已抵达');
  await page.reload();
  await see('风已抵达');
  await page.waitForFunction(()=>document.querySelector('#sky').dataset.mesh==='starport');
  await click('驶向长夜');
  await see('结局 · 群星归航');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  await click('查看旅程');
  const downloads=page.getByText('下载世界包',{exact:true});
  await downloads.nth(2).waitFor();
  assert.equal(await downloads.count(),3);
  for(const [i,world] of ['fogharbor','skypier','starport'].entries()){
    const [file]=await Promise.all([page.waitForEvent('download'),downloads.nth(i).click()]);
    const data=JSON.parse(readFileSync(await file.path(),'utf8'));
    assert.equal(data.world,world);
    console.log(world,loadWorld(data).heads);
  }
  assert.deepEqual(issues,[]);
  console.log('OK: two signed transfers, conversation, retry, reload, creator OBJ, three exports');
}catch(err){
  await browser?.contexts()[0]?.pages()[0]?.screenshot({path:output+'/failure.png'}).catch(()=>{});
  throw err;
}finally{
  await browser?.close();
  await group?.close();
  rmSync(temp,{recursive:true,force:true});
}
