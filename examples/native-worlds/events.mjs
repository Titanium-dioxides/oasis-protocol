// SPDX-License-Identifier: MIT
import {pathToFileURL} from 'node:url';
import {listenRuntime} from '../../src/runtime-http.js';
import {createEvents,VERSION} from '../../sdk/events.js';
import {validate} from '../../sdk/execution.js';
import description from './ramps.execution.json' with {type:'json'};

export async function eventHost({port=0,onRequest}={}){
  const {world}=validate(description);
  const room=createEvents({world,signals:{light:'beacon-lit'},
    portals:{pass:{requires:'beacon-lit',target:'gallery'}}});
  return listenRuntime(async(req,res,json,input)=>{
    if(req.url!=='/events')throw Error('ENDPOINT');
    if(req.method==='GET')return json({version:VERSION,world,profile:'beacon'});
    if(req.method!=='POST')throw Error('ENDPOINT');
    const reply=room.handle(input);
    if(onRequest)await onRequest(input);
    return json(reply);
  },port);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=await eventHost({port:Number(process.env.PORT||4337)});
  console.log('OASIS native events',server.url);
  process.once('SIGINT',server.close);
}
