import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {render} from './render.mjs';
const out=new URL('../out/',import.meta.url);
mkdirSync(out,{recursive:true});
const file=new URL('ProbeFit.html',out);
const app=render();
if(existsSync(file)&&!readFileSync(file,'utf8').includes('name="generator" content="ProbeFit '))
  throw Error('out/ProbeFit.html 已有其他文件，请先移开。');
writeFileSync(file,app);
console.log(fileURLToPath(file)+'  '+(Buffer.byteLength(app)/1024).toFixed(1)+' KiB');
