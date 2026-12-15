import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import Ajv from 'ajv/dist/2020.js';

const schema = JSON.parse(readFileSync(new URL('../schema/world.schema.json', import.meta.url)));
const ajv = new Ajv({ ownProperties: true });
const validate = ajv.compile(schema);
const validOutput = ajv.compile(schema.$defs.output);

function check(ok, code, detail) {
  if (!ok) throw Object.assign(new Error(code + ': ' + detail), { code });
}

function unique(items, key) {
  const result = new Map();
  for (const item of items) {
    const id = key(item);
    check(!result.has(id), 'DUPLICATE', id);
    result.set(id, item);
  }
  return result;
}

// Replay accepted events only. No model invocation or executable code from packages.
function replay(world, branch) {
  const { rules, snapshot, editors } = world;
  check(branch.from === snapshot.id, 'REFERENCE', branch.from);
  const history = [{ ...snapshot.state }];
  const seen = new Map();
  for (const event of branch.events) {
    if (seen.has(event.id)) {
      check(isDeepStrictEqual(seen.get(event.id), event), 'CONFLICT', event.id);
      continue;
    }
    check(editors.includes(event.accepted_by), 'EDITOR', event.accepted_by);
    check(event.rule === rules.id && Object.hasOwn(rules.actions, event.action),
      'RULE', event.action);
    check(event.base === history.length - 1, 'STALE', event.id);
    const action = rules.actions[event.action];
    check(event.actor === action.actor, 'ACTOR', event.actor);
    const current = history.at(-1);
    for (const [key, value] of Object.entries(action.when)) {
      check(current[key] === value, 'PRECONDITION', key);
    }
    history.push({ ...current, ...action.set });
    seen.set(event.id, event);
  }
  return history;
}

export function loadWorld(input) {
  const w = structuredClone(input);
  check(validate(w), 'SCHEMA', ajv.errorsText(validate.errors));
  const { snapshot, rules, usage } = w;
  const credits = unique(w.credits, x => x.id);
  const entries = unique(w.entries, x => x.id + '@' + x.version);
  const capabilities = unique(w.capabilities, x => x.id);
  const films = unique(w.films, x => x.id);
  unique(w.branches, x => x.id);
  for (const id of [...w.editors, ...[...w.entries, ...w.capabilities,
    ...w.films, snapshot, rules].map(x => x.by)]) {
    check(credits.has(id), 'REFERENCE', id);
  }
  for (const purpose of usage.allowed) {
    check(!usage.requires_review.includes(purpose), 'USAGE', purpose);
  }
  const active = unique(snapshot.refs.map(ref => {
    check(entries.has(ref), 'REFERENCE', ref);
    return entries.get(ref);
  }), entry => entry.id);
  if (w.portals) {
    for (const routes of [w.portals.exits, w.portals.arrivals]) {
      unique(routes, r => [r.branch, r.remote, r.subject].join('/'));
      for (const r of routes) {
        const subject = entries.get(r.subject);
        check(r.remote !== w.world && w.branches.some(b => b.id === r.branch), 'ROUTE', r.remote);
        check(snapshot.refs.includes(r.subject) && subject.kind === 'character' &&
          snapshot.refs.includes(r.souvenir) && entries.get(r.souvenir).kind === 'prop',
          'ROUTE', r.subject);
        check(rules.actions[r.action]?.actor === subject.id, 'ROUTE', r.action);
      }
    }
  }
  const field = k => check(Object.hasOwn(snapshot.state, k), 'FIELD', k);
  for (const { actor, when, set } of Object.values(rules.actions)) {
    check(active.has(actor), 'REFERENCE', actor);
    for (const [k, v] of [...Object.entries(when), ...Object.entries(set)]) {
      field(k);
      check(typeof v === typeof snapshot.state[k], 'FIELD', k);
    }
  }
  for (const cap of capabilities.values()) cap.reads.forEach(field);

  const states = new Map([[snapshot.id, snapshot.state]]);
  const heads = [];
  for (const branch of w.branches) {
    check(branch.id + '@0' !== snapshot.id, 'DUPLICATE', branch.id);
    const history = replay(w, branch);
    history.forEach((state, rev) => states.set(branch.id + '@' + rev, state));
    heads.push(branch.id + '@' + (history.length - 1));
  }
  const stateAt = at => {
    check(states.has(at), 'REFERENCE', at);
    return { ...states.get(at) };
  };
  for (const film of films.values()) stateAt(film.at);

  function exportFilm(id) {
    const film = films.get(id);
    check(film, 'REFERENCE', id);
    return structuredClone({
      world: w.world, film, facts: stateAt(film.at), source: snapshot.work,
      entries: [...active.values()], rule: rules.id,
      contributors: w.credits, usage, publication: usage.allowed.includes('publication')
        ? 'declared_allowed' : 'requires_review'
    });
  }

  // The host explicitly binds the adapter. The package never supplies executable code.
  async function dialogue({ capability, at, character, utterance }, adapter) {
    const cap = capabilities.get(capability);
    check(cap, 'REFERENCE', capability);
    check(snapshot.refs.includes(character) && entries.get(character).kind === 'character',
      'REFERENCE', character);
    check(typeof utterance === 'string' && utterance.length > 0, 'INPUT', 'utterance');
    const state = stateAt(at);
    const facts = Object.fromEntries(cap.reads.map(k => [k, state[k]]));
    const controller = new AbortController();
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('timeout'));
          controller.abort();
        }, cap.timeout_ms);
      });
      const output = await Promise.race([
        timeout, adapter({ character, facts, utterance }, controller.signal)
      ]);
      if (validOutput(output)) return { output: structuredClone(output), fallback: false };
    } catch {
      // Adapter failure and timeout share the declared, read-only fallback.
    } finally {
      clearTimeout(timer);
    }
    return { output: { ...cap.fallback }, fallback: true };
  }
  return { heads, stateAt, exportFilm, dialogue };
}
