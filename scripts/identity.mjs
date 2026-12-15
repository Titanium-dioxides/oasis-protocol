import {chromium} from 'playwright';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {launchFleet} from '../sdk/world-runtime.js';

const dir=mkdtempSync(join(tmpdir(),'oasis-identity-'));
let app,browser;
try{
  if(!process.env.IDENTITY_TEST_URL)app=await launchFleet({dir});
  const url=app?.url??process.env.IDENTITY_TEST_URL;
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const context=await browser.newContext({viewport:{width:1180,height:890}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('response',async r=>{if(!r.ok()&&r.url().endsWith('/spatial')){
    const data=await r.json().catch(()=>({}));console.error('Spatial error',data.error);
  }});
  page.setDefaultTimeout(12500);
  const open=async()=>{
    await page.waitForSelector('#identity-button:enabled',{state:'attached'});
    await page.keyboard.press('Escape');await page.click('#identity-button');
    await page.waitForSelector('#save-identity:enabled');
  };
  const save=async()=>{
    await page.click('#save-identity');
    await page.locator('#passport').waitFor({state:'hidden'});
  };
  const visit=async world=>{
    await page.keyboard.down('w');
    try{await page.waitForSelector('#action:visible');}finally{await page.keyboard.up('w');}
    await page.waitForTimeout(350);
    await page.keyboard.press('e');
    await page.waitForSelector('#space[data-world="oasis/'+world+'"]');
    await page.locator('#action').waitFor({state:'hidden'});
  };
  const archive=page.locator('fieldset').filter({hasText:'余晖档案馆'});
  const ready=()=>page.waitForFunction(()=>document.getElementById('identity-button').textContent==='远汐');
  await page.goto(url);
  await open();
  await page.fill('#nickname','远汐');
  await page.getByLabel('深海蓝').click();
  await archive.getByLabel('昵称与外观').check();
  await archive.getByLabel('指南针').check();
  await save();await ready();
  await open();
  const firstId=await page.getAttribute('#passport-id','title');
  assert.match(firstId,/^oasis:uid:[0-9a-f]{64}$/);
  await page.click('#passport-close');
  await visit('stillwater');
  await open();
  assert.equal(await page.locator('#inventory .locked').count(),0);
  await archive.getByLabel('潮汐琉璃').check();
  await save();
  await visit('afterglow');
  await page.keyboard.press('Escape');await page.click('#menu');
  assert.match(await page.innerText('#guide'),/潮汐琉璃/);
  await page.click('#resume');
  await page.reload();await ready();await open();
  assert.equal(await page.getAttribute('#passport-id','title'),firstId);
  assert(await archive.getByLabel('潮汐琉璃').isChecked());
  if(process.env.IDENTITY_SHOT)await page.screenshot({path:process.env.IDENTITY_SHOT});
  await page.setViewportSize({width:380,height:740});
  assert(await page.locator('#passport').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await Promise.all([page.waitForEvent('load'),page.click('#as-guest')]);
  await page.waitForSelector('#identity-button:enabled',{state:'attached'});
  await open();
  await page.waitForSelector('#save-identity:enabled');
  assert.equal(await page.innerText('#save-identity'),'使用本机身份');
  await save();await ready();
  assert.deepEqual(errors,[]);
  console.log('PASS: browser enrollment, two world visits, reward, sharing, reload, guest and return.');
}finally{
  await browser?.close();await app?.close();rmSync(dir,{recursive:true,force:true});
}
