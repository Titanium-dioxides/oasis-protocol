import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';

const binary=fileURLToPath(new URL('../target/release/oasis-runtime'+(process.platform==='win32'?'.exe':''),import.meta.url));
export async function startMotor({backend='auto',executable=process.env.OASIS_RUNTIME_BIN||binary}={}){
  if(backend==='js'||(backend==='auto'&&!existsSync(executable)))return null;
  if(!['auto','rust'].includes(backend))throw Error('UNKNOWN_BACKEND');
  const child=spawn(executable,[],{stdio:['pipe','pipe','inherit'],windowsHide:true});
  const lines=createInterface({input:child.stdout});
  const pending=[],waiting=[];
  let ready=false,failed=false,scheduling=false,batches=0,commands=0,entities=0;
  const started=Promise.withResolvers(),exited=Promise.withResolvers();
  function fail(){
    if(failed)return;
    failed=true;
    const error=Error('ECS_UNAVAILABLE');
    started.reject(error);
    for(const jobs of pending)for(const job of jobs)job.reject(error);
    for(const job of waiting)job.reject(error);
    pending.length=waiting.length=0;
    child.kill();
  }
  child.once('error',fail);
  child.stdin.on('error',fail);
  child.once('close',()=>{fail();exited.resolve();});
  lines.on('line',line=>{
    if(!ready){
      if(line!=='oasis-ecs/2.0.0')return fail();
      ready=true;started.resolve();return;
    }
    try{
      const [count,results]=JSON.parse(line),jobs=pending[0];
      if(!jobs||!Array.isArray(results)||results.length!==jobs.length)return fail();
      entities=count;
      for(let i=0;i<jobs.length;i++){
        const result=results[i];
        if(!Object.hasOwn(result,'Ok'))return fail();
        jobs[i].resolve(result.Ok);
      }
      pending.shift();
    }catch{fail();}
  });
  function flush(){
    scheduling=false;
    if(failed||!waiting.length)return;
    const jobs=waiting.splice(0);
    pending.push(jobs);batches++;commands+=jobs.length;
    child.stdin.write(JSON.stringify(jobs.map(j=>j.command))+'\n');
  }
  function submit(command){
    if(failed)return Promise.reject(Error('ECS_UNAVAILABLE'));
    if(!scheduling){scheduling=true;setImmediate(flush);}
    const task=Promise.withResolvers();
    waiting.push({...task,command});
    const deadline=setTimeout(fail,4000);
    return task.promise.finally(()=>clearTimeout(deadline));
  }
  const timeout=setTimeout(fail,5000);
  try{await started.promise;}finally{clearTimeout(timeout);}
  return {
    step({frame,dt,input,map,capabilities,x,z}){
      const command={frame,dt,input};
      if(map){
        const {width,depth,height,bounded,dive=0,blocks}=map;
        command.install={x,z,capabilities,map:{width,depth,height,bounded:bounded??!!map.level,dive,blocks}};
      }
      return submit(command);
    },
    remove(frame){submit({frame,remove:true}).catch(()=>{});},
    stats:()=>({backend:'rust-bevy',healthy:!failed,entities,batches,commands}),
    async close(){flush();child.stdin.end();await exited.promise;}
  };
}
