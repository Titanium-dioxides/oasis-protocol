import {startNode} from '../src/node.js';
import {requireThat as check} from '../src/federation.js';
import {bundle,json} from './package.js';
import {layerConfig,address,checkKey} from './registry.js';

// A creator needs only the upstream station's pinned public identity.
export async function serve(source,{dir,host,port=0,url,adapter}){
  const pkg=bundle(source),node=pkg.data.manifest.id;
  const parent=json(host);
  check(parent.node==='skypier' && node!=='echowell','Expected the skypier host identity and a custom world');
  checkKey(parent.publicKey);
  if(url)address(url);
  const voice=pkg.data.experience.dialogue?await startNode({node:'voice',dir,adapter,performances:{[node]:pkg.data.experience}}):null;
  let layer;
  try{
    layer=await startNode({node,dir,port,advertise:url,...layerConfig(pkg)});
    voice?.configure([{...layer.descriptor,allow:['character.dialogue/1']}]);
    layer.configure([{node:parent.node,publicKey:parent.publicKey,allow:['arrive','journey']},
      ...(voice?[{...voice.descriptor,allow:[]}]:[])]);
    return {descriptor:layer.descriptor,close:async()=>Promise.all([layer.close(),voice?.close()])};
  }catch(e){await voice?.close();throw e;}
}
