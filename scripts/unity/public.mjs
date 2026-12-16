// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

if(!process.argv[2]||!process.argv[3])throw Error('Use unity:public -- <built project> <gateway origin>');
const dir=resolve(process.argv[2]),url=new URL(process.argv[3]).origin+'/hybrid/';
const logs=mkdtempSync(join(dir,'OasisPublic-')),file=join(logs,'unity.log');
console.log('Unity and browser logs:',logs);
const browser=await chromium.launch({channel:'msedge',args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
try{
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  page.setDefaultTimeout(20000);
  await page.goto(url);
  await page.waitForSelector('body[data-world="ramps"]');
  await page.screenshot({path:join(logs,'browser.png')});
  await page.click('#play');
  const unity=promisify(execFile)(join(dir,'Build/OasisRamps.exe'),['-batchmode','-force-d3d11',
    '-logFile',file,'-oasisSmoke','4336','-oasisHybrid','-oasisHybridServer',url],
    {cwd:dir,windowsHide:true,timeout:45000});
  const motion=(async()=>{
    await page.waitForSelector('body[data-peer-moved="true"]');
    await page.keyboard.down('w');
    await page.waitForTimeout(900);
    await page.keyboard.up('w');
  })();
  const results=await Promise.allSettled([unity,motion]);
  for(const result of results)if(result.status==='rejected')throw result.reason;
  const log=readFileSync(file,'utf8');
  assert.match(log,/OASIS_HYBRID_BROWSER_OK/);
  assert.doesNotMatch(log,/OASIS_FAIL|\w+Exception:/);
  assert.deepEqual(errors,[]);
  await page.goto('about:blank');
  console.log('PASS Unity and browser saw each other move, native controller restored');
}finally{await browser.close();}
