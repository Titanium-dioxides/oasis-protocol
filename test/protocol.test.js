import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld } from '../src/world.js';

const read = name => JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url)));
const sample = () => read('fogharbor');
const { audition, states } = read('vectors');
const request = { capability: audition.capability, at: audition.at,
  character: audition.input.character, utterance: audition.input.utterance };

test('two isolated branches, historical reads and defensive copies', () => {
  const data = sample();
  const world = loadWorld(data);
  const start = structuredClone(data.snapshot.state);
  data.snapshot.state.signal = 'modified';
  world.stateAt('tide@0').signal = 'modified';
  assert.deepEqual(world.heads, Object.keys(states));
  for (const [at, state] of Object.entries(states)) assert.deepEqual(world.stateAt(at), state);
  for (const at of ['reopened@0', 'tide@0', 'common@0']) assert.deepEqual(world.stateAt(at), start);
  assert.throws(() => world.stateAt('tide@2'), { code: 'REFERENCE' });
});

test('an identical delivery is ignored even after later events', () => {
  const data = sample();
  data.rules.actions.close = { actor: 'clerk', when: { service: 'open' },
    set: { service: 'closed', signal: 'off' } };
  const events = data.branches[0].events;
  events.push({ ...events[0], id: 'e3', base: 1, actor: 'clerk', action: 'close' },
    structuredClone(events[0]));
  const world = loadWorld(data);
  assert.equal(world.heads[0], 'reopened@2');
  assert.equal(world.stateAt('reopened@2').service, 'closed');
  assert.deepEqual(world.exportFilm('shot-reopened').facts, states['reopened@1']);
});

test('draft details do not change state and publication needs review', () => {
  const film = loadWorld(sample()).exportFilm('shot-tide');
  assert.equal(film.publication, 'requires_review');
  assert.deepEqual(film.facts, states['tide@1']);
  assert.equal(film.film.new_detail, '钥匙里的潮声');
  assert.equal(film.entries.length, 4);
});

test('two adapters see only allowed facts and cannot overwrite world state', async () => {
  const w = loadWorld(sample());
  for (const response of audition.sample_outputs) {
    let received;
    const result = await w.dialogue(request, async input => {
      received = structuredClone(input);
      input.facts.signal = 'blue';
      return response;
    });
    assert.deepEqual(received, audition.input);
    assert.deepEqual(result, { output: response, fallback: false });
    assert.equal(w.stateAt(request.at).signal, 'off');
    assert.deepEqual(w.stateAt('reopened@1'), states['reopened@1']);
  }
});

test('unexpected output, unavailable adapter and timeout fall back safely', async () => {
  const data = sample();
  data.capabilities[0].timeout_ms = 15;
  const w = loadWorld(data);
  let cancelled = false;
  for (const adapter of [
    () => ({ ...audition.sample_outputs[0], signal: 'blue' }),
    async () => { throw new Error('offline'); },
    (_, signal) => new Promise(() => signal.addEventListener('abort', () => { cancelled = true; }))
  ]) {
    assert.deepEqual(await w.dialogue(request, adapter),
      { output: data.capabilities[0].fallback, fallback: true });
  }
  assert.equal(cancelled, true);
  await assert.rejects(w.dialogue({ ...request, character: 'key@1' }, () => ({})),
    { code: 'REFERENCE' });
});

for (const [name, code, mutate] of [
  ['unsupported version', 'SCHEMA', d => d.protocol = 'oasis/9'],
  ['unexpected field', 'SCHEMA', d => d.expected = {}],
  ['unapproved event', 'SCHEMA', (_, e) => e.status = 'pending'],
  ['duplicate entry', 'DUPLICATE', d => d.entries.push(d.entries[0])],
  ['duplicate branch', 'DUPLICATE', d => d.branches[1].id = 'reopened'],
  ['dangling film', 'REFERENCE', d => d.films[0].at = 'reopened@2'],
  ['dangling entry', 'REFERENCE', d => d.snapshot.refs[1] = 'clerk@2'],
  ['dangling credit', 'REFERENCE', d => d.entries[0].by = 'missing'],
  ['overlapping usage', 'USAGE', d => d.usage.allowed.push('publication')],
  ['unknown field', 'FIELD', d => d.capabilities[0].reads.push('unknown')],
  ['type change', 'FIELD', d => d.rules.actions.keep_key.set.choice = true],
  ['model write', 'SCHEMA', d => d.capabilities[0].writes.push('signal')],
  ['different retry', 'CONFLICT', (d, e) => d.branches[0].events.push({ ...e, actor: 'clerk' })],
  ['wrong editor', 'EDITOR', (_, e) => e.accepted_by = 'b'],
  ['stale base', 'STALE', (_, e) => e.base = 1],
  ['unknown rule', 'RULE', (_, e) => e.rule = 'key-choice@2'],
  ['invalid actor', 'ACTOR', (_, e) => e.actor = 'clerk'],
  ['mutually exclusive choices', 'PRECONDITION', (d, e) =>
    d.branches[0].events.push({ ...e, base: 1, id: 'e2', action: 'keep_key' })]
]) {
  test('reject ' + name, () => {
    const data = sample();
    mutate(data, data.branches[0].events[0]);
    assert.throws(() => loadWorld(data), { code });
  });
}
