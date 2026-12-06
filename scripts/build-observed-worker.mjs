import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {rolldown} from 'rolldown';

export async function buildObserved(output){
  await mkdir(output,{recursive:true,mode:0o700});
  const assets=join(output,'assets');
  await mkdir(assets,{mode:0o700});
  const names=['about.html','brand-mark-reversed.svg','brand-mark.svg','favicon.svg','index.html','terminal.css','terminal.js','workspace-preview.webp'];
  for(const name of names)await copyFile('terminal/'+name,join(assets,name));
  for(const name of ['worker','data']){
    const bundle=await rolldown({input:'edge/observed/'+name+'.mjs',platform:'neutral',external:['node:crypto']});
    try{await bundle.write({file:join(output,name+'.mjs'),format:'es',minify:true,sourcemap:false});}
    finally{await bundle.close();}
  }
  await copyFile('sql/rc06k-research-d1.sql',join(output,'schema.sql'));
  const files=[...names.map(name=>'assets/'+name),'data.mjs','schema.sql','worker.mjs'];
  const manifest=await Promise.all(files.map(async path=>{
    const bytes=await readFile(join(output,path));
    return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  }));
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600});
  return manifest;
}

if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
  if(process.argv.length!==3)throw Error('Specify one new private output directory');
  process.umask(0o077);
  console.log(JSON.stringify(await buildObserved(resolve(process.argv[2])),null,2));
}
