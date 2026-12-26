// Optional, local-only classifier. It sees a single line of user text and
// a fixed glossary. Never put paths, board records or verdicts in its prompt.
import { execFile } from 'node:child_process';
import { openSync, readSync, closeSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { guard, InputError } from './registration.mjs';
import { statusNames, modeNames } from './contacts.mjs';

const call=promisify(execFile);
export const choices=Object.freeze({A:'unchanged',B:'dual',C:'coverage',D:'clarify'});
const labels=Object.freeze({unchanged:'旧针原位复用',dual:'两版共用一套针位',
  coverage:'仅新版覆盖',clarify:'需要澄清'});

export const wording=Object.freeze({A:'不调整',B:'两种都测',C:'只测新版',D:'其他'});
const glossary={
  A:'已有针床原样沿用，不能挪动，保持原位置，直接测试。',
  B:'要照顾两个版本，都要测，调整一次后兼容新旧两版，交替共用。',
  C:'只要求新板能测全。允许重新安排探针，旧版不再生产，也无需兼容旧板。',
  D:'没讲清楚，或询问制造、费用、物流、交货时间等其他问题。'
};
const examples=[
  ['A','能否不动任何探针直接换板？'],
  ['D','帮我联络厂家报价。'],
  ['C','旧板以后不用测了，改一下针床能把新板测全吗？'],
  ['B','两种版本都要测，想用一套针床兼容它们。'],
  ['C','调一下针位，只需要新版测试全覆盖。'],
  ['A','现有探针的位置全部锁死，可以沿用吗？'],
  ['B','我要混测，调整后还得能测旧板。'],
  ['D','这块板怎么样？'],
  ['A','一个位置也不要改，我能原样接着用吗？'],
  ['C','只看新板，换位置没有关系。'],
  ['D','请确认价格和排产时间，可以寄到苏州吗？'],
  ['B','改完后能否轮流测两个版号的板子？'],
  ['D','想让程序帮我画一块电路板。'],
  ['B','新旧产品都得上同一条线，找一套通用针位。'],
  ['C','老版本不用管，我能改针以满足新款吗？'],
  ['A','无法改动旧针床，现状能用吗？'],
  ['C','以前的板子已经淘汰，新款可以改动针的位置，能不能覆盖？'],
  ['B','换来换去太麻烦，能共用同一副夹具来测两版板吗？'],
  ['D','这家店质量如何，单价是多少？'],
  ['A','现有探针都保留，原封不动测可以吗？']
];

export function questionPrompt(question){
  guard(typeof question==='string'&&question.trim().length>0&&question.length<=240&&
    !/[\u0000-\u001f\u007f\u2028\u2029]/.test(question),'QUESTION','请提供一行 1 到 240 字的复核问题。');
  return [
    '下面每条关于针床的问题都有一个意图。阅读问题，在四个选项中找出最合适的意图。',
    ...Object.entries(glossary).map(([key,msg])=>wording[key]+'：'+msg),'',
    ...examples.map(([key,q])=>'问：'+q+'\n意图：'+wording[key]),
    '问：'+question.trim()+'\n意图：'
  ].join('\n');
}

export function parseAnswer(stdout){
  // llama-completion b13721 adds a literal EOS marker on the final line.
  const answer=String(stdout).trim().replace(/\s*\[end of text\]$/,'');
  const choice=Object.keys(wording).find(k=>wording[k]===answer);
  guard(choice,'MODEL_RESPONSE','模型未返回单一复核选项，已停止问答。可改用 check 明确核对。');
  return {choice,mode:choices[choice],answer};
}

export function decodeChoice(text){
  const label=typeof text==='string'?text.trim():'';
  guard(Object.hasOwn(choices,label),'MODEL_RESPONSE','本地模型没有返回单个选项，已停止问答。可改用 check 明确核对。');
  return choices[label];
}

function filePath(path,type){
  guard(typeof path==='string'&&path.trim()&&!/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(path)&&
    !/[\x00-\x1f]/.test(path),'MODEL_FILE','请提供本机推理程序和本地 GGUF 文件路径。');
  const file=resolve(path);
  let ok=false;
  try{ok=statSync(file).isFile();}catch{}
  guard(ok,'MODEL_FILE','未找到指定的本机'+type+'文件。');
  return file;
}
export function modelFiles(runner,model){
  const bin=filePath(runner,'推理程序'),weights=filePath(model,'模型');
  guard(/^llama-completion(?:\.exe)?$/i.test(basename(bin))&&/\.gguf$/i.test(weights),
    'MODEL_FILE','请使用 llama.cpp 的 llama-completion 和本地 .gguf 权重。');
  let fd,valid=false;
  try{
    fd=openSync(weights,'r');
    const bytes=Buffer.alloc(4);
    if(readSync(fd,bytes,0,4,0)===4)valid=bytes.equals(Buffer.from('GGUF'));
  }catch{}finally{if(fd!==undefined)closeSync(fd);}
  guard(valid,'MODEL_FILE','文件头不符合 GGUF 格式。');
  return {bin,weights};
}

export function inferenceArgs(weights,prompt){
  return ['--offline','--model',weights,'--no-conversation','--no-warmup',
    '--no-display-prompt','--no-perf','--simple-io','--color','off',
    '--no-escape','--ctx-size','2048','-ngl','0','-t','4','-tb','4','--seed','42',
    '--temp','0','-n','12','--grammar','root ::= '+Object.values(wording).map(s=>JSON.stringify(s)).join(' | '),
    '--prompt',prompt];
}

export async function classifyQuestion(question,runner,model,onInference){
  const prompt=questionPrompt(question),{bin,weights}=modelFiles(runner,model);
  // Do not inherit provider keys, global model flags, shell options or a
  // caller's search directories. The runtime is an explicitly chosen file.
  const env={};
  for(const key of ['SystemRoot','WINDIR','TEMP','TMP','LANG','LC_ALL'])
    if(process.env[key])env[key]=process.env[key];
  let result;
  const args=inferenceArgs(weights,prompt);
  onInference?.(prompt);
  try{
    result=await call(bin,args,{
      cwd:dirname(bin),env,windowsHide:true,shell:false,encoding:'utf8',
      timeout:120000,killSignal:'SIGKILL',maxBuffer:128*1024
    });
  }catch{
    throw new InputError('MODEL_RUN','本地模型未正常完成推理，请确认版本、文件、内存和运行时间。');
  }
  return parseAnswer(result.stdout);
}

// The same WRONG_NET can require rework for one question, block mixed
// production for another, yet have a valid new-only landing. Count only
// the unresolved rows under the selected criterion, keeping all three
// independent outcomes visible. No command is executed from model output.
export function focusFacts(mode,rows,brief){
  if(mode==='clarify')return null;
  const qualifies=action=>mode==='unchanged'?action?.mode==='keep':
    mode==='dual'?action?.mode==='keep'||action?.mode==='common':!!action;
  const missing=rows.filter(r=>!qualifies(r.action));
  const reasons={};
  for(const r of missing)reasons[r.status]=(reasons[r.status]??0)+1;
  const pin=brief.pin;
  return {unresolved:missing.length,originalStatuses:reasons,
    ...(pin?{pinHasLanding:qualifies(pin.action)}:{}),
    requiresCsvReview:mode==='dual'&&!missing.length&&!brief.verification.ok};
}

export function explainChoice(brief,selection,rows){
  const {summary:s,verification}=brief;
  const {mode,choice}=selection;
  guard(decodeChoice(choice)===mode,'MODEL_RESPONSE','模型选项不一致。');
  const checks={
    unchanged:{pass:s.unchanged,count:s.modes.keep},
    dual:{pass:verification.ok,count:s.dualUse},
    coverage:{pass:s.covered===s.total,count:s.covered}
  };
  const selected=checks[mode]??{pass:null,count:null};
  const focus=focusFacts(mode,rows,brief);
  guard(!focus||focus.unresolved===s.total-selected.count,'QUESTION_COUNT','复核统计不一致。');
  const result={kind:'question',focus,version:brief.version,answer:selection.answer,choice,mode,interpretation:labels[mode],
    ...selected,total:s.total,checks,verification,summary:s,cautions:brief.cautions,
    contention:brief.contention,...(brief.pin?{pin:brief.pin}:{})};
  const lines=[
    mode==='clarify'?'问题超出复核范围或条件不清。请明确是原位沿用、混测两版，还是只测新版。':
      '模型把问题理解为「'+labels[mode]+'」。按此条件，'+(selected.pass?'通过':'未通过')+'。',
    ...Object.entries(checks).map(([name,item])=>
      (mode===name?'→ ':'  ')+labels[name]+'  '+item.count+'/'+s.total+'  '+(item.pass?'通过':'未通过')),
    '共针表回读  '+(verification.ok?'通过':'未通过或不具备导出条件')
  ];
  if(focus){
    const m=s.modes;
    if(focus.unresolved)lines.push('按此口径缺 '+focus.unresolved+' 根。对应原位判定为 '+
      Object.entries(focus.originalStatuses).map(([k,n])=>statusNames[k]+' '+n).join('、')+'。');
    if(focus.requiresCsvReview)lines.push('逐针均有提议，但整套坐标未通过回读，不能交付共针表。');
    if(mode==='unchanged'&&focus.unresolved&&checks.dual.pass)
      lines.push('若允许改针，另有 '+m.common+' 根可移到双版共用位置。不能按原针不动验收。');
    if(mode==='dual')lines.push('保留 '+m.keep+' 根，移后共用 '+m.common+
      ' 根。仅适用新版的 '+m.new+' 根不能计入混测。');
    if(mode==='coverage')lines.push('新版的 '+s.covered+' 个落点中，有 '+m.new+' 个只适用新版。');
    if(focus.unresolved&&brief.contention.shortfall&&mode!=='unchanged')
      lines.push('当前有候选的针至少还缺 '+brief.contention.shortfall+' 个独立目标。');
  }
  if(brief.pin){
    const p=brief.pin;
    lines.push(p.id+'  预期 '+p.expectedNet+'  原位网络 '+(p.centerNets.join(' / ')||'未确认'),p.detail);
    if(focus)lines.push('单针  '+modeNames[p.action?.mode??'none']+
      (p.action?' → '+p.action.target:'')+'  '+(focus.pinHasLanding?'符合所选落点要求':'不符合所选落点要求'));
    if(p.note)lines.push(p.note);
  }
  if(brief.cautions.allocationCapped)lines.push('针距搜索受限，可能还有其他方案。');
  if(brief.cautions.nearLimit)lines.push('有 '+brief.cautions.nearLimit+' 根临界针位，请核对余量。');
  if(brief.cautions.boardWarnings)lines.push('输入存在提示，请运行 check 阅读完整说明。');
  lines.push('模型可能误解问法。只读问答不作为放行条件，请核对上面的三种结果。仍需实物验证。');
  return {code:0,data:result,text:lines.join('\n')};
}
