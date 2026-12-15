import {chromium} from 'playwright';
import {launch,install} from '../sdk/index.js';
import {startAtlas} from '../atlas/server.js';
import {atlasIdentity} from '../atlas/core.js';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=mkdtempSync(join(tmpdir(),'oasis-atlas-')),live=process.argv[2];
const out='target/atlas-'+(live?'live':'local');
mkdirSync(out,{recursive:true});
let group,consoleApp,browser,page;
try{
  if(!live){
    const gameDir=join(dir,'game');
    await install('layers/starport',gameDir);
    group=await launch(gameDir,0,undefined,undefined,'engine/demo',atlasIdentity(dir).publicKey);
    consoleApp=await startAtlas({dir,port:0,game:group.url,interval:3000});
  }
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  page=await browser.newPage({viewport:{width:1440,height:980}});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  const shot=name=>page.screenshot({path:out+'/'+name+'.png',fullPage:true});
  const see=s=>page.getByText(s,{exact:false}).first().waitFor();
  await page.goto(live??consoleApp.url);
  await page.locator('#spatial:not([hidden])').waitFor();
  await see('已接入 6 个世界');
  assert.equal(await page.locator('.node').count(),6);
  await shot('overview');
  await click('全面巡检');
  await see('6 / 6 个世界在线');
  await page.fill('#question','从雾港站怎么去星帆台');
  await page.locator('#question').press('Enter');
  await see('云汀站 → 星帆台');
  await click('极昼花园');
  await see('暂停入场 15 分钟');
  await shot('control');
  if(!live){
    await click('暂停入场 15 分钟');
    await click('确认暂停入场');
    await see('暂停入场已执行');
    await page.locator('#metrics').getByText('1 个世界暂停入场').waitFor();
    await click('极昼花园');
    await click('恢复入场');
    await click('确认恢复入场');
    await see('恢复入场已执行');
    await page.fill('#question','记住 极昼花园维护已结束');
    await page.locator('#question').press('Enter');
    await see('已写入长期记忆');
    await click('长期记忆');
    await page.locator('#records').getByText('极昼花园维护已结束').waitFor();
    await click('操作审计');await see('确认恢复入场');
    await click('世界总览');
  }else await click('关闭');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log(live?'Live ATLAS read-only checks passed':'Console approvals, recovery, memory, audit, routes and mobile passed');
}catch(e){
  await page?.screenshot({path:out+'/failure.png',fullPage:true}).catch(()=>{});
  console.log((await page?.locator('body').innerText().catch(()=>'')??'').slice(-600));
  throw e;
}finally{
  await browser?.close();await consoleApp?.close();await group?.close();rmSync(dir,{recursive:true,force:true});
}
