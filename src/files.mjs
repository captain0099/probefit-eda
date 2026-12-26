import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, statSync, existsSync, lstatSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { parseBoard, MAX_FILE, projectMembers, checkMembership } from './eda.mjs';
import { guard } from './registration.mjs';

export function textFile(input,limit=MAX_FILE,identity=null) {
  const s=statSync(input);
  guard(s.isFile()&&s.size<=limit,'FILE_SIZE','输入不是常规文件或超过大小限制。');
  const data=readFileSync(input);
  const after=statSync(input);
  guard(s.mtimeMs===after.mtimeMs && s.size===data.length && s.size===after.size,
    'FILE_BUSY','工程在读取期间发生了变化，请等待保存完成后重试。');
  // Hash the very bytes parsed, including a BOM or any CRLFs. Do not
  // reopen the file: the editor might have saved it in the meantime.
  if(identity)identity.sha256=createHash('sha256').update(data).digest('hex');
  const encoding=data[0]===255&&data[1]===254?'utf-16le':'utf-8';
  try {return new TextDecoder(encoding,{fatal:true}).decode(data);}
  catch {guard(false,'FILE_ENCODING','文件编码错误，请使用 UTF-8 或 UTF-16LE（带 BOM）。');}
}

export function loadJSON(path,limit=4*1024*1024){
  const s=textFile(path,limit);
  try{return JSON.parse(s);}catch{guard(false,'JSON','无法解析 '+basename(path)+'，请检查 JSON 标点和引号。');}
}

function names(dir,suffix) {
  return readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&e.name.toLowerCase().endsWith(suffix))
    .map(e=>e.name).sort();
}

export function findPCB(input, selection) {
  guard(input && existsSync(input),'FILE_MISSING','找不到输入文件或工程目录。');
  let path=realpathSync(input);
  if(statSync(path).isDirectory()) {
    const projects=names(path,'.eprj3');
    guard(projects.length===1,'PROJECT_COUNT','每个输入目录只能包含一个 .eprj3 索引，也可直接传入具体文件。',{projects});
    path=join(path,projects[0]);
  }
  const ext=extname(path).toLowerCase();
  if(ext==='.epcb2'){
    guard(!selection||basename(path)===selection||basename(path,extname(path))===selection,
      'PCB_CHOICE','指定的 PCB 名称与文件名不匹配。');
    return {path,project:null};
  }
  guard(ext==='.eprj3','FILE_TYPE','请使用 .eprj3 文件夹工程或 .epcb2 文件。');
  const manifest=loadJSON(path);
  const members=projectMembers(manifest);
  const dir=join(dirname(path),'pcb');
  guard(existsSync(dir)&&lstatSync(dir).isDirectory()&&!lstatSync(dir).isSymbolicLink(),
    'PCB_FOLDER','找不到同级 pcb 目录，请完整复制工程文件夹。');
  const files=names(dir,'.epcb2');
  const matched=selection?files.filter(f=>f===selection||f.slice(0,-6)===selection):files;
  guard(matched.length===1,'PCB_CHOICE','请明确选择一张 PCB。可选文件 '+(files.join('、')||'无'),{files});
  return {path:join(dir,matched[0]),project:basename(path),members};
}

export function loadBoard(input, selection){
  const {path,project,members}=findPCB(input,selection);
  const identity={};
  const pcb=parseBoard(textFile(path,MAX_FILE,identity),basename(path));
  pcb.sha256=identity.sha256;
  return checkMembership(pcb,members,project);
}
