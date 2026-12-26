// Initial content is immutable. A saved report embeds the current two board
// models, settings and probes, then recalculates the verdict when reopened.
const payload=JSON.parse($('payload').textContent);
const template=document.documentElement.cloneNode(true);
template.querySelector('#payload').textContent='';
const names=['旧板','综合改版','双版共针','整板旋转','基准异常','定位孔缩小'];
const {boards,plan:samplePlan}=payload.example;
const {statusNames}=PF.contacts;
const {audit}=PF.audit;
const {packageReview}=PF.exports;
let custom=payload.state,scenario=custom?'custom':'1',baseState;
let boardA,boardB,plan,measured,measurementName='',measurementSha256,report,fixture,selected=null;
let rowById,rowIndices,oldIndex,newIndex,bounds,currentError=null;
let zoom=1,pan={x:0,y:0},face='all',view='overlay',filter='all',replaySource=null;
const current=()=>rowById?.get(selected);
const bundle=()=>({a:boardA,b:boardB,plan,measured,measurementName,measurementSha256,selected});

function initMenu(){
  const menu=$('scenario');
  menu.innerHTML=(custom?option('custom','我的复核 · '+String(custom.b.title).slice(0,18)):'')+
    boards.slice(1).map((b,i)=>option(i+1,'示例 · '+names[i+1])).join('')+option('steps','示例 · 移针步距')+option('pitch','示例 · 固定针避让')+
    option('mounts','示例 · 定位孔换号')+option('paired','示例 · 双针联调');
  menu.value=scenario;
}
function setCase(value){
  scenario=value;
  const input=value==='custom'?custom:value==='mounts'?
    {a:boards[0],b:payload.example.renamed,plan:samplePlan,measured:null}:
    value==='paired'?
    {a:boards[0],b:payload.example.inward,plan:payload.example.jointPlan,selected:'TP01',measured:null}:
    value==='pitch'?
    {a:boards[0],b:boards[2],plan:{...samplePlan,minPitchMm:4.66},selected:'TP01',measured:null}:
    value==='steps'?
    {a:boards[0],b:boards[2],plan:{...samplePlan,moveStepMm:.20},selected:'TP01',measured:null}:
    {a:boards[0],b:boards[Number(value)],plan:samplePlan,measured:null};
  baseState=input;
  boardA=input.a;boardB=input.b;plan={...PF.plan.defaults,...input.plan};
  measured=input.measured??null;measurementName=input.measurementName||'CSV 针表';measurementSha256=input.measurementSha256;
  selected=input.selected??null;
  replaySource=null;view='overlay';face='all';filter='all';$('query').value='';$('face').value='all';
  initMenu();resetCamera();syncControls();compute();
}
function syncControls(){
  $('tol').max=String(Math.max(.4,Number(plan.toleranceMm)||0));
  $('tol').value=String(plan.toleranceMm);
  $('tol-value').value=String(plan.toleranceMm);
  $('radius').value=String(plan.radiusMm);
  $('revert').hidden=!replaySource;
  $('filename').innerHTML='<span>A</span><b title="'+esc(boardA.filename+' '+(boardA.sha256||''))+'">'+esc(boardLabel(boardA,boardB))+'</b>'+icon('arrow')+
    '<span>B</span><b title="'+esc(boardB.filename+' '+(boardB.sha256||''))+'">'+esc(boardLabel(boardB,boardA))+'</b>'+
    '<small title="'+esc(measured?measurementName:'旧板选中焊盘中心')+'">'+esc(measured?measurementName:'旧板建表')+'</small>';
  $('tol').style.setProperty('--filled',(100*Number($('tol').value)/Number($('tol').max))+'%');
  for(const button of all('[data-view]'))button.setAttribute('aria-pressed',button.dataset.view===view);
}

function compute(){
  report=null;fixture=null;currentError=null;
  try{
    const result=packageReview(boardA,boardB,audit(boardA,boardB,plan,measured));
    report=result.report;fixture=result.fixture;
    rowById=new Map(report.rows.map(r=>[r.id,r]));
    rowIndices=new Map(report.rows.map((r,i)=>[r.id,i]));
    const keyMap=b=>new Map(b.pads.map(p=>[p.key,PF.plan.masked(p,report.config)]));
    oldIndex=keyMap(boardA);newIndex=keyMap(boardB);
    bounds=boardBounds();
  }catch(e){
    report=null;currentError=e;renderError(e);return;
  }
  $('open-save').disabled=false;$('study').disabled=false;$('workspace').hidden=false;$('error-panel').hidden=true;
  $('alignment').innerHTML=icon('crosshair')+report.fit.residuals.length+' 点 · 残差 '+fixed(report.fit.max,4)+' mm';
  let warnings=[...new Set([...boardA.warnings,...boardB.warnings])];
  const issues=report.fit.datumNotes;
  if(issues.length)warnings.push(issues[0]+(issues.length>1?' 另有 '+(issues.length-1)+' 对，请看配准明细。':''));
  if(boardA.sha256&&boardA.sha256===boardB.sha256)warnings.push('两份 PCB 内容相同。若要核对改版，请先检查文件选择。');
  if(filter==='edge'&&!report.marginWatch.ids.length)filter='all';
  if(plan.moveStepMm)warnings.push('已按旧治具 X、Y 轴相对原针移动，每步 '+concise(plan.moveStepMm,6)+' mm。');
  if(report.allocation.truncated)warnings.push('针距冲突搜索达到上限。仅列出已复核的方案，可能还有其他可行分配。');
  if(plan.inheritedMaskInsetMm!==null)warnings.push('继承阻焊的焊盘统一使用已填内缩量 '+plan.inheritedMaskInsetMm+' mm。');
  if(measured?.some(p=>Number.isFinite(p.radius)))warnings.push('CSV 中的逐针半径优先于面板默认半径。');
  if(boardA.pads.some(p=>p.ref)||boardB.pads.some(p=>p.ref))warnings.push('器件焊盘须单独确认未装件且实物可达。');
  $('notice').hidden=!warnings.length;$('notice').textContent=warnings.join(' ');
  if(!rowById.has(selected))selected=report.rows[0].id;
  updateSelection();renderVerification();
}
function renderError(e){
  $('workspace').hidden=true;$('open-save').disabled=true;$('study').disabled=true;
  for(const id of ['facts','margin-watch','rows','inspector','plot','verification','print-view'])$(id).replaceChildren();
  rowById=null;oldIndex=null;newIndex=null;selected=null;
  document.body.classList.remove('focus-map');
  const out=$('error-panel'),d=e.details??{};
  out.hidden=false;
  const lesson=scenario==='mounts'&&e.code==='DATUM_MISSING';
  const details=lesson?'<section class="mount-panel" id="mount-lesson"></section>':
    (e.code==='DATUM_RESIDUAL'?baselineProof(d):'')+
    (e.code==='DATUM_HOLE'?boreSketch(d):'')+(d.residuals?residualsTable(d):'');
  out.innerHTML='<div class="error-main"><div class="error-icon">'+icon('alert')+'</div><div><div class="kicker">已停止复核 · '+esc(e.code||'INPUT')+
    '</div><h1>'+(lesson?'定位孔换了编号，哪个方向才对？':'当前输入不能给出复用结论')+'</h1><p>'+
    (lesson?'旧板的 H1 到 H4 在新版改了名。四个孔排成矩形，转半圈仍能对上。先核对方向，再复核针位。':esc(e.message))+'</p></div></div>'+
    '<div class="print-only">'+sheetSources(boardA,boardB)+'</div>'+details+
    '<p class="muted">先核对旧板与新版的对应位置、探测方向和单位。这里不会丢弃异常基准，也不会保留上一次的可用针数。</p>'+
    '<div class="actions">'+act('config','检查基准与选点','primary','sliders')+act('open','重新导入','secondary','folder')+act('defaults','恢复本次输入')+'</div>';
  if(lesson)showMounts($('mount-lesson'),boardA,boardB,plan.datumLimitMm,true,draft=>{
    openConfig({...bundle(),plan:{...plan,...draft}});
  });
}
function renderFacts(){
  const {total,dualUse,modes}=report.summary;
  const watch=$('margin-watch'),count=report.marginWatch.ids.length;
  watch.hidden=!count;
  watch.innerHTML=count?icon('alert')+'<span><b>'+count+' 根针接近边界</b>　有余量绝对值 ≤ '+
    report.marginWatch.bandMm+' mm，请检查坐标精度和公差预算。提醒不改变判定。</span>'+
    act('edge',filter==='edge'?'查看全部':'查看临界针','text-btn','arrow'):'';
  const progress=Object.keys(modes).map(k=>'<i class="bg-'+k+'" style="width:'+(modes[k]/total*100)+'%"></i>').join('');
  const btn=(k,markup)=>'<button class="metric '+k+'" aria-pressed="'+(filter===k)+'" data-filter="'+k+'">'+markup+'</button>';
  $('facts').innerHTML=btn('all','<div><span>两版可共用</span><strong>'+dualUse+'<small> / '+total+'</small></strong></div><div class="meter">'+progress+'</div>')+
    Object.keys(modes).map(k=>btn(k,'<i class="dot bg-'+k+'"></i><span>'+modeLabel[k]+'</span><strong>'+modes[k]+'</strong>')).join('');
}
function filteredRows(){
  if(!report)return [];
  const q=$('query').value.trim().toLowerCase();
  return report.rows.filter(r=>(face==='all'||r.side===face)&&
    (filter==='all'||(filter==='bad'?r.status!=='KEEP':filter==='edge'?r.nearLimit.length>0:mode(r)===filter))&&
    (!q||[r.id,r.net,r.source,r.nearest,r.action?.target,...r.nets,...r.hits,statusNames[r.status],modeLabel[mode(r)]]
      .some(x=>x&&x.toLowerCase().includes(q))));
}
function updateSelection(){
  if(!report)return;
  const rows=filteredRows();
  if(!rows.some(r=>r.id===selected))selected=rows[0]?.id??null;
  renderFacts();renderRows(rows);renderDetail();requestMap();
}
function selectPin(id,fromMap=false){
  if(!report||!rowById.has(id))return;
  if(fromMap&&!filteredRows().some(r=>r.id===id)){
    filter='all';$('query').value='';renderFacts();
  }
  selected=id;renderRows(filteredRows());renderDetail();requestMap();
  const pin=$('rows').querySelector('[aria-current="true"]');
  if(pin){
    const outer=$('rows').getBoundingClientRect(),inner=pin.getBoundingClientRect();
    if(inner.top<outer.top||inner.bottom>outer.bottom)$('rows').scrollTop+=inner.top-outer.top-outer.height/2+inner.height/2;
  }
}
function stepPin(n){
  const rows=filteredRows(),i=rows.findIndex(r=>r.id===selected);
  if(rows.length)selectPin(rows[(i+n+rows.length)%rows.length].id);
}
function renderRows(rows){
  $('shown-count').textContent=rows.length+'/'+report.summary.total;
  $('filter').textContent=filter==='all'&&!$('query').value&&face==='all'?'仅异常':'清除筛选';
  const list=$('rows');
  list.innerHTML=rows.length?rows.map(r=>'<button class="pin-row" data-row="'+rowIndices.get(r.id)+'" aria-current="'+(selected===r.id)+
    '" title="'+esc(r.id+' · '+r.net+' · '+sideNames[r.side]+' · '+modeLabel[mode(r)])+'"><b><i class="dot bg-'+mode(r)+'"></i>'+esc(r.id)+
    '</b><span>'+esc(r.net)+'</span><em class="ink-'+tone(r)+'">'+esc(statusNames[r.status])+'</em></button>').join(''):
    '<div class="empty">没有匹配的针位。<br>'+act('clear','查看全部','text-btn')+'</div>';
}
function jumpPanel(id){
  if(document.body.classList.contains('focus-map'))setDialogFocus();
  const panel=$(id);
  panel.focus({preventScroll:true});
  panel.scrollIntoView({block:'start',behavior:'instant'});
}
function renderDetail(){
  const r=current(),box=$('inspector');
  compactPin(r);
  if(!r){box.innerHTML='<div class="empty">请更改筛选条件或从板图选针。</div>';return;}
  const a=r.action,modeName=modeLabel[mode(r)],k=mode(r);
  const activeIndex=filteredRows().findIndex(x=>x===r);
  const delta=a&&a.mode!=='keep'?'<strong>'+fixed(a.distance)+' <small>mm</small></strong>':'';
  const destination=a?esc(a.target):'待人工处理';
  const shift=a?kv('治具坐标',pos(a.fixture))+
    (a.steps?kv('步距 '+concise(plan.moveStepMm,6)+' mm','X '+a.steps.x+' / Y '+a.steps.y+' 步'):''):'';
  const threshold=r.commonTolerance!==null?
    '<button class="threshold" data-do="threshold" title="查看几何上限的适用范围">'+
    '<span>共针公差上限 '+icon('circle')+'</span><b>'+fixed(r.commonTolerance)+' mm</b></button>':'';
  const notes=(r.note?'<p class="note">'+esc(r.note)+'</p>':'')+
    (r.nearLimit.length?'<p class="note">临界余量 · '+r.nearLimit.map(k=>PF.contacts.marginNames[k]).join('、')+'。请核对输入精度。</p>':'');
  const figures=r.nearLimit.length||a?.steps?6:4;
  const sideRef=r.reference?.kind==='opposite';
  const around=a?.spacing??r.pitchGap;
  const lensCopy=around?'红色区域内的针心距 '+esc(around.pin)+' 不足 '+concise(around.minimumMm)+' mm':
    sideRef?'层面示意 · 沿原方向无法接触另一面的焊盘':
    r.reference?.kind==='neighbor'||r.reference?.kind==='via'?'红色为需复核的邻近图元，十字为原针心':
    r.status==='WRONG_NET'?'红色为错网焊盘，箭头指向同网候选':!a?'十字为原针心，虚线圆为所需范围':
    a.mode==='new'?'圆环为针尖，虚线圆含公差和配准残差':'亮绿为两版扣除针尖和公差后的交集';
  const showLens=!oldIndex.get(r.source)?.unknown&&!(newIndex.get(a?.target??r.nearest)?.unknown);
  const stepTrial=scenario==='paired'&&!replaySource?jointPitchButtons(plan.minPitchMm):
    scenario==='pitch'?'<div class="step-trial" role="group" aria-label="试换同面针距"><span>针距 mm</span>'+
    [4.62,4.66,4.6784,4.69].map(n=>'<button data-pitch="'+n+'" aria-pressed="'+(n===plan.minPitchMm)+'">'+n+'</button>').join('')+'</div>':
    scenario==='steps'?'<div class="step-trial" role="group" aria-label="试换移针步距"><span>步距 mm</span>'+
    [0,.05,.1,.2,.25].map(n=>'<button data-stride="'+n+'" aria-pressed="'+(n===plan.moveStepMm)+'">'+(n?n.toFixed(2):'连续')+'</button>').join('')+'</div>':'';
  const lensView=showLens?drawLens(r):null;
  box.innerHTML='<div class="inspector-head"><div><span class="kicker">针位详情</span><span class="counter">'+(activeIndex+1)+' / '+filteredRows().length+
    '</span></div><div class="mini-nav">'+act('backMap','板图','text-btn')+act('backList','清单','text-btn')+
    '</div><div class="pair">'+act('prev','','icon-btn','prev')+act('next','','icon-btn','next')+'</div></div>'+
    '<div class="pin-title"><h2>'+esc(r.id)+'</h2>'+badge(statusNames[r.status],tone(r))+'</div>'+
    '<div class="pin-meta"><b>'+esc(r.net)+'</b><span>'+sideNames[r.side]+'</span><span>R '+concise(r.radius)+' mm</span></div>'+
    stepTrial+(r.pairCheck?jointButton(r):'')+'<div class="lens'+(plan.moveStepMm?' stepped':'')+'">'+(lensView?.graphic??'<p>几何证据不足，需核对焊盘开窗与外形。</p>')+'</div>'+
    '<div class="lens-label">'+(!showLens?'未绘制未经确认的有效区域':lensView.grid?
      '白点按旧治具步距排列，圆环表示针尖和公差':'')+
      (showLens&&!lensView.grid?lensCopy+(plan.moveStepMm&&!sideRef?'。步距点过密，已隐藏':''):'')+'</div>'+
    '<p class="explain">'+esc(r.detail)+'</p>'+notes+
    '<div class="recommend '+k+'"><div class="recommend-head"><b>'+modeName+'</b>'+delta+'</div>'+
    '<div class="route">'+esc(r.source??r.id)+' '+icon('arrow')+' '+destination+'</div>'+
    (a?'<div class="margin-pair"><div><span>旧板余量 mm</span><b>'+signed(a.marginA,figures)+'</b></div><div><span>新版余量 mm</span><b>'+signed(a.marginB,figures)+'</b></div></div>':'')+
    '</div><div class="readouts">'+shift+
      (sideRef?kv('异面同网参考',r.evidence.reference.key+' · '+sideNames[r.evidence.reference.side]):
        kv('原位对 ' + (r.nearest||'同网点')+' 余量',signed(r.margin,figures)))+threshold+'</div>'+
    (r.shortage?'<button class="evidence contention" data-do="contention">'+icon('chart')+'查看候选争用'+icon('next')+'</button>':'')+
    '<button class="evidence" data-do="evidence">'+icon('file')+'核对来源与计算依据'+icon('next')+'</button>';
  const [prev,next]=all('.pair button',box);
  prev.ariaLabel='上一针';next.ariaLabel='下一针';prev.title='上一针';next.title='下一针';
  box.scrollTop=0;
}
function renderVerification(){
  const v=report.verification,s=report.summary;
  const info=v.ok?'共针表回读通过 · 旧板 '+v.original.passed+'/'+s.total+'，新版 '+v.revised.passed+'/'+s.total:
    '新版有落点 '+s.covered+'/'+s.total+' · '+v.message;
  $('verification').innerHTML='<div class="'+(v.ok?'verified':'pending')+'">'+icon(v.ok?'check':'circle')+'<span>'+esc(info)+'</span></div>'+
    (v.ok?act('replay','用这份针表重算','text-btn','play'):act('blocked','定位待处理针位','text-btn','arrow'));
}
function doReplay(){
  if(!fixture)return;
  if(!replaySource)replaySource={measured,measurementName,measurementSha256};
  measured=PF.csv.parseProbes(fixture);measurementName='共针表回读';measurementSha256=undefined;clearFilters();syncControls();compute();
  if(report)notify('回读完成。按导出后的坐标重新检查，原位可用 '+report.summary.modes.keep+'/'+report.summary.total+'。');
}
function clearFilters(){filter='all';$('query').value='';face='all';$('face').value=face;updateSelection();}
function adjust(key,val) {
  plan={...plan,[key]:val};syncControls();compute();
}
function setDialogFocus(){
  document.body.classList.toggle('focus-map');
  const btn=document.querySelector('[data-do="focus"]');
  const on=document.body.classList.contains('focus-map');
  btn.title=btn.ariaLabel=on?'退出放大':'放大查看板图';
  btn.innerHTML=icon(on?'shrink':'expand');
  resetCamera();
}
const actions={
  quickDetail:()=>jumpPanel('inspector'),backMap:()=>jumpPanel('board-map'),backList:()=>jumpPanel('pin-list'),
  close:closeModal,open:openInput,config:openConfig,save:openExport,help:openHelp,study:openStudy,
  evidence:openDetails,alignment:openAlignment,threshold:openThreshold,joint:openJoint,contention:openContention,reach:studyReach,
  zoomin:()=>zoomAt(1.4),zoomout:()=>zoomAt(1/1.4),fit:resetCamera,focus:setDialogFocus,
  silk:()=>{$('silk').setAttribute('aria-pressed',$('silk').getAttribute('aria-pressed')!=='true');requestMap();},
  next:()=>stepPin(1),prev:()=>stepPin(-1),clear:clearFilters,replay:doReplay,
  defaults:()=>setCase(scenario),
  revert:()=>{if(!replaySource)return;({measured,measurementName,measurementSha256}=replaySource);replaySource=null;syncControls();compute();},
  filter:()=>{
    if(filter!=='all'||$('query').value||face!=='all')return clearFilters();
    filter='bad';updateSelection();
  },
  edge:()=>{
    if(!report)return;
    const clicked=filter==='edge';face='all';$('face').value=face;$('query').value='';
    filter=clicked?'all':'edge';updateSelection();$('rows').scrollTop=0;
  },
  blocked:()=>{
    if(!report)return;
    clearFilters();const last=report.verification;
    const id=last.blocked?.[0]??last.original?.failed?.[0]??last.revised?.failed?.[0];
    if(id)selectPin(id);
    if(last.blocked?.length)modal('尚未满足双版条件','<p>请选择一根针查看原因。下列针位仅能用于新版，或没有合格落点。</p><div class="blocked-list">'+
      last.blocked.map(k=>'<button data-jump="'+rowIndices.get(k)+'">'+esc(k+' · '+modeLabel[mode(rowById.get(k))])+icon('next')+'</button>').join('')+'</div>');
    else notify(last.message);
  }
};
function boot(){
  for(const node of all('[data-icon]'))node.innerHTML=icon(node.dataset.icon);
  $('scenario').onchange=e=>setCase(e.target.value);
  $('face').onchange=e=>{face=e.target.value;updateSelection();};
  $('query').oninput=()=>{updateSelection();$('rows').scrollTop=0;};
  $('tol').oninput=e=>adjust('toleranceMm',Number(Number(e.target.value).toFixed(3)));
  for(const [id,inc] of [['tol',.001],['tol-value',.01],['radius',.01]])$(id).addEventListener('keydown',e=>{
    const sign=['ArrowUp','ArrowRight'].includes(e.key)?1:['ArrowDown','ArrowLeft'].includes(e.key)?-1:0;
    if(!sign||id!=='tol'&&['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const raw=e.target.valueAsNumber;
    const v=Number((raw+sign*inc).toFixed(9));
    if(Number.isFinite(v))adjust(id==='radius'?'radiusMm':'toleranceMm',Math.max(Number(e.target.min),Math.min(Number(e.target.max),v)));
  });
  for(const [id,k,min] of [['tol-value','toleranceMm',0],['radius','radiusMm',.000001]]){
    $(id).onchange=e=>{
      try{adjust(k,numberOr(e.target.value,min));}
      catch(ex){syncControls();notify(ex.message);}
    };
    $(id).onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||btn.disabled)return;
    const t=btn.dataset;
    if(t.do&&Object.hasOwn(actions,t.do))return actions[t.do]();
    if(t.filter!==undefined){
      filter=t.filter===filter?'all':t.filter;updateSelection();$('rows').scrollTop=0;return;
    }
    if(scenario==='paired'&&!replaySource&&t.jointPitch!==undefined){
      const inDialog=$('dialog').open;
      if(inDialog)closeModal();
      adjust('minPitchMm',Number(t.jointPitch));
      if(report&&inDialog&&current()?.pairCheck)openJoint();
      const root=$(inDialog&&$('dialog').open?'dialog':'inspector');
      root.querySelector('[data-joint-pitch="'+t.jointPitch+'"]')?.focus({preventScroll:true});return;
    }
    if(scenario==='pitch'&&t.pitch!==undefined){
      const n=Number(t.pitch);adjust('minPitchMm',n);
      $('inspector').querySelector('[data-pitch="'+n+'"]')?.focus({preventScroll:true});return;
    }
    if(scenario==='steps'&&t.stride!==undefined){
      const n=Number(t.stride);adjust('moveStepMm',n);
      $('inspector').querySelector('[data-stride="'+n+'"]')?.focus({preventScroll:true});return;
    }
    if(t.view){view=t.view;syncControls();requestMap();return;}
    if(t.row!==undefined){
      selectPin(report.rows[Number(t.row)].id);
      if(matchMedia('(max-width:1060px)').matches)jumpPanel('inspector');
      return;
    }
    if(t.jump!==undefined){
      closeModal();selectPin(report.rows[Number(t.jump)].id,true);
      if(matchMedia('(max-width:1060px)').matches)jumpPanel('inspector');
      return;
    }
  });
  document.addEventListener('keydown',e=>{
    if($('dialog').open||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea'))return;
    if(e.key==='Escape'&&document.body.classList.contains('focus-map'))setDialogFocus();
    if(!report)return;
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();stepPin(e.key==='ArrowUp'?-1:1);
    }else if(e.key==='/'){e.preventDefault();$('query').focus();}
    else if(e.key==='0')resetCamera();
    else if(e.key==='+'||e.key==='=')zoomAt(1.3);
    else if(e.key==='-')zoomAt(1/1.3);
  });
  window.addEventListener('beforeprint',printView);
  // Deep links can only select built-in exercises at initial load. A saved
  // report always takes precedence and fragments never contain design data.
  const example=!custom&&/^#(eco|dual|frame|datum|bore|steps|pitch|mounts|paired|delivery|mask|seating)(?:\/(TP(?:0[1-9]|1[0-6])))?$/.exec(location.hash);
  if(example)scenario={eco:'1',dual:'2',frame:'3',datum:'4',bore:'5',steps:'steps',pitch:'pitch',mounts:'mounts',paired:'paired',delivery:'2',mask:'2',seating:'2'}[example[1]];
  attachPlot();setCase(scenario);
  if(report&&example?.[2])selectPin(example[2],true);
  if(fixture&&example?.[1]==='delivery')openDelivery(true);
  if(fixture&&example?.[1]==='mask')openArtwork(true);
  if(fixture&&example?.[1]==='seating')openSeating(true);
}
boot();
