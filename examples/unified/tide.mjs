// A host extension can reuse the world clock without modifying the catalog or ECS.
import {VERSION, registry, resolve, mount} from '../../sdk/composition.js';
const definitions=registry({
  'harbor.ocean.tide':{
    scope:'world',owner:'host',label:'潮汐',
    requires:['world.clock'],fields:{period:[10,86400,60],height:[1,12,3]}
  }
});
const doc={format:VERSION,objects:[{id:'world',scope:'world',components:['harbor.ocean.tide'],
  config:{'harbor.ocean.tide':{period:120,height:4}}}]};
const factories=new Map([
  ['world.clock',()=>({seconds:0})],
  ['harbor.ocean.tide',({params},dependencies)=>{
    const clock=dependencies.get('world/world.clock');
    return {surface:()=>params.height*Math.cos(clock.seconds*2*Math.PI/params.period)};
  }]
]);
const plan=resolve(doc,{definitions,supported:factories.keys()});
const instance=await mount(plan,factories);
try{
  const clock=instance.live.get('world/world.clock');
  const tide=instance.live.get('world/harbor.ocean.tide');
  for(const t of [0,30,60,90,120]){
    clock.seconds=t;
    console.log(t+'s',tide.surface().toFixed(2)+' m');
  }
}finally{await instance.close();}
