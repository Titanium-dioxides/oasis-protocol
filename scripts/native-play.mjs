import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {launch} from '../src/launch.js';

const local=path=>fileURLToPath(new URL('../'+path,import.meta.url));
const bundled=local('runtime/Godot_v4.5.1-stable_win64.exe');
const editor=process.env.GODOT || (existsSync(bundled)?bundled:
  process.platform==='win32'?local('target/godot/Godot_v4.5.1-stable_win64_console.exe'):'godot');
const options=process.argv.slice(2);
if(options.some(v=>!['--verify','--headless','--concourse'].includes(v))||
    (options.includes('--headless')&&!options.includes('--verify'))||
    (options.includes('--verify')&&options.includes('--concourse')))
  throw Error('Use --concourse or --verify [--headless]');
const server=await launch(local('.oasis-native'),0);
try{
  console.log('OASIS Native 1.7.0   '+server.url);
  const args=['--path',local('engine/native')];
  if(options.includes('--headless'))args.push('--headless');
  args.push('--','--server='+server.url,...options.filter(o=>o!=='--headless'));
  const game=spawn(editor,args,{stdio:'inherit',windowsHide:true});
  const stop=()=>game.kill();
  process.once('SIGINT',stop);
  const [code]=await once(game,'exit');
  process.off('SIGINT',stop);
  process.exitCode=code??1;
}finally{
  await server.close();
}
