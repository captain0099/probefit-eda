// Read five named members per side from already unpacked local exports.
// Do not extract archives, execute macros, alter designs or write orders.
import { parseArgs } from 'node:util';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync, lstatSync } from 'node:fs';
import { loadBoard, loadJSON, textFile } from '../src/files.mjs';
import { guard, InputError } from '../src/registration.mjs';
import { parseProbes } from '../src/csv.mjs';
import { artworkFiles, memberLimit } from '../src/gerber.mjs';
import { checkArtwork } from '../src/artwork.mjs';

const usage=`核对双版共针位置对应的铜焊盘、阻焊开窗与飞针表
node tools/check-cam.mjs <旧板> <新版> --plan 参数.json --cam-a 旧板制板目录 --cam-b 新版制板目录
     [--from 旧板名] [--to 新版名] [--csv 原始针表.csv] [--json] [--out 新报告.json]
也可传一个工程目录，用 --from 和 --to 选板。每个制板目录须含同批导出的以下文件
`+artworkFiles.join('\n')+`
仅支持嘉立创专业版 4.1.140 一键导出的受限子集，请先解压。按原任务重建并回读完整共针表。
退出 0 指指定测试点一致，3 指存在差异，2 为输入错误或缺少完整双版方案，1 为内部错误。
该检查不涉及完整制板数据、实物、钻孔与电气连接。不能据此直接加工。`;

const mm=n=>Number.isFinite(n)?String(Number(n.toFixed(9))):'未核定';

export function loadArtwork(dir){
  guard(lstatSync(dir).isDirectory(),'CAM_DIR','请指定已解压的制板目录，不支持压缩包或链接。');
  const files={},members={};
  for(const f of artworkFiles){
    const path=join(dir,f);
    guard(lstatSync(path).isFile(),'CAM_FILE','所选目录中的 '+f+' 不是独立文件。');
    const meta={};
    files[f]=textFile(path,memberLimit,meta);
    members[f]=meta.sha256;
  }
  return {files,members};
}

export function summary(r){
  const lines=['指定测试点 '+r.matched+'/'+r.total+' 双版一致，核对 '+2*r.total+' 处探测位置。'];
  const issues=r.rows.filter(p=>!p.ok);
  for(const p of issues.slice(0,20)){
    for(const [name,d] of [['旧板',p.old],['新版',p.next]]){
      if(d.ok)continue;
      lines.push(p.id+'　'+name+' '+d.pad+'　'+d.issues.map(i=>i.detail).join(''));
      lines.push('  铜余量 '+mm(d.copper?.marginMm)+' mm　阻焊余量 '+mm(d.mask?.marginMm)+' mm');
      if(d.mask)lines.push('  '+artworkFiles[d.side==='top'?2:3]+' 第 '+d.mask.line+' 行　'+
        d.mask.d+' 定义在第 '+d.mask.definition+' 行');
    }
  }
  if(issues.length>20)lines.push('还有 '+(issues.length-20)+' 根有差异，使用 --json 查看全部。');
  if(r.ok){
    const worst=r.rows.flatMap(p=>[p.old,p.next]).reduce((x,y)=>y.marginMm<x.marginMm?y:x);
    lines.push('最小余量 '+mm(worst.marginMm)+' mm　'+worst.pad+'。');
  }
  lines.push('只核对指定测试点的设计文件，仍须复核完整制板资料和实物。');
  return lines.join('\n');
}

export function execute(args){
  const {values:v,positionals:p,tokens}=parseArgs({args,allowPositionals:true,tokens:true,options:{
    help:{type:'boolean',short:'h'},from:{type:'string'},to:{type:'string'},
    plan:{type:'string'},csv:{type:'string'},'cam-a':{type:'string'},'cam-b':{type:'string'},
    json:{type:'boolean'},out:{type:'string'}
  }});
  const seen=new Set();
  for(const t of tokens)if(t.kind==='option'){
    guard(!seen.has(t.name)&&t.value!=='','ARGS','选项 --'+t.name+' 重复或缺少参数。');seen.add(t.name);
  }
  if(v.help)return {code:0,output:usage};
  guard(p.length>=1&&p.length<=2&&(p.length===2||v.from&&v.to)&&v.plan&&v['cam-a']&&v['cam-b'],'ARGS',usage);
  guard(v.out===undefined||/\.json$/i.test(v.out),'ARGS','--out 应指定新 JSON 文件。');
  const a=loadBoard(p[0],v.from),b=loadBoard(p[1]??p[0],v.to),plan=loadJSON(v.plan);
  const initial=v.csv?{file:basename(v.csv)}:null;
  const original=v.csv?parseProbes(textFile(v.csv,4194304,initial)):null;
  const one=loadArtwork(v['cam-a']),two=loadArtwork(v['cam-b']);
  const record=checkArtwork(a,b,plan,original,one.files,two.files);
  record.artwork.old.members=one.members;
  record.artwork.next.members=two.members;
  if(initial)record.originalFile=initial;
  const json=JSON.stringify(record,null,2);
  if(v.out)writeFileSync(v.out,json+'\n',{flag:'wx'});
  return {code:record.ok?0:3,output:v.json?json:summary(record),machine:!!v.json};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const safe=s=>s.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g,' ');
  try{
    const {code,output,machine}=execute(process.argv.slice(2));
    console.log(machine?output:safe(output));
    process.exitCode=code;
  }catch(error){
    const expected=error instanceof InputError||error.syscall||error.code?.startsWith('ERR_PARSE_ARGS');
    const message=error.code==='EEXIST'?'报告已存在，请换一个新文件名。':error.message;
    console.error(safe('['+(error.code??'INTERNAL')+'] '+message));
    process.exitCode=expected?2:1;
  }
}
