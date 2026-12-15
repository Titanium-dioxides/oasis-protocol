import {chromium} from 'playwright';
import {createServer} from 'node:net';
import {launch,engineIdentity,serveEngine,installEngine,readBuild} from '../sdk/index.js';
import {join} from 'node:path';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {save} from '../sdk/package.js';
import assert from 'node:assert/strict';

const dir=mkdtempSync(join(tmpdir(),'oasis-engine-')),live=process.argv[2];
const out='target/engine-'+(live?'live':'local');
mkdirSync(out,{recursive:true});
let peer,game,browser,page;
try{
  if(!live){
    const socket=createServer();
    await new Promise(done=>socket.listen(0,'127.0.0.1',done));
    const port=socket.address().port;
    await new Promise(done=>socket.close(done));
    const host=join(dir,'host.json');
    save(host,engineIdentity(dir));
    peer=await serveEngine('engine/demo',{dir:join(dir,'peer'),host,parent:'http://127.0.0.1:'+port});
    await installEngine(readBuild('engine/demo').manifest,peer.descriptor,dir);
    game=await launch(dir,port);
  }
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(live?95000:22000);
  const issues=[];
  page.on('pageerror',e=>{console.error(e);issues.push(e.message);});
  page.on('console',m=>{if(m.type()==='error'){issues.push(m.text());console.log(m.text().slice(0,200));}});
  const shot=id=>page.screenshot({path:out+'/'+id+'.png'});
  await page.goto(new URL('/journey',live??game.url).href);
  const check=async(id,x)=>{
    await page.locator('#universe').waitFor();
    assert.equal(await page.locator('#engineTitle').innerText(),'极昼花园');
    const frame=page.frameLocator('iframe.godot');
    const spawn=await frame.locator('body').getAttribute('data-spawn',{timeout:4000});
    console.log(spawn);
    assert(spawn.startsWith(id+'/'+x+'/'));
    if(peer)assert.equal(new URL(page.frames()[1].url()).origin,peer.descriptor.url);
    await shot(id);
  };
  for(const [id,label,x] of [['sunrise','晨光桥',0],['grove','花树下',4]]){
    await page.locator('#gates').click();
    await shot('menu');
    await page.getByText('极昼花园 → '+label,{exact:true}).click();
    await check(id,x);
    if(x===0){
      const canvas=page.frameLocator('iframe.godot').locator('canvas');
      await page.keyboard.down('w');
      await canvas.evaluate(el=>new Promise((resolve,reject)=>{
        const deadline=performance.now()+5000;
        const tick=()=>{
          if(Number(el.dataset.position.split(',')[1])<7.5)return resolve();
          if(performance.now()>deadline)return reject(Error('Engine did not move'));
          requestAnimationFrame(tick);
        };
        tick();
      }));
      await page.keyboard.up('w');
      await page.reload();
      await check(id,x);
      await page.mouse.click(640,360);
    }else await page.getByRole('button',{name:'渡口 · 东码头'}).click();
    await page.getByText('东码头 · EAST DOCK',{exact:true}).waitFor({timeout:12000});
  }
  assert.deepEqual(issues,[]);
  console.log('Engine SDK: 2 spawn anchors, refresh, Godot gate and return controls OK');
}catch(e){await page?.screenshot({path:out+'/failure.png'}).catch(()=>{});throw e;}
finally{await browser?.close();await game?.close();await peer?.close();rmSync(dir,{recursive:true,force:true});}
