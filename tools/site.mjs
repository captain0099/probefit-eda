// Package the public demonstration. The only media read from outside this
// checkout are the two enumerated, byte-checked assets from the pages branch.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './render.mjs';
import { VERSION } from '../src/audit.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>readFileSync(join(root,'site',name),'utf8').replace(/\r\n/g,'\n');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const media={
  'ProbeFit-demo.mp4':'497467798840bb77e443b4250cfa322b996eac4c1a90d9e9bc15e3e9fbfb0a86',
  'poster.jpg':'bfcee4da05a2931babb1e203a2341da8ba1344c7cf82f11bd1c043dbc3def1bf'
};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const repo='https://github.com/captain0099/probefit-eda';

export function webFiles(branch='prototype'){
  if(!['main','prototype'].includes(branch))throw Error('Unknown source branch');
  const vtt=read('demo.zh-CN.vtt');
  const body=vtt.split('\n\n').slice(1).filter(s=>s.trim());
  const transcript=body.map(s=>{
    const [,range,...lines]=s.trim().split('\n');
    if(!/^00:\d\d:\d\d\.\d{3} --> /.test(range)||!lines.length)throw Error('Invalid VTT cue');
    return '<p><time>'+range.slice(3,8)+'</time>'+esc(lines.join(' '))+'</p>';
  }).join('\n');
  const fields={transcript,version:VERSION,stage:branch==='main'?'作品演示':'原型演示',
    source:repo+'/tree/'+branch,docs:repo+'/blob/'+branch};
  const html=read('index.html').replace(/@@(\w+)@@/g,(_,key)=>{
    if(!Object.hasOwn(fields,key))throw Error('Unknown field '+key);
    return fields[key];
  });
  return { 'index.html':html,'style.css':read('style.css'),'player.js':read('player.js'),'mark.svg':read('mark.svg'),
    'ProbeFit.html':render(),'ProbeFit.zh-CN.vtt':vtt,
    'ProbeFit.zh-CN.srt':'\ufeff'+body.join('\n\n').replaceAll(/(\d\d:\d\d:\d\d)\./g,'$1,'),
    '.nojekyll':'','.gitattributes':'* text=auto eol=lf\n*.jpg binary\n*.mp4 binary\n' };
}

export function buildSite(dir,branch){
  const payload=webFiles(branch);
  for(const [file,expected] of Object.entries(media)){
    const bytes=readFileSync(join(dir,file));
    if(hash(bytes)!==expected)throw Error('演示文件与已核验版本不一致，已停止打包。'+file);
    payload[file]=bytes;
  }
  payload['SHA256SUMS.txt']=Object.keys(payload).filter(n=>!n.startsWith('.')).sort()
    .map(file=>hash(payload[file])+'  '+file+'\n').join('');
  mkdirSync(join(root,'out'),{recursive:true});
  const output=mkdtempSync(join(root,'out','site-'));
  for(const [filename,data] of Object.entries(payload))writeFileSync(join(output,filename),data,{flag:'wx'});
  return output;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('node tools/site.mjs <本地 pages 目录> [prototype|main]');
  console.log(buildSite(process.argv[2],process.argv[3]));
}
