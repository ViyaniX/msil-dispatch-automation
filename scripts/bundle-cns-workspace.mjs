import {stripTypeScriptTypes} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
const files=new Proxy(Object.create(null),{get(_target,file){try{return readFileSync(file,'utf8');}catch{return undefined;}}});
const order=[],seen=new Set(),active=new Set(),pieces={};
function visit(file){
 if(seen.has(file))return;
 if(active.has(file))throw Error('Unexpected dependency cycle: '+file);
 active.add(file);
 let src=stripTypeScriptTypes(files[file],{mode:'transform'});
 let names=[];
 src=src.replace(/^import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["'];?\s*$/gm,(_,list,target)=>{
  const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),target));
  if(!files[resolved])throw Error('Missing runtime dependency: '+resolved);
  visit(resolved);
  const converted=list.split(',').map(x=>x.trim().replace(/\s+as\s+/,':')).filter(Boolean).join(',');
  return 'const {'+converted+'}=modules['+JSON.stringify(resolved)+'];';
 });
 if(/^import\s+[^.(]/m.test(src))throw Error('Unexpected import '+file);
 src=src.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\s+(\w+))/gm,(_,name)=>{names.push(name);return '';});
 if(/^export\s/m.test(src))throw Error('Unexpected export '+file);
 pieces[file]='modules['+JSON.stringify(file)+']=(()=>{\n'+src+'\nreturn {'+names.join(',')+'};\n})();\n';
 seen.add(file);active.delete(file);order.push(file);
}
visit('supabase/functions/cns-workspace/index.ts');
const output='// Generated from versioned workspace command modules; no environment credentials.\nconst modules=Object.create(null);\n'+order.map(f=>pieces[f]).join('\n');
const destination=process.argv[2];
if(!destination)throw Error('Specify a local output file, outside the repository.');
writeFileSync(destination,output);
console.log(order.length,output.length);

