import {chromium} from 'playwright';
import {launch,install} from '../sdk/index.js';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const live=process.argv[2],dir=mkdtempSync(join(tmpdir(),'oasis-motion-'));
const out='target/movement-'+(live?'live':'local');
mkdirSync(out,{recursive:true});
let game,browser,page;
try{
  if(!live){
    await install('layers/starport',dir);
    game=await launch(dir,0,undefined,undefined,'engine/demo');
  }
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  page=await browser.newPage({hasTouch:true,viewport:{width:1360,height:800}});
  const cdp=await page.context().newCDPSession(page);
  const issues=[];
  page.on('pageerror',e=>{issues.push(e.message);console.error(e.message);});
  page.on('console',m=>{if(m.type()==='error'){issues.push(m.text());console.log(m.text().slice(0,140));}});
  page.setDefaultTimeout(live?105000:24000);
  const shot=name=>page.screenshot({path:out+'/'+name+'.png'});
  const button=name=>page.getByRole('button',{name,exact:true}).click();
  const sky=page.locator('#sky');
  const pos=async el=>(await el.getAttribute('data-position',{timeout:4000})).split(',').map(Number);
  async function travel(el,axis,delta,key){
    const start=await pos(el);
    if(key)await page.keyboard.down(key);
    else{
      const pad=await page.locator('#joystick').boundingBox();
      assert(pad);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pad.x+pad.width*.5,y:pad.y+pad.height*.12}]});
    }
    const until=Date.now()+4500;
    while(Date.now()<until&&((await pos(el))[axis]-start[axis])*Math.sign(delta)<Math.abs(delta))await page.waitForTimeout(60);
    if(key)await page.keyboard.up(key);
    else await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await page.waitForTimeout(360);
    const end=await pos(el);
    console.log(key??'touch',start,'->',end);
    assert((end[axis]-start[axis])*Math.sign(delta)>=Math.abs(delta),'no movement');
    await page.waitForTimeout(480);
    assert.deepEqual(await pos(el),end,'movement did not stop');
  }
  await page.goto(new URL('/journey',live??game.url).href);
  await page.waitForSelector('#joystick');
  await page.waitForSelector('#sky[data-position]');
  const spawn=await pos(sky);
  await shot('start');
  await travel(sky,1,-2,'w');
  await travel(sky,0,.9,'ArrowRight');
  await shot('walk');
  await button('重置视角');
  await page.waitForTimeout(350);
  assert.deepEqual(await pos(sky),spawn);
  await button('询问阿澄');
  await page.keyboard.type('wasd',{delay:110});
  assert.equal(await page.locator('#question').inputValue(),'wasd');
  assert.deepEqual(await pos(sky),spawn);
  await button('返回');
  await page.setViewportSize({width:390,height:844});
  await page.reload();
  await page.waitForSelector('#joystick');
  await page.waitForSelector('#sky[data-position]');
  await shot('mobile');
  await travel(sky,1,-.8);
  for(const label of ['星光门 → 观星台','极昼花园 → 晨光桥']){
    await page.locator('#gates').click();
    await button(label);
    await page.waitForSelector('#universe');
    const frame=page.frameLocator('iframe.godot');
    const canvas=frame.locator('canvas[data-position]');
    await canvas.waitFor({timeout:6000});
    await travel(canvas,1,-.85,'w');
    await travel(canvas,1,-.65);
    await shot(label.startsWith('星')?'hall':'garden');
    await page.keyboard.press('e');
    await page.waitForSelector('#gates');
  }
  await page.setViewportSize({width:1280,height:800});
  await button('交还铜钥匙');
  await button('登车去云汀站 →');
  await page.getByText('下潜至回声井 ↓',{exact:true}).waitFor();
  await travel(sky,0,-.65,'a');
  await button('下潜至回声井 ↓');
  await page.getByText('回声井',{exact:true}).waitFor();
  await travel(sky,1,-1,'ArrowUp');
  assert.deepEqual(issues,[]);
  console.log('OK: keyboard, touch, camera reset, typing, both engines, world changes');
}catch(e){await page?.screenshot({path:out+'/failure.png'}).catch(()=>{});throw e;}
finally{await browser?.close();await game?.close();rmSync(dir,{recursive:true,force:true});}
