const params=new URLSearchParams(location.hash.slice(1));
const parentOrigin=params.get('parent')||location.origin;
const send=(type,fields={})=>parent.postMessage({type,...fields},parentOrigin);
window.oasisSpawn=()=>params.get('entry')||(location.hash==='#gallery'?'gallery':'deck');
window.oasisFailed=()=>send('oasis.failed');
window.oasisReady=(entry,x,z)=>{
  document.body.dataset.spawn=[entry,x,z].join('/');
  window.oasisPosition(x,z);
  send('oasis.ready',{entry});
};
window.oasisExit=exit=>send('oasis.exit',{exit});
window.oasisX=window.oasisZ=0;
window.oasisPosition=(x,z)=>{canvas.dataset.position=x.toFixed(3)+','+z.toFixed(3);};
window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==parentOrigin)return;
  if(e.data?.type==='oasis.focus'){canvas.focus({preventScroll:true});return;}
  if(e.data?.type!=='oasis.move')return;
  const {x,z}=e.data;
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>1||Math.abs(z)>1)return;
  window.oasisX=x;window.oasisZ=z;
});
window.addEventListener('pagehide',()=>{window.oasisX=window.oasisZ=0;});
const canvas=document.querySelector('canvas');
const engine=new Engine({canvas,focusCanvas:parentOrigin===location.origin,executable:'godot',mainPack:params.has('project')?'project.pck':'godot.pck',canvasResizePolicy:2,
  args:window.isSecureContext?[]:['--audio-driver','Dummy'],
  ensureCrossOriginIsolationHeaders:false,onExit:()=>send('oasis.failed')});
engine.startGame({onProgress:(loaded,total)=>send('oasis.progress',{loaded,total})})
  .catch(error=>{console.error(error);send('oasis.failed');});
