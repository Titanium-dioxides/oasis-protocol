// SPDX-License-Identifier: MIT
import {createServer} from 'node:http';

function check(ok,message){
  if(!ok)throw new Error(message);
}

export async function listenRuntime(handler,port){
  const server=createServer({requestTimeout:8000,headersTimeout:5000},async(req,res)=>{
    const json=(value,status=200)=>{
      res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify(value));
    };
    try{
      const origin='http://127.0.0.1:'+server.address().port;
      check(req.headers.host===new URL(origin).host&&(!req.headers.origin||req.headers.origin===origin),'ORIGIN');
      let input;
      if(req.method==='POST'){
        check(req.headers['content-type']==='application/json'&&Number(req.headers['content-length'])<=65536,'BODY');
        const parts=[];for await(const part of req)parts.push(part);
        input=JSON.parse(Buffer.concat(parts).toString());
      }
      await handler(req,res,json,input,origin);
    }catch(e){
      if(!res.headersSent)json({error:/^[A-Z_]{2,40}$/.test(e.message)?e.message:'INVALID_REQUEST'},409);
      else res.end();
    }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(resolve=>server.close(resolve))};
}
