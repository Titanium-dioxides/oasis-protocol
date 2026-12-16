// SPDX-License-Identifier: MIT
// Compile against the actual 2022.3 Editor and Mono player APIs without loading a scene.
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

const [project,editor=process.env.UNITY_EDITOR]=process.argv.slice(2);
if(!project||!editor)throw Error('Use unity:compile -- <unity:stage copy> <Unity.exe>');
const data=join(dirname(resolve(editor)),'Data');
const dotnet=join(data,'NetCoreRuntime/dotnet.exe');
const compiler=join(data,'DotNetSdkRoslyn/csc.dll');
const files=(dir,pattern)=>readdirSync(dir).filter(f=>pattern.test(f)).map(f=>join(dir,f));
const scripts=dir=>files(resolve(project,dir),/\.cs$/);
const sdk=scripts('Packages/org.oasis.engine/Runtime');
const game=[...scripts('Assets'),...scripts('Assets/Src')];
const tools=[...scripts('Assets/Editor'),...scripts('Assets/Src/Editor')];
const runtime=[join(data,'NetStandard/ref/2.1.0/netstandard.dll'),
  ...files(join(data,'NetStandard/compat/2.1.0/shims/netfx'),/\.dll$/)];
mkdirSync('target',{recursive:true});
const out=mkdtempSync(resolve('target/unity-compile-'));
const checks=[];
for(const mode of ['Editor','Player']){
  const managed=mode==='Editor'?'Managed/UnityEngine':
    'PlaybackEngines/windowsstandalonesupport/Variations/win64_player_nondevelopment_mono/Data/Managed';
  const refs=[...runtime,...files(join(data,managed),/^Unity(Engine|Editor).*\.dll$/)];
  const common=['UNITY_STANDALONE_WIN','UNITY_2022_3_OR_NEWER',mode==='Editor'?'UNITY_EDITOR':'OASIS_RAMPS_TEST'];
  function compile(name,sources,deps=[],input='ENABLE_LEGACY_INPUT_MANAGER'){
    const label=mode+'.'+name;
    const output=join(out,label+'.dll'),rsp=join(out,label+'.rsp');
    const args=['/nologo','/target:library','/nostdlib+','/langversion:9','/warnaserror+',
      '/define:'+[...common,input].join(','),'/out:'+output,
      ...[...refs,...deps].map(f=>'/reference:'+f),...sources];
    writeFileSync(rsp,args.map(a=>'"'+a+'"').join('\n'));
    execFileSync(dotnet,[compiler,'/noconfig','@'+rsp],{stdio:'inherit',windowsHide:true});
    checks.push(label);
    console.log('PASS',label);
    return output;
  }
  compile('InputSystem',sdk,[],'ENABLE_INPUT_SYSTEM');
  const engine=compile('Oasis.Engine',sdk);
  const sample=compile('Game',game,[engine]);
  if(mode==='Editor')compile('Tools',tools,[engine,sample]);
}
writeFileSync(join(out,'compile.json'),JSON.stringify({checks,editor:resolve(editor),
  project:resolve(project),editorBuild:false,playerRun:false},null,2)+'\n');
console.log('Compile only:',out);
