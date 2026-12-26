// Verify only the named contact disks in a two-round-dowel seating model.
import { parseArgs } from 'node:util';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { loadBoard, loadJSON, textFile } from '../src/files.mjs';
import { guard, InputError } from '../src/registration.mjs';
import { parseProbes } from '../src/csv.mjs';
import { checkSeating, seatLabels } from '../src/seating.mjs';

const usage=`检查两根圆销允许的装夹偏移，针表由原方案重建并回读。
node tools/check-seating.mjs <旧板> <新版> --plan 参数.json --first H1 --second H2
  --d1 2.70 --d2 2.70 --other-mm 0.10 [--csv 原始针表.csv] [--out 新报告.json] [--json]
也可传一个工程目录，用 --from 和 --to 选板。按旧板基准孔键选销，销心固定在旧板标称孔心。
d1、d2 为销直径，other-mm 为扣除销孔游隙后其余独立径向误差，单位均为毫米。
退出 0 表示目标接触范围都在指定焊盘内。3 表示存在越界姿态、未证实或无法装入。
2 表示输入问题或缺少完整双版针表。1 表示内部错误。不能用来决定加工或放行。`;

function number(v){
  guard(typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)&&Number.isFinite(Number(v)),
    'ARGS','直径和误差请用十进制毫米数。');
  return Number(v);
}
const mm=x=>Number(x.toFixed(8));
export function describe(r){
  const result=['两圆销装夹 · '+r.spec.keys.join(' / ')+' · '+seatLabels[r.state],
    '销径 '+r.spec.diametersMm.join(' / ')+' mm，其他独立误差 '+r.spec.otherMm+' mm。'];
  for(const [label,w] of [['旧板',r.windows.old],['新版',r.windows.next]]){
    const why={DIAMETER:'销径大于孔径',SPAN:'孔距与销距之差大于两个径向间隙之和',TANGENCY:'装入临界，待复核'};
    result.push(label+'径向间隙 '+w.holes.map(h=>mm(h.gapMm)).join(' / ')+' mm。'+
      (w.fits?'相对基线转角不超过 '+mm(w.limitDeg)+'°。':why[w.reason]+'。'));
  }
  if(r.counts){
    const {covered,outside,review}=r.counts;
    result.push('两版均在范围内 '+covered+'/'+r.total+'，有越界姿态 '+outside+'，待复核 '+review+'。');
    for(const row of r.rows.filter(p=>p.state!=='COVERED').slice(0,20)){
      for(const [label,detail] of [['旧板',row.old],['新版',row.next]]){
        if(detail.state==='COVERED')continue;
        const v=detail.witness;
        result.push(row.id+' '+label+' '+detail.pad+' '+(v?'一种可装入姿态的接触余量 '+mm(v.marginMm)+' mm，转角 '+
          mm(v.relativeDeg)+'°，两孔剩余间隙 '+v.seats.map(h=>mm(h.slackMm)).join(' / ')+' mm。':'界限不足，待复核。'));
      }
    }
    if(covered===r.total){
      const lower=Math.min(...r.rows.flatMap(p=>[p.old.lowerMm,p.next.lowerMm]));
      result.push('两版的余量下界 '+Math.floor(lower*1e8)/1e8+' mm（向下取整）。');
    }
  }
  result.push('只看指定焊盘和已解析的开窗。销孔为标称尺寸，邻网、干涉、变形和实际接触仍需另查。');
  return result.join('\n');
}

export function execute(args){
  const string={type:'string'};
  const {values:v,positionals:p,tokens}=parseArgs({args,allowPositionals:true,tokens:true,options:{
    help:{type:'boolean',short:'h'},from:string,to:string,plan:string,csv:string,
    first:string,second:string,d1:string,d2:string,'other-mm':string,json:{type:'boolean'},out:string
  }});
  const seen=new Set();
  for(const t of tokens)if(t.kind==='option'){
    guard(!seen.has(t.name)&&t.value!=='','ARGS','选项 --'+t.name+' 重复或缺少参数。');
    seen.add(t.name);
  }
  if(v.help)return {code:0,output:usage};
  guard(p.length>=1&&p.length<=2&&(p.length===2||v.from&&v.to)&&v.plan&&v.first&&v.second&&
    v.d1&&v.d2&&v['other-mm'],'ARGS',usage);
  guard(v.out===undefined||/\.json$/i.test(v.out),'ARGS','--out 应指定新 JSON 文件。');
  const spec={keys:[v.first,v.second],diametersMm:[number(v.d1),number(v.d2)],otherMm:number(v['other-mm'])};
  const a=loadBoard(p[0],v.from),b=loadBoard(p[1]??p[0],v.to),plan=loadJSON(v.plan);
  const initial=v.csv?{file:basename(v.csv)}:null;
  const original=v.csv?parseProbes(textFile(v.csv,4194304,initial)):null;
  const record=checkSeating(a,b,plan,original,spec);
  if(initial)record.originalFile=initial;
  const json=JSON.stringify(record,null,2);
  if(v.out)writeFileSync(v.out,json+'\n',{flag:'wx'});
  return {code:record.state==='COVERED'?0:3,output:v.json?json:describe(record),machine:!!v.json};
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
