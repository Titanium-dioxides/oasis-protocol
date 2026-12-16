import {studio} from '../examples/works/server.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import works from '../examples/works/program.json' with {type:'json'};
import {catalog,resolve} from '../sdk/composition.js';

const dir='target/works/';
await mkdir(dir,{recursive:true});
const server=studio().listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
  browser=await chromium.launch({channel:process.env.WORKS_BROWSER||'msedge',args:['--no-proxy-server','--disable-background-timer-throttling']});
  const ctx=await browser.newContext({viewport:{width:1360,height:950},hasTouch:true});
  const errors=[];
  ctx.on('page',page=>{
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(9000);
  const button=(name,page=p)=>page.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  const status=(text,page=p)=>page.locator('output').filter({hasText:text}).waitFor({timeout:16000});
  async function start(id){
    await p.goto(root+'#'+id);
    await p.getByRole('heading',{name:works.find(w=>w.id===id).title}).waitFor();
    await p.locator('summary').waitFor();
  }
  let hits=0;
  const observed={},types=new Set();
  async function check(id){
    const total=resolve(works.find(w=>w.id===id).manifest).order.length;
    await p.waitForFunction(n=>document.querySelectorAll('.list .on').length===n,total).catch(async()=>{
      throw Error(id+' missing '+await p.locator('.list div:not(.on) code').allTextContents()+' '+errors.join(','));
    });
    hits+=total;
    observed[id]=await p.locator('.list .on code').allTextContents();
    const expected=resolve(works.find(w=>w.id===id).manifest).order.map(r=>r.id+'/'+r.key);
    assert.deepEqual(observed[id],expected);
    for(const addr of observed[id])types.add(addr.split('/')[1]);
    console.log(id,await p.locator('summary').textContent());
    await p.screenshot({path:dir+id+'.png'});
  }
  const point=async(x,y)=>{
    const b=await p.locator('canvas').boundingBox();
    return [b.x+b.width*x/960,b.y+b.height*y/540];
  };
  await p.goto(root);await p.locator('.card').nth(4).waitFor();
  await p.screenshot({path:dir+'gallery.png',fullPage:true});
  await start('rest');await click('播放');await status('01 /');await click('暂停');
  await button('跳到选择').tap();await click('替她弹完');await button('已接上旋律').waitFor();
  await check('rest');
  await start('sail');
  await p.touchscreen.tap(...await point(191,151));await p.mouse.click(...await point(191,151));
  await p.keyboard.down('Shift');await p.waitForTimeout(1950);await p.keyboard.up('Shift');
  await check('sail');
  await start('garden');
  await p.touchscreen.tap(...await point(270,390));
  await p.mouse.click(...await point(480,390));await click('种下');await status('潮汐兰');
  for(const pair of [['贝壳','星砂'],['露水','星砂']]){
    for(const name of pair)await click(name);
    await click('种下');
  }
  await status('琉璃草');await check('garden');
  await p.reload();await status('已培育 3/3');
  await start('flock');await button('开启季风').tap();await click('关闭季风');
  await p.mouse.move(...await point(864,214));await p.mouse.down();await status('全部抵达');await p.mouse.up();
  await check('flock');
  await start('radio');await status('西岛');
  const other=ctx.waitForEvent('page');await p.getByText('打开另一座岛 ↗').click();const b=await other;
  await status('东岛',b);await button('＋ 升频',b).click();await button('＋ 升频',b).click();
  await p.bringToFront();await button('静音').tap();await click('打开声音');
  await click('− 降频');await click('− 降频');await status('收到');await status('收到',b);
  await check('radio');await b.close();await status('1/2');
  await p.setViewportSize({width:390,height:844});
  for(const w of works){
    await start(w.id);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),w.id+' overflow');
    if(w.id==='garden')await p.screenshot({path:dir+'mobile.png'});
  }
  await p.goto(root);await p.locator('.card').nth(4).waitFor();
  assert.deepEqual(errors,[]);assert.equal(hits,64);
  const report={instances:hits,types:types.size,observed,untested:Object.keys(catalog).filter(k=>!types.has(k))};
  await writeFile(dir+'coverage.json',JSON.stringify(report,null,2)+'\n');
  console.log('Edge desktop + emulated touch, 2 windows, 390px layout OK');
}finally{await browser?.close();server.close();}
