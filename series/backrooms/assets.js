// The local host and public gateway use the same explicit browser asset list.
export function browserFiles(){
  const paths=new Map(['index.html','main.js','atlas.js','scene.js','motion.js','controls.js','options.js','options.css','bindings.js','actors.js','style.css','CREDITS.md',
    '../../client/spatial.js','../../client/movement.js','../../node_modules/three/build/three.module.min.js',
    '../../node_modules/three/build/three.core.min.js'].map(file=>['/'+file.split('/').at(-1),new URL(file,import.meta.url)]));
  paths.set('/sdk/settings.js',new URL('../../sdk/settings.js',import.meta.url));
  paths.set('/sdk/motion.js',new URL('../../sdk/motion.js',import.meta.url));
  paths.set('/sdk/unified.js',new URL('../../sdk/unified.js',import.meta.url));
  return paths;
}
