import { MIL } from './eda.mjs';
import { guard } from './registration.mjs';

// RFC 4180 quoted cells, LF or CRLF, and the editor's optional tab separation.
export function table(text) {
  guard(typeof text==='string' && text.length<=4*1024*1024,'CSV_SIZE','针表超过 4 MiB。');
  const input=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const sep=input.split('\n',1)[0].includes('\t')?'\t':',';
  const rows=[];
  let cell='',row=[],quote=false,closed=false;
  for(let i=0;i<=input.length;i++){
    const c=input[i]??'\n';
    if(quote){
      if(c!=='"')cell+=c;
      else if(input[i+1]==='"'){cell+='"';i++;}
      else {quote=false;closed=true;}
      continue;
    }
    if(c===sep||c==='\n'){
      row.push(cell);cell='';closed=false;
      if(c==='\n'){
        if(row.some(v=>v.trim()))rows.push(row);
        row=[];
      }
    } else if(c==='"'&&!cell&&!closed)quote=true;
    else {
      guard(!closed&&c!=='"','CSV_QUOTES','引号格式有误，请检查双引号与列分隔符。');
      cell+=c;
    }
  }
  guard(!quote,'CSV_QUOTES','存在未闭合的引号。');
  guard(rows.length>1,'CSV_EMPTY','针表只有表头或没有数据。');
  const headers=rows.shift().map(x=>x.trim().toLowerCase());
  guard(new Set(headers).size===headers.length&&headers.every(Boolean),'CSV_HEADER','表头有空列或重复列。');
  return rows.map((r,i)=>{
    guard(r.length===headers.length,'CSV_COLUMNS','针表第 '+(i+2)+' 行列数不对。');
    return Object.fromEntries(headers.map((h,j)=>[h,r[j].trim()]));
  });
}

function numeric(s, unit, field) {
  const m=String(s).match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(mm|mil)?$/i);
  const u=m?.[2]?.toLowerCase()||unit;
  guard(m && u && (!unit||u===unit) && Number.isFinite(Number(m[1])),'CSV_UNIT',
    field+' 的数值或单位无效。嘉立创原表须含 mil 或 mm，x_mm / y_mm 列只接受毫米。');
  const n=Number(m[1])*(u==='mil'?MIL:1);
  guard(Math.abs(n)<=1e6,'CSV_RANGE',field+' 的坐标超出范围。');
  return n;
}

const formula=/^[\s\u0000-\u001f]*[=+\-@]/;
const clean=s=>s?.startsWith("'") && (formula.test(s.slice(1))||s[1]==="'") ? s.slice(1) : s;
export function parseProbes(text) {
  const rows=table(text),keys=Object.keys(rows[0]);
  const native=['number','net','center x','center y','layer'].every(k=>keys.includes(k));
  const flat=['id','net','x_mm','y_mm','side'].every(k=>keys.includes(k));
  guard(native!==flat,'CSV_SCHEMA','请使用嘉立创英文测试点 CSV 或 id,net,x_mm,y_mm,side[,radius_mm,pad]。');
  const seen=new Set();
  return rows.map((row,i)=>{
    const id=clean(native?row.number:row.id), net=clean(row.net);
    const side=String(native?row.layer:row.side).toLowerCase();
    guard(id&&net&&!seen.has(id),'CSV_ID','第 '+(i+2)+' 行针号重复、为空或缺少网络名。',{id});
    seen.add(id);
    guard(['top','bottom'].includes(side),'CSV_SIDE',id+' 的探测面应为 top 或 bottom。');
    const x=numeric(native?row['center x']:row.x_mm,native?null:'mm',id+' X');
    const y=numeric(native?row['center y']:row.y_mm,native?null:'mm',id+' Y');
    const radius=row.radius_mm?numeric(row.radius_mm,'mm',id+' radius'):undefined;
    guard(radius===undefined||radius>0,'CSV_RADIUS',id+' 的针尖半径须为正数。');
    return {id,net,x,y,side,radius,pad:native?id:(clean(row.pad)||null)};
  });
}

function safeCell(value){
  let s=String(value??'');
  if(typeof value==='string'&&(formula.test(s)||s.startsWith("'")))s="'"+s;
  return /[,"\r\n\t]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}
export function csv(rows){
  return '\uFEFF'+rows.map(row=>row.map(safeCell).join(',')).join('\r\n')+'\r\n';
}

export function mm6(n){
  return Number.isFinite(n)?Number(n.toFixed(6)):'';
}

export function probeCSV(probes){
  return csv([['id','net','x_mm','y_mm','side','radius_mm','pad'],
    ...probes.map(p=>[p.id,p.net,mm6(p.x),mm6(p.y),p.side,mm6(p.radius),p.pad||''])]);
}
