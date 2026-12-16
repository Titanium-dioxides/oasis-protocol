import {writeFileSync,mkdtempSync,copyFileSync,existsSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';

const {values:v}=parseArgs({options:Object.fromEntries(['sdk','unity','unreal','report','backend','worlds'].map(k=>[k,{type:'string'}]))});
assert.ok(v.sdk&&v.unity&&v.unreal,'Supply --sdk ROOT --unity STAGED_UNITY --unreal STAGED_UE [--backend js|rust] [--report FILE]');
const sdk=resolve(v.sdk),unity=resolve(v.unity),ue=resolve(v.unreal);
const scratch=mkdtempSync(join(tmpdir(),'oasis-fps-'));
const run=(file,args=[])=>execFileSync(file,args,{cwd:scratch,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','inherit']}).trim();
const paths=['OasisProtocol.cs','OasisClient.cs','OasisWorld.cs'].map(f=>join(unity,'Packages/org.oasis.engine/Runtime',f));
paths.push(join(unity,'Assets/OasisVisit.cs'));
const controller=join(unity,'Assets/Src/PlayerController.cs');
if(existsSync(controller))paths.push(controller);
const plugin=join(ue,'Plugins/OasisEngine/Source/OasisEngine');
for(const file of ['Probe.cpp','Probe.cs','NativeVisit.cpp','NativeVisit.cs'])copyFileSync(new URL(file,import.meta.url),join(scratch,file));
for(const file of ['Public/OasisMath.h','Private/OasisVisitInput.h'])copyFileSync(join(plugin,file),join(scratch,file.split('/')[1]));
copyFileSync(paths[0],join(scratch,'OasisProtocol.cs'));
writeFileSync(join(scratch,'Check.csproj'),`<Project Sdk="Microsoft.NET.Sdk">
<PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework></PropertyGroup>
<ItemGroup>
<Reference Include="Microsoft.CodeAnalysis"><HintPath>$(MSBuildSDKsPath)/../Roslyn/bincore/Microsoft.CodeAnalysis.dll</HintPath></Reference>
<Reference Include="Microsoft.CodeAnalysis.CSharp"><HintPath>$(MSBuildSDKsPath)/../Roslyn/bincore/Microsoft.CodeAnalysis.CSharp.dll</HintPath></Reference>
</ItemGroup></Project>`);
run('dotnet',['build','Check.csproj','--nologo','-o','built']);
const cs=JSON.parse(run('dotnet',['built/Check.dll',...paths]));
if(process.platform==='win32'){
  const where=join(process.env['ProgramFiles(x86)'],'Microsoft Visual Studio/Installer/vswhere.exe');
  const vs=run(where,['-latest','-prerelease','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'])
    ||run(where,['-all','-prerelease','-products','*','-property','installationPath']).split(/\r?\n/).find(path=>existsSync(join(path,'VC/Tools/MSVC')));
  assert.ok(vs,'MSVC x64 tools required');
  const tools=join(vs,'VC/Tools/MSVC');
  const kit=join(process.env['ProgramFiles(x86)'],'Windows Kits/10');
  const vc=readdirSync(tools).sort().reverse().map(n=>join(tools,n)).find(p=>existsSync(join(p,'bin/Hostx64/x64/cl.exe'))&&existsSync(join(p,'include/cmath')));
  const version=readdirSync(join(kit,'Lib')).sort().reverse().find(n=>existsSync(join(kit,'Lib',n,'um/x64/kernel32.lib')));
  assert.ok(vc&&version,'MSVC or Windows SDK missing');
  const bin=join(vc,'bin/Hostx64/x64');
  process.env.INCLUDE=[join(vc,'include'),...['ucrt','shared','um','winrt','cppwinrt'].map(k=>join(kit,'Include',version,k))].join(';');
  process.env.LIB=[join(vc,'lib/x64'),...['ucrt','um'].map(k=>join(kit,'Lib',version,k,'x64'))].join(';');
  process.env.PATH=bin+';'+process.env.PATH;
  run(join(bin,'cl.exe'),['/nologo','/std:c++17','/EHsc','Probe.cpp','/Fe:probe.exe']);
  if(v.worlds)run(join(bin,'cl.exe'),['/nologo','/std:c++17','/EHsc','/DWIN32_LEAN_AND_MEAN','NativeVisit.cpp','/Fe:visit.exe']);
}else run('c++',['-std=c++17','Probe.cpp','-o','probe']);
const cpp=JSON.parse(run(join(scratch,process.platform==='win32'?'probe.exe':'probe')));
assert.deepEqual(cpp.position,[300,200,163]);
for(const k of ['forward','right','left','stop'])for(const key of ['x','z','yaw'])
  assert.ok(Math.abs(cs[k].actions[key]-cpp[k][key])<1e-5,k+' '+key);
const load=path=>import(pathToFileURL(join(sdk,path)).href);
const {gallery}=await load('examples/unified/gallery.mjs');
const {serveUnified}=await load('sdk/unified-host.js');
let clock=0;
const series=v.worlds?(await load('examples/native-worlds/server.mjs')).load(resolve(v.worlds)):gallery;
const server=await serveUnified({series,backend:v.backend||'js',now:()=>clock});
const report={backend:server.backend,unity:'Roslyn syntax + compiled C# encoder',unreal:'compiled C++ movement and basis',transport:'Node HTTP relay',editorVerified:false,checks:[]};
const received=[];
try{
  const post=async body=>{
    const r=await fetch(server.url+'/v2/spatial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();assert.equal(r.status,200,data.error);return data;
  };
  async function actor(engine){
    const unity=engine==='unity';
    let state=await post(unity?cs.enter:{version:cs.enter.version,op:'enter',level:0});
    const session=state.session;
    if(unity)received.push({...state,session:null});
    let seq=0;
    assert.ok(session&&state.frame&&state.regions?.length===1);
    return {get state(){return state;},async send(name){
      const body=unity?structuredClone(cs[name]):{version:cs.enter.version,op:name==='use'?'use':name==='leave'?'leave':'step'};
      body.session=session;
      if(name!=='leave'){
        Object.assign(body,{seq:++seq,known:state.sceneId,frame:state.frame});
        if(!unity)body.actions={...(cpp[name]||cpp.stop),jump:name==='jump'};
        if(name==='use')body.door=state.near;
      }
      const next=await post(body);
      if(name==='leave')assert.ok(next.left);
      else{
        if(unity)received.push(next);
        assert.equal(next.seq,seq);
        if(next.frame!==state.frame)assert.ok(next.regions?.length&&next.settings);
        else assert.equal(next.regions,undefined);
      }
      state=next;return next;
    }};
  }
  const a=await actor('unity'),b=await actor('unreal');
  clock+=100;assert.equal((await a.send('stop')).peers.length,1);
  assert.equal((await b.send('stop')).peers.length,1);
  report.checks.push('mutual presence');
  for(const id of (v.worlds?['crypt','ramps']:['garden','lobby'])){
    const before=a.state.frame;
    if(v.worlds){
      const [actor,observer]=id==='crypt'?[a,b]:[b,a];
      assert.equal(actor.state.near,actor.state.native.guide.id);
      assert.equal(actor.state.native.open,false);
      await actor.send('use');
      const shared=await observer.send('stop');
      assert.equal(shared.native.revision,1);
      assert.equal(shared.native.event,id==='crypt'?'blue-light':'amber-light');
      report.checks.push('shared event '+shared.native.event);
    }
    for(let i=0;i<75&&(a.state.near!==id||b.state.near!==id);i++){
      clock+=100;
      // Spawn 2 is directly behind a plinth. Steer into the clear central aisle first.
      for(const client of [a,b])await client.send(client.state.near===id?'stop':client.state.self.x>.42?'left':'forward');
    }
    for(const client of [a,b]){
      assert.equal(client.state.near,id,JSON.stringify(client.state.self));
      assert.ok(client.state.self.z<0);
      const next=await client.send('use');
      assert.equal(next.level,['garden','crypt'].includes(id)?1:0);
      assert.equal(next.settings.capabilities.includes('action.jump'),!!v.worlds||id==='garden');
      if(v.worlds)assert.equal(next.native.id,id);
    }
    assert.notEqual(a.state.frame,before);
    report.checks.push('move and cross to '+id);
    clock+=100;
    const action=['garden','crypt'].includes(id)?'jump':'stop';
    for(const client of [a,b]){
      const updated=await client.send(action);
      assert.equal(updated.peers.length,1);
      if(action==='jump')assert.equal(updated.self.motion.air,true);
    }
    if(action==='jump')report.checks.push('jump in '+id);
  }
  await b.send('leave');clock+=100;
  assert.equal((await a.send('stop')).peers.length,0);
  await a.send('leave');
  assert.equal((await (await fetch(server.url+'/stats')).json()).active,0);
  const checked=execFileSync('dotnet',['built/Check.dll','--replies'],{cwd:scratch,input:JSON.stringify(received),encoding:'utf8',windowsHide:true});
  assert.equal(Number(checked),received.length);
  report.csharpDecoded=received.length;
  report.checks.push('peer removal','zero active sessions');
  if(v.worlds&&process.platform==='win32'){
    const direct=await serveUnified({series,backend:v.backend||'js'});
    try{
      const runAsync=promisify(execFile);
      const options={cwd:scratch,timeout:30000,windowsHide:true};
      const [csRun,cppRun]=await Promise.all([
        runAsync('dotnet',['built/Check.dll','--direct',direct.url],options),
        runAsync(join(scratch,'visit.exe'),[new URL(direct.url).port],options)
      ]);
      assert.ok(csRun.stdout.includes('CS_DIRECT_OK')&&cppRun.stdout.includes('CPP_DIRECT_OK'));
      assert.equal((await (await fetch(direct.url+'/stats')).json()).active,0);
      report.direct={csharp:csRun.stdout.trim(),cpp:cppRun.stdout.trim(),transport:'independent HttpClient and WinHTTP, real time',remaining:0};
    }finally{await direct.close();}
  }
  if(v.report)writeFileSync(v.report,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{await server.close();}
