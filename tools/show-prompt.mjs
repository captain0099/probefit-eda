// Inspect only the fixed public cases. Never load weights or print board content.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execute } from '../cli.mjs';
import { questionPrompt } from '../src/question.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const suite=JSON.parse(readFileSync(join(root,'examples/questions.json'),'utf8'));

export async function preview(id){
  const q=suite.cases.find(q=>q.id===id);
  if(!q)throw Error('node tools/show-prompt.mjs Q01 … Q08');
  const args=['check',join(root,suite.project),'--from',suite.from,'--to',q.to,
    '--plan',join(root,suite.plan),'--brief',...(q.pin?['--pin',q.pin]:[])];
  try{await execute(args);}catch(e){
    if(q.error&&e.code===q.error)return {id,error:e.code,modelCalls:0};
    throw e;
  }
  const prompt=questionPrompt(q.question);
  return {id,prompt,sha256:createHash('sha256').update(prompt).digest('hex')};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const item=await preview(process.argv[2]);
  if(item.error)console.log(item.id,item.error,'停止复核。模型调用次数',item.modelCalls);
  else console.log(item.id,'提示词 SHA-256',item.sha256,'\n\n'+item.prompt);
}
