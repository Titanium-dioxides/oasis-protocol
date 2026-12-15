import * as T from './three.module.min.js';

// Feet are rooted in the ground plane. Joints use metres and swing in local space.
function traveler(){
 const root=new T.Group(),hips=new T.Group(),spine=new T.Group(),head=new T.Group();
 root.add(hips);hips.add(spine);spine.add(head);head.position.y=.58;
 const fabric=new T.MeshStandardMaterial({color:0xb59552,roughness:.94});
 const gear=new T.MeshStandardMaterial({color:0x363630,roughness:.85});
 const glass=new T.MeshStandardMaterial({color:0x1a2a2c,roughness:.32});
 const trim=new T.MeshBasicMaterial({color:0xe7cb82});
 function part(parent,material,x,y,z,w,h,d){
   const shape=new T.Mesh(new T.SphereGeometry(1,12,9),material);
   shape.scale.set(w/2,h/2,d/2);shape.position.set(x,y,z);parent.add(shape);return shape;
 }
 part(spine,fabric,0,.255,0,.49,.68,.32);
 part(spine,gear,0,.31,.15,.37,.57,.22);
 part(spine,trim,0,.36,.255,.22,.04,.015);
 part(hips,gear,0,.02,0,.42,.24,.32);
 part(head,fabric,0,.11,0,.33,.38,.34);
 part(head,glass,0,.13,-.12,.29,.18,.16);
 const limbs=[-1,1].map(s=>{
   const leg=new T.Group(),calf=new T.Group(),arm=new T.Group(),fore=new T.Group();
   leg.position.x=s*.115;arm.position.set(s*.25,.47,0);calf.position.y=-.42;fore.position.y=-.305;
   hips.add(leg);leg.add(calf);spine.add(arm);arm.add(fore);
   part(leg,fabric,0,-.205,0,.214,.51,.225);part(calf,gear,0,-.193,0,.163,.48,.174);
   const ankle=new T.Group();
   ankle.position.y=-.39;calf.add(ankle);
   part(ankle,gear,0,0,-.05,.176,.155,.295);
   part(arm,fabric,0,-.13,0,.178,.417,.194);
   part(arm,trim,0,-.164,0,.177,.049,.197);
   part(fore,fabric,0,-.12,0,.144,.333,.141);part(fore,gear,0,-.313,-.012,.126,.182,.14);
   return {s,leg,calf,ankle,arm,fore};
 });
 let phase=0,low=0,amount=0,run=0,forward=1,side=0;
 return {root,update(dt,row,swim){
   const m=row.motion??{},ease=1-Math.exp(-dt*15);
   const speed=m.speed??0,air=m.air??((m.y??0)>.004),tuck=air?T.MathUtils.clamp(.72+(m.vy??0)*.12,.2,1):0;
   low+=((m.low??0)-low)*ease;run+=((m.run??0)-run)*ease;
   amount+=(Math.min(1,speed/3)-amount)*ease;
   phase+=dt*(swim?2+speed:Math.PI*speed/(1.6+.35*run-.59*low));
   const sway=Math.sin(phase)*amount;
   forward+=((m.forward??1)-forward)*ease;
   side+=((m.side??0)-side)*ease;
   hips.position.y=swim?.21:.884-.37*low-(.068+.05*run)*amount+.021*amount*Math.cos(phase*2);
   hips.position.z=low*.17;
   hips.rotation.x=swim?-1.24:0;
   spine.rotation.set(-.07-.39*low-.2*run,-.1*sway,.025*sway);
   head.rotation.x=.09+.25*low+(m.pitch??0)*.68;
   for(const {s,leg,calf,ankle,arm,fore} of limbs){
     const swing=s*sway;
     if(air||swim){
       leg.rotation.set(swim?s*.22*Math.cos(phase*2):(.67+s*.35)*tuck,0,s*.04);
       calf.rotation.x=swim?-.19:-.93*tuck;
       ankle.rotation.x=swim?.48:.21*tuck;
     }else{
       // Solve the thigh and shin from a planted foot or its swing arc.
       const lift=Math.max(0,s*Math.cos(phase))*amount*(.13+.12*run);
       const drop=hips.position.y-.078-lift;
       const reach=swing*(.26+.085*run-.1*low);
       const lateral=side*reach*.7+s*.055*low;
       const ahead=forward*reach+hips.position.z;
       const vertical=Math.hypot(drop,lateral);
       const d=T.MathUtils.clamp(Math.hypot(vertical,ahead),.04,.81);
       const bend=Math.acos(T.MathUtils.clamp((d*d-.42**2-.39**2)/(2*.42*.39),-1,1));
       const thigh=Math.atan2(ahead,vertical)+Math.atan2(.39*Math.sin(bend),.42+.39*Math.cos(bend));
       leg.rotation.set(thigh,0,Math.atan2(lateral,drop),'ZXY');
       calf.rotation.x=-bend;
       ankle.quaternion.copy(leg.quaternion).multiply(calf.quaternion).invert();
     }
     arm.rotation.x=swim?1.2+Math.cos(phase)*s:-(.46+.26*run)*swing-.12+(.28-s*.48)*tuck;
     fore.rotation.x=.19+.72*run+.25*amount+.43*low+.49*tuck;
   }
 },dispose(){
   root.removeFromParent();root.traverse(o=>o.geometry?.dispose());
   for(const m of [fabric,gear,glass,trim])m.dispose();
 }};
}

export function travelers(scene){
 const group=new Map();
 scene.add(new T.HemisphereLight(0xffefd2,0x696053,1.35));
 const side=new T.DirectionalLight(0xffe3ab,1.7);side.position.set(4,8,-5);scene.add(side);
 return {update(dt,rows,pos,level,aid){
   for(const [id,item] of group)if(!rows.some(row=>row.id===id)){item.dispose();group.delete(id);}
   for(const row of rows){
     let item=group.get(row.id);
     const fresh=!item;
     if(fresh){item=traveler();scene.add(item.root);group.set(row.id,item);}
     const {root}=item;
     const f=fresh||Math.hypot(row.x-root.position.x,row.z-root.position.z)>6?1:1-Math.exp(-dt*18);
     root.position.x+=(row.x-root.position.x)*f;
     root.position.z+=(row.z-root.position.z)*f;
     root.position.y+=((level===11?-.32-(row.depth??0):row.motion?.y??0)-root.position.y)*f;
     const diff=row.yaw-root.rotation.y;
     root.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*f;
     const distance=Math.hypot(pos.x-row.x,pos.z-row.z);
     root.visible=(level!==6||aid)&&distance<21&&distance>.42;
     if(root.visible)item.update(dt,row,level===11);
   }
 },dispose(){for(const item of group.values())item.dispose();group.clear();}};
}
