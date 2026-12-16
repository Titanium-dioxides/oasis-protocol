import {motor} from './motion.js';
import {listenRuntime} from '../src/runtime-http.js';
import {spatialRuntime} from '../src/spatial.js';
import {startMotor} from '../src/ecs-worker.js';
import {gateway,spatialCommand} from './gateway.js';
import {UNIFIED,components} from './unified.js';
import {spatialLevel} from './components.js';

// A creator supplies a trusted series (levels + layout) or their own authority.
// The HTTP and replication contracts do not depend on its engine.
export async function serveUnified({port=0,series,backend='rust',executable,authority:custom,
  fallback, ...options}={}){
  const authority=custom??await startMotor({backend,executable});
  let world,server;
  try{
    if(!series?.levels?.length||typeof series.layout!=='function')throw Error('INVALID_SERIES');
    series={...series,levels:series.levels.map(spatialLevel)};
    const v2=gateway(cmd=>world.handle(spatialCommand(cmd)));
    world=spatialRuntime({...options,authority,series:{motor,...series},onDrop:id=>v2.drop(id)});
    const worlds=series.levels.flatMap((s,level)=>s.entry?[{level,settings:s.settings,title:s.name,composition:s.composition,blueprint:s.blueprint}]:[]);
    server=await listenRuntime(async(req,res,json,input)=>{
      if(req.method==='GET'&&req.url==='/.well-known/oasis-unified.json')
        return json({version:UNIFIED,endpoint:'/v2/spatial',components,basis:'y-up-neg-z-m',worlds});
      if(req.method==='POST'&&req.url==='/v2/spatial')return json(await v2.handle(input));
      if(req.method==='POST'&&req.url==='/spatial')return json(await world.handle(input));
      if(req.method==='GET'&&req.url==='/stats')return json(world.stats());
      if(fallback)return fallback(req,res,json,input);
      throw Error('ENDPOINT');
    },port);
  }catch(error){await authority?.close?.();throw error;}
  const timer=setInterval(world.sweep,3000).unref();
  return {...server,backend:world.stats().runtime.backend,async close(){
    clearInterval(timer);await server.close();await authority?.close?.();
  }};
}
