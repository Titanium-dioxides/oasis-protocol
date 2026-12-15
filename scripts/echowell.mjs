import { chromium } from 'playwright';
import { launch } from '../src/launch.js';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,mkdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadWorld } from '../src/world.js';

const temp=mkdtempSync(join(tmpdir(),'oasis-well-'));
const output=process.argv[2]?'target/well-live':'target/well-local';
mkdirSync(output,{recursive:true});
let group,browser;
try{
  if(!process.argv[2])group=await launch(temp);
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
  await click('下潜至回声井 ↓');
  await see('回声井');
  assert(await page.locator('#reset').isVisible(),'WebGL not available');
  await shot('arrival');
  await click('询问听澜');
  await page.fill('#question','你是谁？');
  await click('发送');
  await page.getByText(/我叫听澜/).waitFor();
  await click('敲浮钟');
  await see('失谐 · 余音消散');
  await click('重新听音');
  await click('敲沉钟');
  await see('初响 · 一 / 三');
  await page.reload();
  await see('初响 · 一 / 三');
  await click('敲浮钟');
  await see('应声 · 二 / 三');
  await click('敲沉钟');
  await see('三响 · 井门开启');
  await shot('open');
  await click('归还大海');
  await see('结局 · 鲸落之后');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  await click('查看旅程');
  const downloads=page.getByText('下载世界包',{exact:true});
  await downloads.nth(2).waitFor();
  assert.equal(await downloads.count(),3);
  for(const [i,world] of ['fogharbor','skypier','echowell'].entries()){
    const [file]=await Promise.all([page.waitForEvent('download'),downloads.nth(i).click()]);
    const data=JSON.parse(readFileSync(await file.path(),'utf8'));
    assert.equal(data.world,world);
    console.log(world,loadWorld(data).heads);
  }
  assert.deepEqual(issues,[]);
  console.log('OK: two signed transfers, conversation, retry, reload, sea ending, three exports');
}catch(err){
  await browser?.contexts()[0]?.pages()[0]?.screenshot({path:output+'/failure.png'}).catch(()=>{});
  throw err;
}finally{
  await browser?.close();
  await group?.close();
  rmSync(temp,{recursive:true,force:true});
}
