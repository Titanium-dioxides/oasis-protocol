// A conventional world, without any ECS API calls. Run node examples/unified/gallery.mjs
import {pathToFileURL} from 'node:url';
import {serveUnified,settings} from '../../sdk/index.js';
const levels=['lobby','garden'].map((id,i)=>({
  id,name:i?'Garden':'Gallery',capacity:12,model:'finite',spawn:4,entry:i===0,
  settings:settings.profile('museum/'+id,['action.move','action.activate',...(i?['action.jump']:[])])
}));
function layout(level){
  const next=levels[1-level];
  return {level,width:9,depth:8,height:4,bounded:true,
    blocks:[{x:2,z:0,w:2,d:2,h:level ? 0.3 : 2,type:'plinth'}],
    doors:[{id:next.id,title:next.name,label:next.name,x:0,z:-7.7}]};
}
export const gallery={levels,layout};
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=await serveUnified({series:gallery,port:4322});
  console.log(server.url,server.backend);
  process.once('SIGINT',server.close);
}
