import {chromium} from 'playwright';
import {launch} from '../src/launch.js';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=mkdtempSync(join(tmpdir(),'oasis-tide-')),live=process.argv[2];
const output='target/portals-'+(live?'live':'local');
mkdirSync(output,{recursive:true});
let group,browser,page;
try{
  if(!live)group=await launch(dir,0,undefined,'layers/starport');
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(155000);
  const issues=[];
  let engines=0;
  page.on('pageerror',e=>{console.error(e);issues.push(e.message);});
  page.on('console',m=>{
    if(m.text().startsWith('Godot Engine'))engines++;
    if(m.type()==='error'){console.error(m.text());issues.push(m.text());}
  });
  const button=name=>page.getByRole('button',{name,exact:true}).click({timeout:16000});
  const shot=name=>page.screenshot({path:output+'/'+name+'.png'});
  const spawn=async entry=>{
    await page.locator('#universe').waitFor();
    const hall=page.frameLocator('.godot');
    const value=await hall.locator('body').getAttribute('data-spawn',{timeout:5000});
    console.log('Godot spawn',value);
    assert(value.startsWith(entry+'/'));
    assert.equal(Number(value.split('/')[1]).toFixed(1),entry==='deck'?'0.0':'-4.8');
    await shot(entry);
  };
  await page.goto(new URL('/journey',live??group.url).href);
  await page.waitForSelector('#gates');
  await shot('harbor');
  await page.mouse.click(545,420);
  await page.waitForSelector('#panel[open]',{timeout:5000});
  await button('星光门 → 观星台');
  await spawn('deck');
  await page.reload();
  await spawn('deck');
  await page.mouse.click(530,367);
  await page.getByText('东码头 · EAST DOCK',{exact:true}).waitFor({timeout:10000});
  await shot('dock');
  await page.keyboard.press('e');
  await button('暗潮门 → 侧廊');
  await spawn('gallery');
  await button('月台门 · 站台');
  await page.waitForSelector('#gates',{timeout:10000});
  await button('导出');
  await page.getByText('星门记录 · 4 次穿越',{exact:true}).waitFor({timeout:10000});
  assert.equal(engines,3);
  assert.deepEqual(issues,[]);
  console.log('OK: Web -> Godot x2, refresh, both return anchors, 4 visits');
}catch(e){await page?.screenshot({path:output+'/failure.png'}).catch(()=>{});throw e;}
finally{await browser?.close();await group?.close();rmSync(dir,{recursive:true,force:true});}
