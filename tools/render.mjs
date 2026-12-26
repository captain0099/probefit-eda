import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadBoard, loadJSON } from '../src/files.mjs';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../src/audit.mjs';
import { artworkFiles } from '../src/gerber.mjs';

// Tiny, deterministic packer for this project's flat named-import modules.
// A deliberately narrow syntax keeps the source modules runnable as-is
// with node --test and makes the packaged HTML usable directly on file://.
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8').replace(/\r\n/g,'\n');
const modules=['registration','geometry','grid','holes','correspondence','eda','csv','matching','pitch','plan','contacts','paired','audit','exports','delivery','gerber','artwork','seating','study','brief'];
function packModule(name){
  const exports=[];
  const code=read('src/'+name+'.mjs')
    .replace(/^import \{([^}]+)\} from '\.\/(\w+)\.mjs';$/gm,(_,names,mod)=>'const {'+names+'}=PF.'+mod+';')
    .replace(/^export (const|function|class) (\w+)/gm,(_,kind,n)=>{exports.push(n);return kind+' '+n;});
  if(!exports.length||/^(import|export)\s/m.test(code))throw Error('Unsupported module syntax in '+name);
  return 'PF.'+name+'=(()=>{\n'+code+'\nreturn {'+exports.join(',')+'};\n})();';
}
const safe=v=>JSON.stringify(v).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
export function samples(){
  const folder=fileURLToPath(new URL('examples/PF-Link/',root));
  const plan=loadJSON(fileURLToPath(new URL('examples/plan.json',root)));
  const boards=['A_Base','C_ECO','E_Overlap','B_Frame','D_Datum'].map(n=>loadBoard(folder,n));
  boards.push(loadBoard(fileURLToPath(new URL('examples/bore-check/B_H2_100.epcb2',root))));
  const renamed=loadBoard(fileURLToPath(new URL('examples/mount-check/B_Renamed.epcb2',root)));
  const inward=loadBoard(fileURLToPath(new URL('examples/paired-grid/E_Inward.epcb2',root)));
  const jointPlan=loadJSON(fileURLToPath(new URL('examples/paired-grid/plan.json',root)));
  const returns=['missing','replaced','rounded','offset','ordered-backwards'].map(key=>{
    const file=key+'.csv';
    // Only embed sample files. User-selected returns stay in the open dialog.
    return {file,text:read('examples/delivery/'+file)};
  });
  const path='examples/mask-check/';
  const records=JSON.parse(read(path+'readback.json')).cases;
  const cam={};
  for(const name of ['A_Base','E_Overlap','E_Minus3','E_Minus5']){
    const files=Object.fromEntries(artworkFiles.map(file=>[file,read(path+name+'/'+file)]));
    const members=records[name].members;
    for(const f of artworkFiles)if(createHash('sha256').update(files[f]).digest('hex')!==members[f])
      throw Error('Changed raw artwork: '+name+'/'+f);
    const board=name.includes('Minus')?loadBoard(fileURLToPath(new URL(path+name+'.epcb2',root))):null;
    cam[name]={files,members,board};
  }
  return {plan,boards,renamed,inward,jointPlan,returns,cam};
}

export function render(state=null) {
  const license=read('LICENSE').trim();
  if(license.includes('*/'))throw Error('Invalid license block');
  const js=['/*!\n'+license+'\n*/',"'use strict';","const PF=Object.create(null);",...modules.map(packModule),
    ...['dom','drawing','picker','mounts','joint','delivery','artwork','seating','editor','study','print','app'].map(x=>read('web/'+x+'.js'))].join('\n');
  if(/<\/script/i.test(js))throw Error('Unexpected script terminator');
  const hash=createHash('sha256').update(js).digest('base64');
  const payload={schema:1,example:samples(),state};
  const env={version:VERSION,hash,css:read('web/style.css'),payload:safe(payload),script:js};
  return read('web/index.html').replace(/@@(\w+)@@/g,(_,k)=>{
    if(!Object.hasOwn(env,k))throw Error('Unknown template field '+k);
    return env[k];
  });
}
