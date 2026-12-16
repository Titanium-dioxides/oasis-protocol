import {cpSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,relative,resolve,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const {values}=parseArgs({options:Object.fromEntries(['project','sdk','out','sample'].map(k=>[k,{type:'string'}]))});
const check=(value,code)=>{if(!value)throw Error(code);};
check(values.project&&values.sdk&&values.out,'Supply --project DIR --sdk OASIS_ROOT --out NEW_DIR [--sample ramps|crypt]');
const input=realpathSync(values.project),sdk=realpathSync(values.sdk);
const assets=fileURLToPath(new URL('../assets/',import.meta.url));
const read=p=>readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p));
const out=resolve(values.out);
const from=p=>join(input,p),to=p=>join(out,p);
const uprojects=readdirSync(input).filter(n=>n.endsWith('.uproject'));
const unity=existsSync(from('ProjectSettings/ProjectVersion.txt'))&&existsSync(from('Assets'));
check(unity?uprojects.length===0:uprojects.length===1,'EXPECTED_ONE_ENGINE_PROJECT');
check(!values.sample||values.sample===(unity?'ramps':'crypt'),'SAMPLE_ENGINE_MISMATCH');
const sample=values.sample;
const sdkPath=join(sdk,unity?'engine/unity':'engine/unreal/OasisEngine');
const destination=unity?'Packages/org.oasis.engine':'Plugins/OasisEngine';
check(!existsSync(from(destination))&&!existsSync(from('Assets/OasisVisit.cs')),'ADAPTER_ALREADY_PRESENT');
check(!existsSync(out),'OUTPUT_EXISTS');
const overrides=new Map();
function patch(file,match,replacement,root=input,prefix=''){
  const path=join(prefix,file),src=overrides.get(path)??read(join(root,file));
  check(src.split(match).length===2,'UNEXPECTED_SOURCE '+path+' '+match);
  overrides.set(path,src.replace(match,()=>replacement));
}
let editor,entry,hook;
if(unity){
  editor=read(from('ProjectSettings/ProjectVersion.txt')).match(/m_EditorVersion:\s*([^\s]+)/)?.[1];
  check(editor&&json(join(sdkPath,'package.json')).name==='org.oasis.engine','UNITY_PACKAGE');
  check(read(join(sdkPath,'Runtime/OasisWorld.cs')).includes('public string nativeWorld;'),'SDK_NEEDS_NATIVE_WORLD');
  check(!json(from('Packages/manifest.json')).dependencies?.['org.oasis.engine'],'EXISTING_UNITY_SDK');
  hook='Assign OasisVisit.driver and nativeView, call Toggle() or use legacy F7';
  if(sample){
    const file='Assets/Src/PlayerController.cs';
    entry='Assets/Scenes/SampleScene.unity';
    const scene=read(from(entry)),guid=read(from(file+'.meta')).match(/guid: (\w+)/)?.[1];
    check(guid&&scene.includes('guid: '+guid)&&scene.includes('m_TagString: MainCamera')&&read(from(file)).includes('public Transform head;'),'RAMPS_SCENE_MISMATCH');
    patch(file,'void Start () {',`void Start () {
    // SplitRamp clones the entire pawn, including the existing visit component.
    if (TryGetComponent<OasisVisit>(out var copy)) {
      copy.enabled = false;
    } else {
      var visit = gameObject.AddComponent<OasisVisit>();
      visit.driver = this;
      visit.nativeWorld = "ramps";
      visit.visitFov = 82;
      visit.fillIntensity = .42f;
      visit.nativeView = head.GetComponentInChildren<Camera>();
      var traversal = GetComponent<RampTraverser>();
      visit.secondaryDriver = traversal;
      visit.CanVisit = () => !traversal || traversal.counterparts.Count == 0;
    }`);
    patch('Assets/Src/Ramp.cs','using UnityEditor;', '#if UNITY_EDITOR\nusing UnityEditor;\n#endif');
    hook='PlayerController.Start';
  }
}else{
  const file=uprojects[0],project=json(from(file));
  check(read(join(sdkPath,'Source/OasisEngine/Public/OasisSpatialComponent.h')).includes('NativeWorldId'),'SDK_NEEDS_NATIVE_WORLD');
  editor=project.EngineAssociation;
  project.Plugins??=[];
  check(project.Modules?.length&&!project.Plugins.some(p=>p.Name==='OasisEngine'),'NEEDS_CPP_PROJECT_WITHOUT_OASIS');
  project.Plugins.push({Name:'OasisEngine',Enabled:true});
  overrides.set(file,JSON.stringify(project,null,2)+'\n');
  const build='Source/OasisEngine/OasisEngine.Build.cs';
  patch(build,'"HTTP", "Json"','"HTTP", "Json", "InputCore"',sdkPath,destination);
  hook='Add OasisVisitComponent to locally controlled Pawn once';
  if(sample){
    check(file==='CryptRaider.uproject'&&existsSync(from('Content/FirstPerson/Maps/FirstPersonMap.umap')),'CRYPT_MAP_MISSING');
    const module='Source/CryptRaider/',cpp=module+'CryptRaiderCharacter.cpp';
    patch(module+'CryptRaider.Build.cs','"HeadMountedDisplay"','"HeadMountedDisplay", "OasisEngine"');
    patch(cpp,'#include "CryptRaiderCharacter.h"','#include "CryptRaiderCharacter.h"\n#include "OasisVisitComponent.h"');
    patch(cpp,'Super::BeginPlay();','Super::BeginPlay();\n\tif (!FindComponentByClass<UOasisVisitComponent>())\n\t{\n\t\tauto* Visit = NewObject<UOasisVisitComponent>(this);\n\t\tVisit->NativeWorld = TEXT("crypt");\n\t\tVisit->RegisterComponent();\n\t}');
    entry='/Game/FirstPerson/Maps/FirstPersonMap';
    if(!existsSync(from('Content/MedievalDungeon'))){
      for(const key of ['EditorStartupMap','GameDefaultMap'])
        patch('Config/DefaultEngine.ini',key+'=/Game/Maps/Dungeon.Dungeon',key+'='+entry+'.FirstPersonMap');
      patch('Config/DefaultEngine.ini','GlobalDefaultGameMode=/Game/Blueprints/GameModes/BP_CryptRaiderGameMode.BP_CryptRaiderGameMode_C',
        'GlobalDefaultGameMode=/Script/CryptRaider.CryptRaiderGameMode');
    }else entry='/Game/Maps/Dungeon';
    hook='ACryptRaiderCharacter::BeginPlay';
  }
}
// Only copy project data. Reject nested links rather than dereferencing external trees.
const skip=new Set(['.git','.vs','Library','Logs','obj','Temp','UserSettings','Intermediate','DerivedDataCache','Saved']);
function filter(p){
  if(skip.has(basename(p))&&dirname(p)===input)return false;
  check(!lstatSync(p).isSymbolicLink(),'LINK_IN_SOURCE '+p);
  return true;
}
const outside=(parent,child)=>{const r=relative(parent,child);return r==='..'||r.startsWith('..'+sep)||isAbsolute(r);};
let ancestor=dirname(out);
while(!existsSync(ancestor))ancestor=dirname(ancestor);
for(const dir of [input,sdkPath,assets])check(outside(realpathSync(dir),realpathSync(ancestor)),'NESTED_OUTPUT');
mkdirSync(dirname(out),{recursive:true});
const actual=join(realpathSync(dirname(out)),basename(out));
for(const dir of [input,sdkPath,assets])check(outside(realpathSync(dir),actual),'NESTED_OUTPUT');
mkdirSync(out);
for(const name of readdirSync(input)){
  if(skip.has(name))continue;
  cpSync(from(name),to(name),{recursive:true,filter,errorOnExist:true,force:false});
}
cpSync(sdkPath,to(destination),{recursive:true,filter,errorOnExist:true,force:false});
function install(file,dest){cpSync(join(assets,file),to(dest),{force:false,errorOnExist:true});}
if(unity)install('OasisVisit.cs','Assets/OasisVisit.cs');
else for(const f of ['OasisVisitComponent.cpp','OasisVisitComponent.h','OasisVisitInput.h']){
  const dir=f==='OasisVisitComponent.h'?'Public':'Private';
  install(f,join(destination,'Source/OasisEngine',dir,f));
}
for(const [file,text] of overrides)writeFileSync(to(file),text);
console.log(JSON.stringify({engine:unity?'unity':'unreal',editor,entry,hook,out,changed:[...overrides.keys()],editorVerified:false},null,2));
