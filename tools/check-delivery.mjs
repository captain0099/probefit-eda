// Read-only reconciliation of the *whole* table sent back after a handoff.
import { parseArgs } from 'node:util';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync,statSync } from 'node:fs';
import { loadBoard, loadJSON, textFile } from '../src/files.mjs';
import { guard, InputError } from '../src/registration.mjs';
import { parseProbes } from '../src/csv.mjs';
import { compareDelivery, deliveryLabels } from '../src/delivery.mjs';

const usage=`核对回传的双版针表 · 在源码根目录运行
node tools/check-delivery.mjs <旧板> <新版> --plan 配置.json --received 回传.csv
     [--from 旧板名] [--to 新版名] [--csv 原始针表.csv] [--json] [--out 新报告.json]
也可只传一个工程目录，用 --from 和 --to 分别选板。未指定 --csv 时按旧板选点建表。
请使用最初生成双版共针表的板图、设置和原始针表。--received 必须单独指定。
退出 0 表示两表相符，3 表示有差异，2 表示输入错误或没有完整基准，1 表示内部错误。
这是设计文件的交接核对，不能确认实物装配、电气接触或实际工差。`;

const mm=n=>Number.isFinite(n)?String(Number(n.toFixed(9))):'待核';
export function summary(r){
  const c=r.counts;
  const rows=r.rows.filter(x=>x.status!=='MATCH');
  const output=[
    r.ok?'针表一致':r.state==='CHANGED'?'坐标有改动，请复核':'回传针表未通过',
    '原任务 '+r.expected+' 根 · 回传 '+r.received+' 根 · 一致 '+c.MATCH+'/'+r.expected+
      ' · 缺针 '+c.MISSING+' · 多针 '+c.EXTRA+' · 仅坐标有改动 '+c.CHANGED+' · 不符合 '+c.BLOCKED
  ];
  for(const p of rows.slice(0,20)){
    output.push(p.id+'　'+deliveryLabels[p.status]+'　'+p.issues.map(t=>t.detail).join(''));
    if(p.delta?.mm)output.push('  相对共针表 ΔX '+mm(p.delta.x)+'、ΔY '+mm(p.delta.y)+' mm');
    if(p.old)output.push('  指定焊盘余量　旧板 '+mm(p.old.marginMm)+' mm　新版 '+mm(p.next.marginMm)+' mm');
    if(p.pitch)output.push('  与 '+p.pitch.other+' 相距 '+mm(p.pitch.mm)+' mm，要求至少 '+mm(p.pitch.minimumMm)+' mm');
  }
  if(rows.length>20)output.push('另有 '+(rows.length-20)+' 项差异，请用 --json 查看全部。');
  output.push('仅核对两份设计与针表中的数据，仍需实物验证。');
  return output.join('\n');
}

export function execute(args){
  const {values:v,positionals:p,tokens}=parseArgs({args,allowPositionals:true,tokens:true,options:{
    help:{type:'boolean',short:'h'},from:{type:'string'},to:{type:'string'},
    plan:{type:'string'},csv:{type:'string'},received:{type:'string'},
    json:{type:'boolean'},out:{type:'string'}
  }});
  const seen=new Set();
  for(const t of tokens)if(t.kind==='option'){
    guard(!seen.has(t.name),'ARGS','选项 --'+t.name+' 重复，请只写一次。');seen.add(t.name);
  }
  if(v.help)return {code:0,output:usage};
  guard(p.length>=1&&p.length<=2&&(p.length===2||v.from&&v.to)&&v.plan&&v.received,'ARGS',usage);
  guard(v.out===undefined||/\.json$/i.test(v.out),'ARGS','--out 应指定新 JSON 文件。');
  guard(v.csv===undefined||v.csv.length>0,'ARGS','--csv 必须指定原始针表。');
  if(v.csv){
    const i=statSync(v.csv,{bigint:true}),r=statSync(v.received,{bigint:true});
    guard(i.dev!==r.dev||i.ino!==r.ino,'DELIVERY_INPUT','不能把回传文件同时作为原始任务。请另选原针表，或省略 --csv 以旧板选点建表。');
  }
  const a=loadBoard(p[0],v.from),b=loadBoard(p[1]??p[0],v.to);
  const plan=loadJSON(v.plan);
  const source={file:basename(v.received)};
  const initial=v.csv?{file:basename(v.csv)}:null;
  const original=v.csv?parseProbes(textFile(v.csv,4194304,initial)):null;
  const text=textFile(v.received,4194304,source);
  const record=compareDelivery(a,b,plan,original,text);
  record.receivedFile=source;
  if(initial)record.originalFile=initial;
  const json=JSON.stringify(record,null,2);
  if(v.out)writeFileSync(v.out,json+'\n',{flag:'wx'});
  return {code:record.ok?0:3,output:v.json?json:summary(record),machine:!!v.json};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const {code,output,machine}=execute(process.argv.slice(2));
    // Avoid control characters from untrusted input in human-readable terminals.
    console.log(machine?output:output.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g,' '));
    process.exitCode=code;
  }catch(error){
    const expected=error instanceof InputError||error.syscall||error.code?.startsWith('ERR_PARSE_ARGS');
    const message=error.code==='EEXIST'?'报告已存在，请换一个新文件名。':error.message;
    console.error(('['+(error.code??'INTERNAL')+'] '+message).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g,' '));
    process.exitCode=expected?2:1;
  }
}
