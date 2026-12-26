#!/usr/bin/env node
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { audit, VERSION } from './src/audit.mjs';
import { checkBrief, studyBrief, errorBrief } from './src/brief.mjs';
import { loadBoard, loadJSON, textFile } from './src/files.mjs';
import { parseProbes, mm6 } from './src/csv.mjs';
import { guard, InputError } from './src/registration.mjs';
import { modeNames, statusNames, marginNames } from './src/contacts.mjs';
import { datumSuggestions } from './src/plan.mjs';
import { packageReview, padCSV, reviewCSV } from './src/exports.mjs';
import { study, studyCSV, parameters } from './src/study.mjs';

const usage=[
  'ProbeFit '+VERSION+'  针位复核  ·  嘉立创 EDA 专业版',
  '  node cli.mjs inspect <工程或 PCB> [--board 名称] [--out 新目录] [--json]',
  '  node cli.mjs check <旧工程或 PCB> [新工程或 PCB] --plan 配置.json',
  '     [--from 旧板名] [--to 新板名] [--csv 实测针表] [--out 新目录]',
  '     [--pin 针号] [--gate unchanged|dual|coverage] [--json|--brief]',
  '  node cli.mjs ask <旧工程或 PCB> [新工程或 PCB] --plan 配置.json --question 一行问题',
  '     --runner 本机llama-completion路径 --model 本机GGUF路径 [--from 旧板名] [--to 新板名] [--csv 针表] [--pin 针号] [--json]',
  '     ask 只读，模型只选阅读重点。退出 0 表示完成问答。脚本判定请使用 check --gate。',
  '  node cli.mjs study <旧工程或 PCB> [新工程或 PCB] --plan 配置.json',
  '     [--from 旧板名] [--to 新板名] [--csv 实测针表] [--out 新目录] [--json|--brief]',
  '     --parameter toleranceMm|maxMoveMm|radiusMm|minPitchMm|moveStepMm --values 0.05,0.10,0.16',
  '  node cli.mjs locate <完整报告.json> --pin 针号 --which source|hit|target|shared|reference [--pad 焊盘键]',
  '     --editor 专业版可执行文件绝对路径 --session 副本会话ID [--mark] [--json]',
  '     reference 定位异面同网或邻网等参考焊盘，不支持 --mark。',
  '     --mark 清除该页的所有临时指示标记，再画针尖与公差包络。请在专用副本中使用。',
  '  node tools/demo.mjs',
  '',
  '支持 .eprj3 文件夹、工程索引和 .epcb2。未给出第二个工程时，在同一工程中选板。',
  'check 和 study 支持 --brief 输出精简 JSON。带 --pin 会附单针设计信息，--out 仍写完整报告。',
  '不带 --out 只向终端打印。输出目录必须尚不存在，以免混用两次结果。',
  '退出码 0 计算完成并满足指定条件，2 输入或输出错误，3 未通过 --gate，1 内部错误。',
  '例  node cli.mjs check examples/PF-Link --from A_Base --to C_ECO --plan examples/plan.json --pin TP03'
].join('\n');

const pretty=data=>JSON.stringify(data,null,2)+'\n';
function writeNew(dir,files) {
  if(dir===undefined)return;
  const dest=resolve(dir);
  // Reserve a new directory atomically. Never clean or merge previous runs.
  guard(!existsSync(dest),'OUT_EXISTS','输出目录已存在，未替换任何文件。换一个新目录再运行。');
  mkdirSync(dirname(dest),{recursive:true});
  mkdirSync(dest);
  for(const [name,contents] of Object.entries(files))writeFileSync(join(dest,name),contents,{flag:'wx'});
}

function inspect(path,v){
  let boards;
  try { boards=[loadBoard(path,v.board)]; }
  catch(e){
    if(!v.board&&e.code==='PCB_CHOICE'&&e.details?.files?.length)
      boards=e.details.files.map(f=>loadBoard(path,f));
    else throw e;
  }
  const info=boards.map((b,i)=>({file:b.filename,title:b.title,sha256:b.sha256,stats:b.stats,origin:b.origin,
    datumHints:datumSuggestions(b,b),warnings:b.warnings,
    ...(v.out?{inventory:(i+1)+'.pads.csv'}:{})}));
  if(v.out)writeNew(v.out,{...Object.fromEntries(boards.map((b,i)=>[info[i].inventory,padCSV(b)])),
    'boards.json':pretty(info)});
  return {code:0,data:{boards:info},text:info.map(b=>[
    b.file+'  ·  '+b.title+'  ·  '+b.stats.pads+' 个焊盘，'+b.stats.tests+' 个 TEST，'+b.stats.nets+' 个焊盘网络',
    '  备选定位点  '+(b.datumHints.join(', ')||'请人工选取')+(b.inventory?'  ·  '+b.inventory:''),
    ...b.warnings.map(w=>'  提示  '+w)
  ].join('\n')).join('\n')};
}

function printCheck(r,focus,passed,gate) {
  const {summary:s,fit:f}=r,m=s.modes;
  const lines=[
    'ProbeFit  '+r.old.title+' → '+r.next.title+'  ·  '+s.total+' 根针  ·  '+(r.input==='csv'?'导入针表':'旧板建表'),
    '配准  '+mm6(f.angle)+'°  ·  '+f.residuals.length+' 个基准  ·  最大残差 '+mm6(f.max)+' mm',
    '原位 '+m.keep+'  ·  移后共用 '+m.common+'  ·  仅新版 '+m.new+'  ·  无建议 '+m.none,
    '两版共用 '+s.dualUse+'/'+s.total+'  ·  新版覆盖 '+s.covered+'/'+s.total+'  ·  建议总行程 '+mm6(s.travelMm)+' mm'
  ];
  if(f.requireRoundHoles)lines.push('定位孔  '+f.datumChecks.length+' 对同心圆孔的标称孔径与孔壁金属化状态一致。');
  for(const note of f.datumNotes)lines.push('提示  '+note);
  if(r.shortages.length)lines.push('候选争用  '+r.shortages.length+' 组，当前分配候选中至少缺 '+
    r.shortages.reduce((sum,g)=>sum+g.shortfall,0)+' 个不同落点。仅统计有候选的针。');
  if(r.grid)lines.push('移针步距 '+mm6(r.config.moveStepMm)+' mm  ·  按旧治具 X、Y 轴相对原针计步');
  if(r.allocation.pairs?.length){
    const pairs=r.allocation.pairs;
    lines.push('双针步距复核  '+pairs.length+' 组，联合调整 '+pairs.filter(p=>p.afterMm!==null).length+' 组。');
    for(const p of focus?pairs.filter(p=>p.ids.includes(focus.id)):pairs.slice(0,5)){
      lines.push('  '+p.ids.join(' / ')+'  ·  '+p.counts.join(' × ')+' 个落点组合，其中 '+p.eligible+' 组满足两针间距。'+
        (p.maximumMm===null?'':'最远约 '+p.maximumMm.toFixed(9)+' mm。')+
        (p.afterMm===null?'':'联调后 '+mm6(p.afterMm)+' mm。'));
    }
    lines.push('  上限与组合数只针对指定的两对焊盘，实际采用的落点另查所有同面针。');
  }
  if(!focus)lines.push(...Object.entries(s.status).map(([k,v])=>'  '+statusNames[k]+'  '+v));
  else {
    const {id,net,side,status,detail,note,action:a,commonTolerance:t}=focus;
    lines.push(id+'  '+net+'  '+side+'  '+statusNames[status]+'  '+modeNames[a?.mode??'none'],detail);
    if(focus.reference&&focus.evidence.reference){
      const ref=focus.reference,p=focus.evidence.reference;
      lines.push('  判定参考  '+(ref.board==='old'?'旧板':'新版')+' '+p.key+'  ·  '+p.side+'  ·  '+
        (p.net||'未知网络')+'  ·  第 '+p.line+' 行  ·  ID '+p.uid);
      if(ref.overlapMm!==null)lines.push('  到边界的有向距离（外正） '+mm6(ref.edgeMm)+' mm  ·  包络越界 '+
        mm6(ref.overlapMm)+' mm');
    }
    if(note)lines.push(note);
    if(focus.shortage){
      const group=r.shortages[focus.shortage-1];
      for(const [i,key] of group.pins.slice(0,12).entries()){
        const target=group.choices[i].slice(0,10).map(j=>group.targets[j]).join(' / ');
        lines.push('  '+key+' 可选 '+target+(group.choices[i].length>10?' …':''));
      }
      if(group.pins.length>12)lines.push('  更多针位见完整 JSON 的 shortages。');
    }
    if(a)lines.push('  目标 '+a.target+'  ·  治具坐标 ('+mm6(a.fixture.x)+', '+mm6(a.fixture.y)+') mm',
      '  旧板余量 '+(a.marginA===null?'不适用':mm6(a.marginA)+' mm')+'  ·  新板余量 '+mm6(a.marginB)+' mm');
    if(a?.steps)lines.push('  相对原针  X '+a.steps.x+' 步  ·  Y '+a.steps.y+' 步');
    if(t!==null)lines.push('  与 '+focus.nearest+' 共用的几何公差上限 '+mm6(t)+' mm');
  }
  if(r.old.title===r.next.title||r.old.pcb===r.next.pcb){
    lines.push('PCB 文件 SHA-256 前 12 位  A '+r.old.sha256.slice(0,12)+'  B '+r.next.sha256.slice(0,12));
  }
  if(r.old.sha256===r.next.sha256)lines.push('提示  两份 PCB 内容相同，当前是同版复核。');
  if(r.marginWatch.ids.length)lines.push('临界余量  '+r.marginWatch.ids.length+' 根针有余量绝对值 ≤ '+
    r.marginWatch.bandMm+' mm。请复查输入精度和公差预算。');
  if(focus?.nearLimit.length)lines.push('  临界项  '+focus.nearLimit.map(k=>marginNames[k]).join(' / ')+'（提醒不改变判定）');
  lines.push(r.verification.message);
  if(r.allocation.truncated)lines.push('提示  针距冲突搜索达到上限，可能还有其他可行分配。');
  if(gate)lines.push('条件 '+gate+'  '+(passed?'通过':'未通过'));
  for(const w of new Set([...r.old.warnings,...r.next.warnings]))lines.push('提示  '+w);
  lines.push('仅作设计复核，实际开窗、治具干涉及电气接触仍须检查。');
  return lines.join('\n');
}

async function check([first,second],v,asking=false,onInference) {
  guard(v.plan,'ARGS','请提供 --plan 配置文件。');
  guard(!v.gate||['unchanged','dual','coverage'].includes(v.gate),'ARGS','--gate 应为 unchanged、dual 或 coverage。');
  const a=loadBoard(first,v.from), b=loadBoard(second??first,v.to);
  const plan=loadJSON(v.plan), measured=v.csv?parseProbes(textFile(v.csv,4*1024*1024)):null;
  if(v.parameter){
    const result=study(a,b,plan,measured,v.parameter,v.values);
    if(v.out)writeNew(v.out,{'study.csv':studyCSV(result),'study.json':pretty(result)});
    const lines=[parameters[v.parameter]+' (mm)  |  原位  移后共用  仅新版  无建议  整套共针回读'];
    for(const s of result.samples){
      const {keep,common,new:only,none}=s.summary.modes;
      lines.push([s.value,keep,common,only,none,s.verified?'通过':'未通过'].join('  /  ')+(s.truncated?'  搜索受限':''));
    }
    if(result.samples.some(s=>s.contentionDeficit))lines.push('各列有候选的针因争用至少缺 '+
      result.samples.map(s=>s.contentionDeficit).join(' / ')+' 个不同落点。无候选的针不计入此数。');
    if(v.parameter==='radiusMm'&&result.fixedRadii)lines.push('其中 '+result.fixedRadii+' 根针使用 CSV 给定半径，不随默认半径改变。');
    lines.push('判定、候选或落点有变化的针数  '+result.changes.filter(r=>r.changed).length);
    return {code:0,data:v.brief?studyBrief(result):result,text:lines.join('\n')};
  }
  const {report,fixture}=packageReview(a,b,audit(a,b,plan,measured));
  const focus=v.pin?report.rows.find(r=>r.id===v.pin):null;
  guard(!v.pin||focus,'PIN_UNKNOWN','找不到针号 '+v.pin+'。');
  if(asking){
    const { classifyQuestion,explainChoice }=await import('./src/question.mjs');
    const choice=await classifyQuestion(v.question,v.runner,v.model,onInference);
    return explainChoice(checkBrief(report,focus),choice,report.rows);
  }
  const {summary:s}=report;
  const passed=!v.gate||{unchanged:s.unchanged,dual:report.verification.ok,coverage:s.covered===s.total}[v.gate];
  if(v.gate)report.gate={name:v.gate,passed};
  if(v.out){
    const files={'moves.csv':reviewCSV(report)};
    if(fixture)files['dual-fixture.csv']=fixture;
    const {render}=await import('./tools/render.mjs');
    files['report.html']=render({a,b,plan:report.config,measured,measurementName:v.csv?'CSV 针表':'',selected:v.pin??null});
    files['report.json']=pretty(report);
    writeNew(v.out,files);
  }
  return {code:passed?0:3,data:v.brief?checkBrief(report,focus):report,text:printCheck(report,focus,passed,v.gate)};
}

export async function execute(args,{onInference}={}){
  if(!args.length||args.includes('--help')||args.includes('-h'))return {code:0,data:{usage},text:usage};
  if(args.length===1&&args[0]==='--version')return {code:0,data:{version:VERSION},text:VERSION};
  const [cmd,...rest]=args, options={json:{type:'boolean'}};
  guard(['inspect','check','study','locate','ask'].includes(cmd),'ARGS','未知子命令。请运行 node cli.mjs --help。');
  const keys=cmd==='locate'?['editor','session','which','pad','pin']:cmd==='inspect'?['board','out']:
    cmd==='ask'?['from','to','plan','csv','pin','question','runner','model']:['from','to','plan','csv','out',
    ...(cmd==='study'?['parameter','values']:['gate','pin'])];
  for(const k of keys)options[k]={type:'string'};
  if(cmd==='locate')options.mark={type:'boolean'};
  if(cmd==='check'||cmd==='study')options.brief={type:'boolean'};
  let positionals,values,tokens;
  try { ({positionals,values,tokens}=parseArgs({args:rest,options,allowPositionals:true,tokens:true})); }
  catch(e){ throw new InputError('ARGS',e.message); }
  guard(!(values.json&&values.brief),'ARGS','--brief 和 --json 请选择一种输出方式。');
  const names=tokens.filter(t=>t.kind==='option').map(t=>t.name);
  guard(names.length===new Set(names).size&&Object.values(values).every(Boolean),'ARGS','参数不能重复或留空。');
  if(cmd==='locate'){
    guard(positionals.length===1,'ARGS','定位时请提供一份完整 JSON 报告。');
    const {locate}=await import('./src/locate.mjs');
    return locate(positionals[0],values);
  }
  if(cmd==='ask')guard(values.runner&&values.model&&values.question,'ARGS','问答需要 --question、--runner 和 --model。');
  if(cmd==='study')guard(values.parameter&&values.values,'ARGS','请指定 --parameter 和 --values。');
  guard(positionals.length>0&&positionals.length<=(cmd==='inspect'?1:2),'ARGS','工程路径数量有误。请运行 node cli.mjs --help。');
  const result=cmd==='inspect'?inspect(positionals[0],values):await check(positionals,values,cmd==='ask',onInference);
  if(values.out)result.text+='\n输出目录  '+resolve(values.out);
  return result;
}

async function main(args){
  const brief=args.includes('--brief'),json=brief||args.includes('--json');
  try {
    const r=await execute(args);
    console.log(json?JSON.stringify(r.data):r.text);
    process.exitCode=r.code;
  } catch(error) {
    const details={code:error.code||'INTERNAL',message:error.message,details:error.details??{}};
    if(json)console.error(JSON.stringify(brief?errorBrief(details.code):{error:details}));
    else console.error('['+details.code+'] '+details.message);
    process.exitCode=error instanceof InputError||error.syscall?2:1;
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));
