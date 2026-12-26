const $=id=>document.getElementById(id);
const all=(query,root=document)=>[...root.querySelectorAll(query)];
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fixed=(v,n=4)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-n)?0:v).toFixed(n):'—';
const concise=(v,n=4)=>Number.isFinite(v)?String(Number(v.toFixed(n))):'—';
const signed=(v,n=4)=>Number.isFinite(v)?(v>=.5*10**(-n)?'+':'')+fixed(v,n):'—';
const pos=p=>p?fixed(p.x)+', '+fixed(p.y):'—';
const numberOr=(value,min=0,limit=1000)=>{
  const n=Number(value);
  if(!String(value).trim()||!Number.isFinite(n)||n<min||n>limit)throw new Error('请输入 '+min+' 至 '+limit+' 之间的数。');
  return n;
};
const sideNames={top:'顶面',bottom:'底面',both:'多层'};
const icons={
  chart:'<path d="M3 4v17h18M7 16v-5m5 5V6m5 10V9"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.9 2.9 0 1 1 4.4 2.5c-1.1.7-1.6 1-1.6 2.4m0 3h.01"/>',
  folder:'<path d="M3 19V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v2M3 19l2.4-8H22l-2.5 8Z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  boards:'<rect x="3" y="3" width="15" height="15" rx="2"/><path d="M7 21h12a2 2 0 0 0 2-2V7M6.6 7H7m7 0h.4m-7.8 7H7m7 0h.4"/><rect x="9" y="9" width="3" height="3" rx=".4"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',
  reset:'<path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 .8 6"/>',
  sliders:'<path d="M3 7h9m5 0h4M3 17h4m5 0h9"/><circle cx="14.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
  search:'<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>',
  expand:'<path d="M9 3H3v6m18 0V3h-6M3 15v6h6m6 0h6v-6"/>',
  shrink:'<path d="M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"/>',
  plus:'<path d="M5 12h14m-7-7v14"/>',minus:'<path d="M5 12h14"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',
  crosshair:'<circle cx="12" cy="12" r="7"/><path d="M2 12h6m8 0h6M12 2v6m0 8v6"/>',
  arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  alert:'<path d="M10.6 4a1.6 1.6 0 0 1 2.8 0l8.1 14a1.6 1.6 0 0 1-1.4 2.4H3.9A1.6 1.6 0 0 1 2.5 18ZM12 9v4m0 3.2h.01"/>',
  file:'<path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8m-8 4h8"/>',
  play:'<path d="M7 4v16l13-8Z"/>',eye:'<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  print:'<path d="M6 9V3h12v6M6 17H3V9h18v8h-3"/><path d="M6 14h12v7H6Zm11-2h.5"/>',
  circle:'<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M12 11v5"/>'
};
const icon=name=>'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const option=(value,label,active=false)=>'<option value="'+esc(value)+'"'+(active?' selected':'')+'>'+esc(label)+'</option>';
const act=(key,label,style='secondary',i='')=>'<button class="'+style+'" data-do="'+key+'">'+(i?icon(i):'')+esc(label)+'</button>';
const kv=(key,val,cl='')=>'<div class="kv '+cl+'"><span>'+esc(key)+'</span><b>'+esc(val)+'</b></div>';
const field=(id,label,v,placeholder='')=>'<label class="field">'+esc(label)+'<input id="'+id+'" autocomplete="off" placeholder="'+esc(placeholder)+'" value="'+esc(v)+'"></label>';
const inputNumber=(id,label,v,placeholder='')=>field(id,label,v,placeholder).replace('<input ','<input type="number" min="0" max="1000" step="any" ');
const badge=(label,c)=>'<span class="badge '+c+'">'+esc(label)+'</span>';
const modeLabel={keep:'原位保留',common:'移后共用',new:'仅适用新版',none:'无建议'};
const theme={keep:'#62dfbb',common:'#bfed6a',new:'#ffbb6b',none:'#ff847a'};
const mode=r=>r.action?.mode??'none';
const tone=r=>r.status==='KEEP'?'keep':['WRONG_NET','BRIDGE','CONFLICT','REVIEW'].includes(r.status)?'none':'new';
function modal(title,html,wide=false){
  $('dialog').classList.remove('picking');
  $('dialog').classList.toggle('wide',wide);
  $('dialog-title').textContent=title;
  $('dialog-body').innerHTML=html+'<div class="error-text" id="form-error" role="alert"></div>';
  $('dialog').showModal();
  $('dialog-body').scrollTop=0;
}
function closeModal(){$('dialog').close();}
let noticeHandle;
function notify(message){
  clearTimeout(noticeHandle);$('toast').textContent=message;$('toast').hidden=false;
  noticeHandle=setTimeout(()=>{$('toast').hidden=true;},4000);
}
function failDialog(e){
  const out=$('form-error');
  if(!$('dialog').open||!out)return notify(e.message);
  out.textContent=(e.code?'['+e.code+'] ':'')+e.message;
  out.scrollIntoView({block:'nearest'});
}
function download(name,data,type='text/plain'){
  const url=URL.createObjectURL(new Blob([data],{type:type+';charset=utf-8'}));
  const node=document.createElement('a');
  node.href=url;node.download=name;document.body.append(node);node.click();node.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const slug=name=>String(name).replace(/[^\p{L}\p{N}_-]/gu,'-').slice(0,42);
function boardLabel(b,other){
  // Standalone PCB copies can keep their source title and UUID after a rename.
  const stem=String(b.filename||'').split(/[\\/]/).at(-1).replace(/\.epcb2$/i,'');
  const name=stem&&!/^[a-f0-9-]{16,}$/i.test(stem)?stem:b.title;
  if(!b.sha256||!other||b.title!==other.title&&b.uuid!==other.uuid&&b.filename!==other.filename)return name;
  return String(name).slice(0,10)+' · '+b.sha256.slice(0,8);
}
function fileProof(a,b){
  return '<details class="file-proof"><summary>核对两份 PCB 源文件</summary>'+
    [a,b].map((board,i)=>'<h3>'+(i?'B':'A')+' · '+esc(board.filename)+'</h3>'+
      kv('板图标题',board.title)+kv('PCB 标识',board.uuid)+kv('SHA-256',board.sha256||'当前浏览器无法计算')).join('')+
    '<p>按读取的原始字节计算，重新保存和换行符变化也可能改变校验值。未比较整份工程的其他文件。</p></details>';
}
async function readLocal(file,limit=PF.eda.MAX_FILE,identity=null) {
  if(!file||file.size>limit)throw new Error('文件缺失或超过 '+limit/1048576+' MiB 上限。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(identity&&globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    identity.sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  }
  const type=bytes[0]===255&&bytes[1]===254?'utf-16le':'utf-8';
  return new TextDecoder(type,{fatal:true}).decode(bytes);
}

// When the map and inspector are stacked, show the decision beside the
// selected probe. Only explicit navigation should move the page on a tap.
function compactPin(row){
  const bar=$('pin-strip');
  if(!row){
    bar.innerHTML='没有符合条件的针位　·　清除筛选 '+icon('arrow');
    bar.dataset.do='clear';return;
  }
  const actual=row.nets.filter(Boolean).join(' / ');
  const net=actual&&actual!==row.net?'预期 '+row.net+' · 原位 '+actual:
    row.net+' · '+sideNames[row.side];
  const p=row.action;
  const proposal=p&&p.mode!=='keep'?'　建议 '+p.target:'';
  bar.dataset.do='quickDetail';
  bar.innerHTML='<i class="dot bg-'+mode(row)+'"></i>'+
    '<span class="quick-line"><b>'+esc(row.id)+'　'+esc(PF.contacts.statusNames[row.status])+' · '+modeLabel[mode(row)]+'</b>'+
    '<span>'+esc(net+proposal)+'</span></span>'+
    '<span class="quick-more">详情 '+icon('chevron')+'</span>';
}
