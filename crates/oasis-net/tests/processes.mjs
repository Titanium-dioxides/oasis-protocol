// After cargo build --locked --release -p oasis-net, run with Node.js 22+.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const bin = join(root, 'target', 'release', process.platform === 'win32' ? 'oasis-net.exe' : 'oasis-net');
const dir = await mkdtemp(join(tmpdir(), 'oasis-room-'));
const cert = join(dir, 'host.der');
const save = join(dir, 'resumed.json');
const seed = 'examples/fogharbor-start.json';
const action = await readFile(join(root, 'examples/return-key.json'), 'utf8');
const children = new Set();

function start(...args) {
  const child = spawn(bin, args, { cwd: root, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  children.add(child);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const closed = once(child, 'close');
  const next = async stage => {
    const row = await lines.next();
    assert(!row.done, 'missing ' + stage);
    const result = JSON.parse(row.value);
    assert.equal(result.stage, stage);
    return result;
  };
  return { stdin: child.stdin, next, check: async () => assert.equal((await closed)[0], 0) };
}

const limit = setTimeout(() => {
  for (const child of children) if (child.exitCode === null) child.kill();
}, 20000);
try {
  const host = start('serve', seed, 'reopened', '127.0.0.1:0', cert);
  const { address } = await host.next('ready');
  const watch = start('join', seed, 'reopened', address, cert, '3', 'observe', save);
  assert.equal((await watch.next('joined')).rev, 0);
  host.stdin.write(action.trim() + '\n');
  assert.equal((await host.next('accepted')).rev, 1);
  assert.equal((await watch.next('update')).state.key_owner, 'clerk');
  const actor = start('join', seed, 'reopened', address, cert, '1', 'sim-xr');
  const joined = await actor.next('joined');
  assert.equal(joined.rev, 1);
  assert.equal((await watch.next('first_pose')).from, joined.peer);
  const { sent } = await actor.next('summary');
  const { received } = await watch.next('summary');
  assert(received > 0 && received <= sent);
  await Promise.all([actor.check(), watch.check()]);
  const resumed = start('join', save, 'reopened', address, cert);
  const result = await resumed.next('joined');
  assert.equal(result.rev, 1);
  assert.equal(result.state.service, 'open');
  await resumed.check();
  host.stdin.end('quit\n');
  await host.check();
  console.log(JSON.stringify({ address, sent, received, resumed: result }));
} finally {
  clearTimeout(limit);
  for (const child of children) if (child.exitCode === null) child.kill();
  for (const path of [cert, save]) await unlink(path).catch(() => {});
  await rmdir(dir).catch(() => {});
}
