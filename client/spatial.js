// Spatial Genesis 1.6. Local metres, Y up. No global transform for level zero.
export const protocol='oasis-spatial/1.6.0';
export const levels=[
  {id:'empty',model:'probabilistic',frame:'local',history:1,trace:'none',capacity:2},
  {id:'concourse',model:'finite',frame:'global',history:0,trace:'live',capacity:32},
  {id:'baths',model:'finite',frame:'global',history:0,trace:'live',capacity:32}
];
export const travelSpeed=4.2;
export function layout(level,seed=0,previous=false){
  const hall=level!==0;
  let n=seed;
  const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  const width=hall?13:10,depth=hall?13:10,height=hall?9:3.23+rand()*.73;
  const blocks=[];
  const add=(x,z,w,d,type='column')=>blocks.push({x,z,w,d,type});
  if(hall){
    for(const x of [-9,9])for(const z of [-8,0,8])add(x,z,1.55,1.55);
    if(level===1)for(const x of [-3,3])add(x,3,1.1,3,'bench');
    else for(const x of [-5,5])for(const z of [-5,4])add(x,z,1.5,1.5);
  }else{
    for(const sign of [-1,1]){
      const style=Math.floor(rand()*4);
      for(const z of [-5,0,5]){
        const x=sign*(2.45+rand()*1.36);
        if(style===1&&z===0)continue;
        if(style===2&&z===0)add(x,0,.42,5.7,'wing');
        else if(style===3&&z===-5)add(sign*3.35,z,3.5,.5,'wing');
        else add(x,z+rand()-.5,1.04,1.04);
      }
      for(const z of [-2,4]){
        const length=2.4+rand()*3.4;
        add(sign*(width-length/2),z+rand()*2,length,.34,'wing');
      }
    }
    // Blind vestibules for arrivals on opposite sides of the room.
    for(const x of [-6,6])add(x,6.8,4,.32,'wing');
  }
  const doors=level===2?[['concourse','交汇层','LEVEL 01',0]]:hall?
    [['empty','初始空间','LEVEL 00',-6],['baths','静水浴场','LEVEL 02',0],['studio','创作者中心','CREATOR HUB',6]]:
    [['concourse','交汇层','LEVEL 01',-5.8],['next','继续探索','CONTINUE',0],
      ...(previous?[['back','原路返回','RETURN',5.8]]:[])];
  return {level,width,depth,height,blocks,doors:doors.map(([id,title,label,x])=>({id,title,label,x,z:-depth}))};
}
export function doorway(map,p){
  return map.doors.find(d=>Math.abs(d.x-p.x)<1.55&&Math.abs(d.z-p.z)<2.4);
}
export function walk(map,p,x,z,dt){
  const distance=travelSpeed*Math.min(.35,Math.max(0,dt))/Math.max(1,Math.hypot(x,z));
  const r=.32;
  const open=(a,b)=>Math.abs(a)<=map.width-r&&Math.abs(b)<=map.depth-r&&
    !map.blocks.some(o=>Math.abs(a-o.x)<o.w/2+r&&Math.abs(b-o.z)<o.d/2+r);
  const steps=Math.ceil(distance/.15);
  for(let i=0;i<steps;i++){
    const a=p.x+x*distance/steps,b=p.z+z*distance/steps;
    if(open(a,p.z))p.x=a;
    if(open(p.x,b))p.z=b;
  }
  return p;
}
