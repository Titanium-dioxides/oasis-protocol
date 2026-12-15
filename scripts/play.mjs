import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {launchFleet} from '../sdk/world-runtime.js';

const dir=mkdtempSync(join(tmpdir(),'oasis-play-'));
const errors=[];
const app=await launchFleet({dir,opsPort:0});
let browser;
const shot=async(page,name)=>{
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' horizontal overflow');
  if(process.env.OASIS_SHOTS){
    mkdirSync(process.env.OASIS_SHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.OASIS_SHOTS,name+'.jpg'),quality:88});
  }
};
async function createPage(mobile=false){
  const p=await browser.newPage(mobile?{isMobile:true,hasTouch:true,viewport:{width:390,height:844}}:
    {viewport:{width:1260,height:820}});
  p.on('pageerror',err=>errors.push(err.message));
  p.setDefaultTimeout(22000);
  return p;
}
try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':undefined),
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const p=await createPage(),ops=await createPage();
  await p.goto(app.url);
  await p.waitForSelector('#space[data-world="oasis/afterglow"]');
  await p.waitForSelector('#waypoint b:not(:empty)',{state:'attached'});
  assert.ok(await p.isHidden('#caption')&&await p.isHidden('#menu'));
  await shot(p,'archive');
  await ops.goto(app.opsUrl);
  await ops.waitForSelector('#instances article');
  assert.ok(await ops.isDisabled('[data-control=archive]'));
  await ops.click('[data-control=court-a]');
  await ops.click('#commit');
  await ops.waitForSelector('[data-status=paused]');
  assert.ok(await ops.isDisabled('[data-control=court-b]'));
  await ops.click('nav a[href="#news"]');
  const notice='今日开放庭院漫游，欢迎带回潮汐琉璃。';
  await ops.fill('#publish textarea',notice);
  await ops.click('#publish button');await ops.click('#commit');
  await p.keyboard.press('Escape');await p.waitForSelector('#broadcast');
  assert.equal(await p.textContent('#broadcast span'),notice);
  await p.click('#broadcast');
  const message='在档案馆看到了 <书架>，希望能读书。';
  await p.selectOption('#category','idea');await p.fill('#message',message);
  await p.click('#feedback button');
  await p.waitForSelector('#feedback-status:text("已送达")');
  await p.click('#resume');
  await ops.click('nav a[href="#inbox"]');
  await ops.waitForSelector('.ticket button');
  assert.equal(await ops.textContent('.ticket p'),message);
  await ops.click('.ticket button');await ops.click('#commit');
  await ops.waitForSelector('.ticket',{state:'detached'});
  await ops.selectOption('#ticketFilter','closed');
  await ops.waitForSelector('.ticket');
  await ops.click('nav a[href="#news"]');
  await ops.click('#withdraw');await ops.click('#commit');
  await ops.waitForSelector('#withdraw',{state:'hidden'});
  await p.keyboard.press('Escape');await p.click('#waypoint');
  await shot(p,'map');
  await p.click('#destinations button');
  await p.waitForSelector('#waypoint b:text("已到达")',{state:'attached'});
  await p.click('#action');
  await p.waitForSelector('#space[data-instance="court-b"]');
  await p.keyboard.press('Escape');await p.click('#menu');await p.click('[data-tab=community]');
  await p.waitForSelector('#news:text("暂无公告")');
  await p.click('#resume');
  await ops.click('nav a[href="#overview"]');
  await ops.waitForSelector('#crossings:text("1")');
  await shot(ops,'atlas');
  await ops.click('[data-control=court-a]');await ops.click('#commit');
  await ops.waitForSelector('[data-node=court-a][data-status=open]');
  await p.goto(app.url+'/atlas');
  await p.waitForSelector('#instances article');
  assert.equal(await p.locator('[data-control],nav .private:visible').count(),0);
  await p.close();
  const mobile=await createPage(true);
  await mobile.goto(app.url);
  await mobile.waitForSelector('#space[data-position]');
  await shot(mobile,'phone');
  const stick=await mobile.locator('#joystick').boundingBox();
  assert.ok(stick,'touch joystick');
  const session=await mobile.context().newCDPSession(mobile);
  const touch=(type,dy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
    [{x:stick.x+stick.width/2,y:stick.y+stick.height/2+dy}]});
  const z=await mobile.evaluate(()=>Number(document.querySelector('#space').dataset.position.split(',')[1]));
  await touch('touchStart',0);await touch('touchMove',-35);
  await mobile.waitForFunction(start=>Number(document.querySelector('#space').dataset.position.split(',')[1])<start-1,z);
  await touch('touchEnd',0);
  await mobile.tap('#pauseTouch');await shot(mobile,'phone-menu');await mobile.tap('#menu');await shot(mobile,'phone-map');
  await mobile.tap('[data-tab=community]');await shot(mobile,'phone-feedback');
  await mobile.goto(app.opsUrl);
  await mobile.waitForSelector('#instances article');
  await shot(mobile,'phone-atlas');
  assert.ok(await mobile.locator('nav').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await mobile.tap('nav a[href="#fleet"]');
  await mobile.waitForSelector('#numbers',{state:'hidden'});
  await shot(mobile,'phone-fleet');
  assert.deepEqual(errors,[]);
  console.log('PASS: pause, bulletin, feedback, guidance, rerouting, resume, read-only status, phone joystick and mobile layouts.');
}finally{
  if(errors.length)console.error(errors);
  await browser?.close();await app.close();rmSync(dir,{recursive:true,force:true});
}
