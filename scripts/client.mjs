import { chromium } from 'playwright';
import { launch } from '../src/launch.js';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const temp=mkdtempSync(join(tmpdir(),'oasis-ui-'));
mkdirSync('target/screens',{recursive:true});
let browser,cluster;
try {
  cluster=await launch(temp);
  browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const page=await browser.newPage({viewport:{width:1360,height:800}});
  const issues=[];
  page.on('pageerror',e=>issues.push(String(e)));
  page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('Error:'))issues.push(m.text());});
  page.setDefaultTimeout(14000);
  await page.goto(new URL('/journey',cluster.url).href);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.waitForSelector('#choices .primary');
  assert(await page.locator('#reset').isVisible(),issues.join(' | '));
  const shot=async name=>{
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    await page.screenshot({path:'target/screens/'+name+'.png'});
  };
  await shot('harbor');
  await click('询问阿澄');
  await page.fill('#question','你是谁？');
  await click('发送');
  await page.getByText(/我叫阿澄/).waitFor();
  await click('交还铜钥匙');
  await page.getByText(/登车去云汀站/).waitFor();
  await shot('train');
  await click('登车去云汀站  →');
  await page.getByText('灯塔已点亮').waitFor();
  await shot('sky');
  await page.reload();
  await page.getByText('灯塔已点亮').waitFor();
  await click('查看旅程');
  await page.getByText('下载世界包').nth(1).waitFor();
  assert.equal(await page.getByText('下载世界包').count(),2);
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByText('下载世界包').last().click()]);
  assert.match(file.suggestedFilename(),/skypier/);
  await click('关闭');
  await click('＋ 新旅程');
  await page.getByText('交还铜钥匙').waitFor();
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  await click('留下钥匙');
  await page.getByText('支线 · 潮声').waitFor();
  assert.deepEqual(issues,[]);
  console.log('Desktop + mobile, model, travel, persistence, export and alternate ending passed.');
}finally{
  await browser?.close();
  await cluster?.close();
  rmSync(temp,{recursive:true,force:true});
}
