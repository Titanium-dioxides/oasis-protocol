import { readFileSync } from 'node:fs';
import { loadWorld } from './world.js';

const [, , file, operation, id] = process.argv;
try {
  if (!file) throw new Error('Usage: node src/cli.js FILE [state BRANCH@REV | film ID]');
  const world = loadWorld(JSON.parse(readFileSync(file, 'utf8')));
  let result;
  if (!operation) result = Object.fromEntries(world.heads.map(at => [at, world.stateAt(at)]));
  else if (operation === 'state') result = world.stateAt(id);
  else if (operation === 'film') result = world.exportFilm(id);
  else throw new Error('Unknown operation: ' + operation);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
