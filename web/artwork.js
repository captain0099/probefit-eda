// Manufacturing data lives in this dialog. It does not alter the selected
// design, fixture, exportable HTML report or aggregate trial brief.
const artMm=v=>Number.isFinite(v)?concise(v,8)+' mm':'未核定';
const artMicro=v=>Number.isFinite(v)?concise(v*1000,4)+' μm':'未核定';
const artPill=(attr,i,word,active)=>'<button class="secondary" '+attr+'="'+i+'" aria-pressed="'+active+'">'+esc(word)+'</button>';

function artPlot(data,radius,zoom){
  if(!data.mask||!data.copper)return '<div class="art-empty">缺少唯一的焊盘或开窗，无法绘制对照。</div>';
  const {point,needMm,copper,mask}=data;
  const range=f=>f.r+Math.max(...f.core.map(p=>Math.hypot(p.x,p.y)))+Math.hypot(f.x-point.x,f.y-point.y);
  const k=zoom?262:90/Math.max(needMm,range(mask),range(copper));
  const X=x=>Number(((x-point.x)*k+(zoom?224:200)).toFixed(5));
  const Y=y=>Number((110-(y-point.y)*k).toFixed(5));
  const disk=(p,r,attrs)=>'<circle cx="'+X(p.x)+'" cy="'+Y(p.y)+'" r="'+(k*r)+'" '+attrs+'/>';
  const shape=(s,color)=>{
    const core=s.core.map(p=>({x:p.x+s.x,y:p.y+s.y}));
    if(core.length===1)return disk(core[0],s.r,'fill="'+color+'"');
    const coords=core.map(p=>X(p.x)+','+Y(p.y)).join(' ');
    return '<'+(core.length===2?'polyline':'polygon')+' points="'+coords+'" fill="'+color+'" stroke="'+color+
      '" stroke-width="'+(2*k*s.r)+'" stroke-linecap="round" stroke-linejoin="round"/>';
  };
  const paint=(name,body)=>'<mask id="art-'+name+'" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="220">'+body+'</mask>';
  const area=(id,body)=>'<g mask="url(#art-'+id+')">'+body+'</g>';
  const span=[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100].filter(value=>value*k<=62).at(-1);
  const x=X(point.x),y=Y(point.y),bad=data.marginMm<0;
  const scale=span?'<path d="M18 183v7h'+(k*span)+'v-7" stroke="#cbe6d9" fill="none" stroke-width="1.4"/>'+
    '<text x="17" y="209" fill="#cbe6d9" font-size="14">'+span+' mm</text>':'';
  const rim=(element,color)=>shape({...element,r:element.r+1.35/k},color);
  return '<div class="art-view"><svg viewBox="0 0 400 220" role="img" aria-label="'+
    esc(sideNames[data.side]+'，探测位置 '+pos(point)+'，最小余量 '+artMm(data.marginMm))+'">'+
    '<defs><pattern id="art-dots" width="16" height="16" patternUnits="userSpaceOnUse">'+
    '<circle cx="8" cy="8" r=".8" fill="#44836c"/></pattern>'+
    paint('copper',shape(copper,'white'))+paint('opening',shape(mask,'white'))+
    paint('out','<rect width="400" height="220" fill="white"/>'+area('copper',shape(mask,'black')))+'</defs>'+
    '<rect width="400" height="220" fill="#0b3931"/><rect width="400" height="220" fill="url(#art-dots)" opacity=".72"/>'+
    rim(mask,'#53deb4')+shape(mask,'#11312b')+rim(copper,'#ffd583')+shape(copper,'#47745c')+
    area('opening',shape(copper,'#c17e42'))+
    '<path stroke="#f1ffe7" opacity=".5" stroke-dasharray="3 5" d="M0 '+y+'H400 M'+x+' 0V220"/>'+
    disk(point,needMm,'fill="#c2eeff" fill-opacity=".25" stroke="white" stroke-width="1.7" stroke-dasharray="5 4"')+
    (bad?area('out',disk(point,needMm,'fill="#fb4431" stroke="#ff4028" stroke-width="2.4"')):'')+
    disk(point,radius,'fill="#172d32" fill-opacity=".85" stroke="#f6fff7" stroke-width="1.4"')+
    '<path d="M'+(x-7)+' '+y+'h14M'+x+' '+(y-7)+'v14" stroke="#fff" stroke-width="2"/>'+
    '<text x="17" y="25" font-size="14" fill="#dbf9ea">'+sideNames[data.side]+(zoom?' · 局部':' · 俯视')+'</text>'+scale+'</svg>'+
    '<div class="art-key"><span>裸铜</span><span>阻焊</span><span>针尖</span><span>含公差</span></div></div>';
}

// This section is limited to TP01 on the three round, collinear coupons.
// It is an expanded view along the X axis, derived from the selected data.
function artSection(d){
  const left=d.point.x-d.needMm,start=d.mask.x-d.mask.r,cu=d.copper.x-d.copper.r;
  const lo=Math.min(left,start,cu)-.028,hi=Math.max(left,start,cu)+.028;
  const x=n=>22+(n-lo)/(hi-lo)*316;
  const a=x(start),b=x(left),c=x(cu),edge=Math.max(a,c);
  const color=b<edge?'#bd3421':'#086858';
  return '<div class="art-section"><div><b>沿 X 放大左边缘</b><strong>'+artMicro(d.marginMm)+'</strong></div>'+
    '<svg viewBox="0 0 360 98" role="img" aria-label="'+esc('铜起点 '+artMm(cu)+'，开窗起点 '+artMm(start)+'，所需左界 '+artMm(left))+'">'+
    '<g font-size="13" fill="#456058"><text x="2" y="16">铜</text><text x="2" y="42">窗</text><text x="2" y="68">针</text></g>'+
    [c,a,b].map((p,i)=>'<rect x="'+p+'" y="'+(5+i*26)+'" width="'+(344-p)+'" height="13" rx="2" fill="'+['#ce9258','#278469','#36576a'][i]+'"/>').join('')+
    '<path d="M'+edge+' 0V87H'+b+'V54" fill="none" stroke="'+color+'" stroke-width="1.6" stroke-dasharray="3 2"/>'+
    '<path d="M'+edge+' 81v10m0 -5H'+b+'m0 -5v10" stroke="'+color+'" stroke-width="2"/>'+
    (b<edge?'<rect x="'+b+'" y="57" width="'+(edge-b)+'" height="13" fill="#dc513d"/>':'')+'</svg>'+
    '<div><span>可接触起点 '+concise(Math.max(cu,start))+'</span><span>所需左界 '+concise(left)+' mm</span></div></div>';
}

function artParts(record,row,side,lab){
  const d=row[side],issue=d.issues.map(i=>i.detail).join('');
  const detail=lab&&side==='next'&&row.id==='TP01';
  const line=(what,v,color='')=>'<div class="art-val '+color+'"><span>'+esc(what)+'</span><b>'+esc(v)+'</b></div>';
  const number=f=>f?line(f===d.copper?'铜面余量':'开窗余量',artMm(f.marginMm),f.marginMm<0?'bad':''):'';
  const flashLine=(name,f,file)=>f?kv(name,file+' 第 '+f.line+' 行 · '+f.d+' 定义在第 '+f.definition+' 行'):kv(name,'未找到唯一闪绘');
  const bottom=d.side==='bottom';
  const fly=d.fly;
  const role=side==='old'?'旧板':'新版';
  const evidence=record.artwork[side];
  const members=evidence.members??{};
  const resolved=detail&&d.mask&&d.copper;
  return '<div class="art-pair">'+artPlot(d,row.radius,detail)+'<div class="art-details">'+
    '<div class="art-net"><b>'+esc(row.id)+'</b><span>'+esc(d.net)+' · '+role+' '+sideNames[d.side]+'</span></div>'+
    line('针心 X / Y',concise(d.point.x,6)+' / '+concise(d.point.y,6)+' mm')+
    line('所需半径',artMm(d.needMm))+
    (d.mask?.kind==='C'?line('导出开窗直径',artMm(d.mask.r*2)):'')+
    number(d.copper)+number(d.mask)+'</div></div>'+
    (resolved?artSection(d):'')+
    (issue&&!detail?'<p class="art-alert">'+esc(issue)+'</p>':'')+
    '<details class="file-proof"><summary>核对原始文件与行号</summary>'+
    kv('对应板图',record[side].file+' · '+d.pad+' · 第 '+d.line+' 行')+
    kv('板图 SHA-256',record[side].sha256||'当前浏览器无法计算')+
    kv('板图阻焊扩展',artMm(d.expansionMm))+
    (issue?kv('差异',issue):'')+
    flashLine('铜焊盘',d.copper,bottom?'GBL':'GTL')+flashLine('阻焊开窗',d.mask,bottom?'GBS':'GTS')+
    kv('飞针记录',fly?'#'+fly.id+' · '+fly.name+' / '+fly.net:'未找到唯一记录')+
    kv('探测范围','针尖 '+artMm(row.radius)+' + 公差 '+artMm(record.config.toleranceMm)+(side==='next'?' + 最大残差 '+artMm(record.fitMaxMm):''))+
    kv('飞针表',evidence.flyRows+' 条 · TP 类型 '+evidence.testPoints+' 条')+
    (record.originalFile?kv('原始针表',record.originalFile.file)+kv('原表 SHA-256',record.originalFile.sha256||'当前浏览器无法计算'):'')+
    '<p>下列校验值对应'+role+'的五个制板文件。探测范围需同时落在铜焊盘和开窗内。只核对指定焊盘，不含钻带、网络连通性和实际工差。</p>'+
    PF.gerber.artworkFiles.map(file=>kv(file.split('.').at(-1)==='json'?'飞针表':file.split('.').at(-1),members[file]||'未计算')).join('')+
    '</details>';
}

function showArtRecord(host,record,lab){
  const rows=record.rows.slice().sort((a,b)=>Number(a.ok)-Number(b.ok));
  const first=rows[0];
  const p=first.next;
  const state=record.ok?'通过指定点核对':'指定点有差异';
  const title=!lab?state:!p.ok?'TP01 探测范围越界 '+artMicro(-p.mask.marginMm):
    lab.corrected&&lab.index===1?'右移 '+artMicro(p.point.x-lab.originalX)+'，两版都有余量':'原共针位置仍可用';
  const note=!lab?'已按原始任务重新生成完整共针表并回读。':
    lab.index===0?'开窗大于铜焊盘，可接触范围由铜面决定。':
    lab.corrected?'旧板和新版各剩 '+artMicro(Math.min(first.old.marginMm,p.marginMm))+'。试算不会替换主页面的针表。':
    '针表里的坐标和网络都没变。试试按新版板图重算。';
  host.innerHTML='<div class="art-banner '+(record.ok?'':'bad')+'"><div><strong>'+esc(title)+'</strong><small>'+esc(note)+'</small></div>'+
    '<div><b>'+record.matched+' / '+record.total+'</b><small>双版一致</small></div></div>'+
    '<div class="art-nav"><label>逐针<select id="art-pin">'+rows.map((p,i)=>option(i,p.id+' · '+(p.ok?'一致':'有差异'))).join('')+
    '</select></label><div class="art-switch" role="group" aria-label="查看哪一版的探测范围">'+
    artPill('data-art-face',0,'旧板',false)+artPill('data-art-face',1,'新版',true)+'</div></div>'+
    '<div id="art-plot"></div><div class="actions"><button class="secondary" id="art-json">核对记录 JSON</button>'+act('close','返回','primary')+'</div>';
  let side=first.next.ok&&!first.old.ok?'old':'next';
  const render=()=>{
    const row=rows[Number($('art-pin').value)];
    $('art-plot').innerHTML=artParts(record,row,side,lab);
    for(const [i,b] of all('[data-art-face]',host).entries())b.setAttribute('aria-pressed',String(i===(side==='old'?0:1)));
  };
  for(const [i,b] of all('[data-art-face]',host).entries())b.onclick=()=>{side=i?'next':'old';render();};
  $('art-pin').onchange=()=>{
    const r=rows[Number($('art-pin').value)];
    if(!r.ok)side=r.next.ok?'old':'next';
    render();
  };
  $('art-json').onclick=()=>download('ProbeFit-cam.json',prettyJSON(record),'application/json');
  render();
}

function artStopped(host,report,e){
  // Only the built-in 5 mil case is guaranteed collinear and circular.
  const {old:a,next:b}=report.rows.find(r=>r.id==='TP01');
  const max=a.copper.x+Math.min(a.copper.r,a.mask.r)-a.needMm;
  const min=b.copper.x-Math.min(b.copper.r,b.mask.r)+b.needMm;
  const gap=min-max;
  host.innerHTML='<div class="art-banner bad"><div><strong>两版之间差 '+artMicro(gap)+'</strong><small>TP01 没有公共落点，已停止整表核对。</small></div>'+
    '<div><b>'+e.details.dual+' / '+e.details.total+'</b><small>设计可共用</small></div></div>'+
    '<div class="art-stop"><b>沿两颗焊盘的中心连线看</b><p>两个圆心在同一高度，沿 Y 偏移会让可用范围更窄。</p>'+
    '<div class="art-range"><span>旧板 X ≤ '+concise(max)+'</span><span>新版 X ≥ '+concise(min)+'</span></div>'+
    '<svg viewBox="0 0 340 74" role="img" aria-label="旧板上界与新版下界之间无可用位置">'+
    '<path d="M6 18H145" stroke="#147453" stroke-width="16"/><path d="M195 18H334" stroke="#3e677e" stroke-width="16"/>'+
    '<path d="M145 6V43H195V6" stroke="#bd3421" stroke-width="1.5" fill="none"/>'+
    '<text x="170" y="65" text-anchor="middle" fill="#bd3421" font-size="15">'+artMicro(gap)+'</text></svg>'+
    '<p>图中 X 以毫米计，局部放大。15 根可以共用，缺的这一根需要另做安排，不能交出完整的 16 针共用表。</p></div>'+
    '<div class="actions"><button class="secondary" id="art-restore">回看原针位</button>'+act('close','返回','primary')+'</div>';
}

function sampleArt(host){
  const cam=payload.example.cam;
  const old=cam.A_Base;
  const examples=[cam.E_Overlap,cam.E_Minus3,cam.E_Minus5];
  let index=1,corrected=false;
  host.innerHTML='<div class="art-context"><b>TP01 · 新版每侧阻焊扩展</b><span>三版测试点表相同</span></div>'+
    '<div class="art-switch art-offset" role="group" aria-label="新版每侧阻焊扩展">'+
    ['+2 mil','−3 mil','−5 mil'].map((s,i)=>artPill('data-art-offset',i,s,i===index)).join('')+'</div>'+
    '<div class="art-switch art-method" role="group" aria-label="选择共针位置">'+artPill('data-art-solve',0,'沿用原针位',true)+
    artPill('data-art-solve',1,'按新版板图重算',false)+'</div>'+
    '<div id="art-result" aria-live="polite"></div>';
  const output=$('art-result');
  function run(){
    output.replaceChildren();
    $('form-error').textContent='';
    for(const [i,b] of all('[data-art-offset]',host).entries())b.setAttribute('aria-pressed',String(i===index));
    for(const [i,b] of all('[data-art-solve]',host).entries())b.setAttribute('aria-pressed',String(!!i===corrected));
    const pack=examples[index];
    const review=b=>PF.artwork.checkArtwork(boardA,b,plan,null,old.files,pack.files);
    let prior;
    try{
      prior=review(boardB);
      const rec=corrected&&pack.board?review(pack.board):prior;
      rec.artwork.old.members=old.members;rec.artwork.next.members=pack.members;
      showArtRecord(output,rec,{index,corrected,originalX:prior.rows[0].old.point.x});
    }catch(e){
      if(e.code==='CAM_BASE'&&index===2&&corrected&&prior){
        artStopped(output,prior,e);
        $('art-restore').onclick=()=>{corrected=false;run();};
      }else failDialog(e);
    }
  }
  for(const [i,b] of all('[data-art-offset]',host).entries())b.onclick=()=>{index=i;run();};
  for(const [i,b] of all('[data-art-solve]',host).entries())b.onclick=()=>{corrected=!!i;run();};
  run();
}

function importArt(host){
  const names=PF.gerber.artworkFiles;
  const pick=(i,label)=>'<label class="secondary file-btn">'+label+'选 5 个文件'+
    '<input id="art-in-'+i+'" type="file" multiple accept=".GTL,.GBL,.GTS,.GBS,.json"></label>';
  host.innerHTML='<div class="art-pick"><p><b>'+esc(boardLabel(boardA,boardB))+' → '+esc(boardLabel(boardB,boardA))+
    '</b>　'+esc(measured?measurementName:'旧板选点')+'</p>'+
    '<p>解压两份一键制板资料，分别选中同一批导出的顶底铜、顶底阻焊和飞针表。只在本机读取。</p>'+
    '<details><summary>文件名和适用范围</summary><code>'+names.join('<br>')+'</code>'+
    '<p>限专业版 4.1.140 默认一键导出的部分格式。单面无孔 TEST 焊盘须明确阻焊扩展。支持圆、矩形、胶囊和圆角矩形闪绘。铺铜、区域、反转等未核定指令将停止核对。每个文件最多 1 MiB。不能代替完整制板检查。</p></details>'+
    '<div class="art-choices">'+pick(0,'旧板')+pick(1,'新版')+'</div>'+
    '<div id="art-progress" role="status"></div></div><div id="art-result" aria-live="polite"></div>';
  const output=$('art-result'),status=$('art-progress');
  const selected=[null,null];
  let generation=0;
  const state=()=>{status.textContent=selected.map((v,i)=>(i?'新版':'旧板')+(v?'已选 5 个':'待选择')).join('　·　');};
  async function load(group){
    const files={},members={};
    for(const name of names){
      const id={};
      files[name]=await readLocal(group.get(name),PF.gerber.memberLimit,id);
      if(id.sha256)members[name]=id.sha256;
    }
    return {files,members};
  }
  async function change(i,list){
    const round=++generation;
    const current=()=>host.isConnected&&output.isConnected&&$('dialog').open&&generation===round;
    output.replaceChildren();
    $('form-error').textContent='';
    selected[i]=null;
    const group=new Map(list.map(file=>[file.name,file]));
    if(list.length!==names.length||!names.every(name=>group.has(name))){
      state();
      const missing=names.filter(name=>!group.has(name));
      return failDialog(new Error((i?'新版':'旧板')+(missing.length?'缺少 '+missing.join('、'):'只能选这五个文件，请避免重复。')));
    }
    selected[i]=group;state();
    if(!selected.every(Boolean))return;
    status.textContent='正在核对两版…';
    try{
      const [one,two]=await Promise.all(selected.map(load));
      if(!current())return;
      const record=PF.artwork.checkArtwork(boardA,boardB,plan,measured,one.files,two.files);
      record.artwork.old.members=one.members;record.artwork.next.members=two.members;
      if(measured)record.originalFile={file:measurementName,sha256:measurementSha256};
      state();showArtRecord(output,record,null);
    }catch(e){
      if(current()){
        state();output.replaceChildren();
        failDialog(e.name==='NotReadableError'?new Error('无法读取文件，请重新选择本机的制板文件。'):e);
      }
    }
  }
  for(const i of [0,1]){
    const input=$('art-in-'+i);
    input.onchange=()=>{const list=Array.from(input.files);input.value='';if(list.length)change(i,list);};
  }
  state();
}

function openArtwork(lesson=false){
  if(!fixture||replaySource)return;
  const lab=scenario==='2'&&!measured&&JSON.stringify(plan)===JSON.stringify({...PF.plan.defaults,...samplePlan});
  const tabs=lab?'<div class="art-tabs" role="group" aria-label="选择数据来源">'+
    artPill('data-art-tab',0,'开窗实验',lesson)+artPill('data-art-tab',1,'选制板文件',!lesson)+'</div>':'';
  modal('核对制板开窗',tabs+'<div id="art-body"></div>',true);
  const root=$('art-body');
  function swap(i){
    $('form-error').textContent='';
    for(const [j,b] of all('[data-art-tab]').entries())b.setAttribute('aria-pressed',String(i===j));
    if(i===0&&lab)sampleArt(root);
    else importArt(root);
  }
  for(const [i,b] of all('[data-art-tab]').entries())b.onclick=()=>swap(i);
  swap(lesson?0:1);
}
