import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4173').origin;
const run = randomBytes(16).toString('hex');
const get = async (path, init) => {
  const response = await fetch(origin + path, {
    redirect: 'error', signal: AbortSignal.timeout(5000), ...init
  });
  assert.equal(response.status, 200, path);
  return response;
};
const api = async (op, text) => (await get('/api', {
  method: 'POST', headers: { origin, 'content-type': 'application/json' },
  body: JSON.stringify({ run, op, text })
})).json();
assert.match(await (await get('/')).text(), /<canvas id="space"/);
for (const file of ['journey','genesis.js','architecture.js','spatial.js','genesis.css','scene.js', 'app.js', 'movement.js', 'style.css', 'three.module.min.js', 'three.core.min.js']) {
  assert.ok((await (await get('/' + file)).arrayBuffer()).byteLength);
}
const spatial=async input=>(await get('/spatial',{
  method:'POST',headers:{origin,'content-type':'application/json'},
  body:JSON.stringify({version:'oasis-spatial/1.6.0',...input})
})).json();
const spawn=await spatial({op:'enter',level:0});
assert.equal(spawn.level,0);
assert.deepEqual(spawn.peers,[]);
assert.equal((await spatial({op:'leave',session:spawn.session})).left,true);
const peers = await api('discover');
for(const id of ['echowell','skypier','voice',...process.argv.slice(3)]) assert.ok(peers.some(p=>p.node===id&&!p.offline),id);
assert.equal((await api('view')).world, 'fogharbor');
assert.equal((await api('talk', '列车几点到')).model, 'voice');
console.log('OK: 3D assets, fogharbor, skypier, echowell, voice, dialogue');
