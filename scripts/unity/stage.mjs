// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import {constants,copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../../',import.meta.url));
const [source,destination]=process.argv.slice(2);
if(!source||!destination)throw Error('Use unity:stage -- <ramps-source> <new-copy>');
const out=resolve(destination);
const scene=readFileSync(join(source,'Assets/Scenes/SampleScene.unity'));
if(createHash('sha256').update(scene).digest('hex')!=='685a70ef77cba5b8b962b7c1b5ee9e050b2cb51853bc2d4347a1ca5e75338f32')
  throw Error('Expected the pinned Ramps SampleScene. Use fps:prepare for another scene.');
execFileSync(process.execPath,[join(root,'skills/oasis-fps-adapter/scripts/prepare.mjs'),
  '--sdk',root,'--project',source,'--out',out,'--sample','ramps'],{stdio:'inherit'});
// This specific scene only needs built-in modules and the HUD's bundled uGUI.
const manifest=join(out,'Packages/manifest.json');
const {dependencies}=JSON.parse(readFileSync(manifest,'utf8'));
const bundled=Object.fromEntries(Object.entries(dependencies).filter(([key])=>
  key.startsWith('com.unity.modules.')||key==='com.unity.ugui'));
writeFileSync(manifest,JSON.stringify({dependencies:bundled},null,2)+'\n');
mkdirSync(join(out,'Assets/Editor'),{recursive:true});
for(const file of ['Editor/OasisBuild.cs','OasisSmoke.cs','RampsEvents.cs','EventSmoke.cs','HybridSmoke.cs']){
  copyFileSync(new URL(file,import.meta.url),join(out,'Assets',file),constants.COPYFILE_EXCL);
}
const controller=join(out,'Assets/Src/PlayerController.cs');
const text=readFileSync(controller,'utf8');
const hook='visit.nativeWorld = "ramps";',axis='Input.GetAxisRaw("Vertical")';
if(text.split(hook).length!==2||text.split(axis).length!==2)throw Error('Unexpected Ramps driver');
writeFileSync(controller,text.replace(hook,hook+'\n      visit.allowHybrid = true;\n      new GameObject("OASIS events").AddComponent<RampsEvents>().visit = visit;')
  .replace(axis,'\n#if OASIS_RAMPS_TEST\n      EventSmoke.Vertical('+axis+')\n#else\n      '+axis+'\n#endif\n    '));
