const datumLabel=(p,i)=>p.id.length>9?'D'+(i+1):p.id;
function boreSketch(fit){
  const change=fit.datumChecks?.find(d=>d.message);
  if(!change)return '';
  const a=change.from.hole,b=change.to.hole;
  if(![a,b].every(h=>PF.holes.concentric(h)&&h.type==='ROUND')||a.d===b.d)return '';
  const scale=38/Math.max(a.d,b.d);
  const disk=(v,old)=>{
    const color=old?'#ffca7b':'#91e4cf';
    return '<div><svg viewBox="0 0 100 100" aria-hidden="true">'+
      circle(50,50,v.d*scale,'fill="#0a2a25" stroke="'+color+'" stroke-width="2.4"')+
      (old?'':circle(50,50,a.d*scale,'fill="none" stroke="#ffca7b" stroke-dasharray="3 3" stroke-width="1.4"'))+
      crosshair({x:50,y:50},9,'#c2d4ce',1.4,0)+'</svg><span>'+(old?'旧板 A':'新版 B')+
      '<b style="color:'+color+'">Ø '+concise(v.d,8)+' mm</b></span></div>';
  };
  return '<section class="bores" aria-label="同一比例的标称孔径对照">'+disk(a,true)+disk(b,false)+
    '<div><span>'+esc(change.id)+' · 直径'+(b.d<a.d?'缩小':'增大')+'<b>'+concise(Math.abs(a.d-b.d),8)+
    ' mm</b><small>同一比例 · 虚线为旧孔</small></span></div></section>';
}
function datumTable(fit){
  const checks=fit.datumChecks??[];
  if(!checks.length)return '';
  const label=fit.requireRoundHoles?'核对同心圆孔、标称孔径与孔壁':'仅按焊盘中心配准';
  const features=checks.map(d=>{
    const describe=v=>esc(PF.holes.describeHole(v.hole))+'<br><small>源文件第 '+esc(v.line)+' 行</small>';
    const ok=fit.requireRoundHoles?'相符':'仅用中心';
    return '<tr><th>'+esc(d.id)+'</th><td>'+describe(d.from)+'</td><td>'+describe(d.to)+
      '</td><td class="'+(d.message&&fit.requireRoundHoles?'ink-none':'')+'">'+
      esc(!fit.requireRoundHoles&&!d.from.hole&&!d.to.hole?ok:d.message||ok)+'</td></tr>';
  });
  return '<h3>'+label+'</h3><div class="table-wrap datum-table"><table><thead><tr><th>基准</th><th>旧板 A</th><th>新版 B</th>'+
    '<th>核对</th></tr></thead><tbody>'+features.join('')+'</tbody></table></div>'+
    '<p>配准坐标取焊盘中心。标称孔径不能说明成品孔径、公差、配合或定位销能否穿过。PTH 为金属化孔，NPTH 为非金属化孔。</p>';
}
function residualsTable(fit){
  const rows=fit.residuals.map((r,i)=>'<tr><th>'+esc(datumLabel(r,i)===r.id?r.id:datumLabel(r,i)+' · '+r.id)+'</th><td>'+pos(r.from)+'</td><td>'+pos(r.to)+
    '</td><td class="'+(r.error>fit.limit+1e-9?'ink-none':'')+'">'+fixed(r.error,6)+'</td></tr>').join('');
  return '<div class="table-wrap datum-table"><table><thead><tr><th>基准</th><th>A 坐标</th><th>B 坐标</th><th>残差 mm</th></tr></thead><tbody>'+rows+
    '</tbody></table></div><div class="summary-line">旋转 '+fixed(fit.angle,4)+'°　平移 ('+fixed(fit.tx)+', '+fixed(fit.ty)+
    ') mm　最大残差 '+fixed(fit.max,6)+' mm　上限 '+concise(fit.limit)+' mm</div>'+datumTable(fit);
}
function openAlignment(){
  modal('定位基准',residualsTable(report.fit)+fileProof(boardA,boardB)+
    '<p>所有基准共同拟合平移和旋转。最大残差计入新版所需余量。若存在翻面、配错定位点、近共线或残差超限，复核会停下。</p>'+
    '<p>定位残差只反映输入点的一致性。机械装配偏差和实际针位误差还须按治具条件设定。</p>'+
    '<div class="actions">'+act('config','修改基准','primary','sliders')+'</div>',true);
}
function openThreshold(){
  const r=current(),t=r.commonTolerance;
  if(t===null)return;
  modal('怎样理解共针公差上限', '<h3>'+esc(r.source)+' → '+esc(r.nearest)+'</h3>'+
    kv('当前径向位置公差',fixed(plan.toleranceMm,6)+' mm')+
    kv('这对焊盘的几何上限',fixed(t,6)+' mm')+
    '<p>固定针尖半径、阻焊内缩与配准残差，逐步缩小两版可落针区域。两片区域刚好还有公共点时，得到这个上限。</p>'+
    '<p>上限只针对这对焊盘的连续可行区。移针步距、针距、邻网、原针可靠性、移针行程与其他针的占用仍可能排除这个落点。页面显示值有四舍五入。</p>'+
    '<div class="actions"><button class="primary" id="try-higher">试算上限再加 0.001 mm</button>'+act('close','返回')+'</div>');
  $('try-higher').onclick=()=>{closeModal();adjust('toleranceMm',Math.min(1000,Number((t+.001).toFixed(7))));};
}
function nativeEvidence(r){
  const {source,hits,target,reference}=r.evidence,ref=r.reference;
  const line=(label,p,b,hazard=false)=>{
    const address=p?b.filename+' · '+p.line+' 行':'';
    return '<li'+(hazard?' class="wrong"':'')+'><span>'+label+'</span>'+
      (p?'<b>'+esc(p.key)+'</b><strong>'+esc(p.net||'未知网络')+'</strong><span>'+
        esc(sideNames[p.side]+' · '+address)+'<small>ID　'+esc(p.uid)+'</small></span>':'<span class="empty-ref">无可定位的焊盘</span>')+'</li>';
  };
  return '<ul class="native-evidence" aria-label="原生焊盘对照">'+line('旧板来源',source,boardA)+
    (hits.length?hits.map(p=>line('新版原位',p,boardB,p.net!==r.net)).join(''):line('新版原位',null,boardB))+
    (reference?line(PF.contacts.referenceNames[ref.kind],reference,ref.board==='old'?boardA:boardB,true):'')+
    line('新版建议',target,boardB)+'</ul>';
}
function screening(f){
  if(!f?.total)return '';
  const list=[
    ['允许的同面同网焊盘',f.total],['几何或阻焊信息不足',f.unknown],
    ['已被原针占用或保留',f.reserved],['尺寸不足',f.tooSmall],
    ['到可接触区的行程不足',f.beyondTravel],['其余未找到合格落点',f.noLanding],['进入分配',f.offered]
  ];
  return '<h3>选点筛查</h3>'+list.filter(([k,v],i)=>v||i===list.length-1).map(([k,v])=>kv(k,String(v))).join('')+
    (f.minimum?kv('到未占用可接触区的最短行程',f.minimum.key+' · '+fixed(f.minimum.travelMm,6)+' mm'):'')+
    (f.closest&&f.closest.key!==f.minimum.key?kv('超程组中最短所需行程',f.closest.key+' · '+fixed(f.closest.travelMm,6)+' mm'):'')+
    (f.bestSmall?kv('尺寸不足组中最大中心余量',f.bestSmall.key+' · '+signed(f.bestSmall.marginMm,6)+' mm'):'')+
    '<p>按上面顺序逐项筛查，每个焊盘只计一次。最短行程按新版扣除阻焊、针尖、公差和配准残差后的可接触区计算。步距、邻点、两版兼容和针距仍需另查。</p>';
}
function openDetails(){
  const r=current(),a=r?.action;
  if(!r)return;
  function sourceCard(title,b,p) {
    if(!p)return '<section><h3>'+title+'</h3><p>未找到可以核对的同面焊盘。</p></section>';
    return '<section><h3>'+title+' · '+esc(p.key)+'</h3>'+kv('PCB 文件',b.filename)+kv('焊盘记录',p.line+' 行')+
      (p.componentLine?kv('器件 / 网络行',p.componentLine+' / '+p.netLine):'')+
      kv('探测面与网络',sideNames[p.side]+'  '+(p.net||'未知'))+kv('中心坐标',pos(p))+
      kv('外形',p.shape+' '+concise(p.w)+' × '+concise(p.h))+
      kv('角度 / 圆角半径',concise(p.angle,2)+'° / '+concise(p.r))+
      kv('阻焊内缩',p.unknown?'待确认':concise(p.inset)+(p.assumedMask?'（手动指定）':''))+
      (p.unknown?'<p class="error-text">'+esc(p.unknown)+'</p>':'')+
      (p.ref?'<p>封装焊盘，需核对器件是否实装、探针是否可达。</p>':'')+'</section>';
  }
  const ref=r.reference,v=r.evidence.reference;
  const opposite=ref?.kind==='opposite';
  const q=newIndex.get(a?.target??r.nearest??(opposite?ref.key:null));
  const refBlock=ref&&v?'<section class="ref-note"><h3>'+esc(PF.contacts.referenceNames[ref.kind])+'</h3>'+
      kv('版次与图元',(ref.board==='old'?'旧板 A':'新版 B')+' · '+v.key+' · '+sideNames[v.side])+
      kv('图元中心',pos(v))+kv('原针心到图元中心',fixed(ref.distanceMm,6))+
      (ref.overlapMm!==null?kv('到铜面边缘的有向距离（外正）',signed(ref.edgeMm,6))+
        kv('包络越过边缘',fixed(ref.overlapMm,6)):'')+
      '<p>'+(opposite?'这是所选异面同网焊盘中离原针心最近的一处。网络相同不能证明它就是原来的物理测试点。':
      v.via?'按过孔的外接范围保守复核。可按图元 ID 和行号回查。':
      ref.kind==='neighbor'?'此处显示一处邻网风险。越界量等于所需包络半径减去到铜面边缘的有向距离。':
        '这处几何或网络需人工核对。')+' 参考图元不作为落点建议。</p></section>':'';
  modal(r.id+' · 计算依据', '<p>长度均为 mm。坐标使用 PCB 数据原点，按顶视图读取，向上为正 Y。行号从 1 开始。</p>'+
    nativeEvidence(r)+'<b class="ink-'+mode(r)+'">'+modeLabel[mode(r)]+'</b>　'+esc(r.detail)+
    '<p>“新版原位”列出旧针中心落到的已知焊盘。“新版建议”是分配后的目标。导出完整 JSON 后，可用 CLI 的 locate 在嘉立创 EDA 里定位对应图元。</p>'+
    refBlock+'<div class="two-cols evidence-cards">'+sourceCard('旧板来源',boardA,oldIndex.get(r.source))+
      sourceCard(a?'新版建议':opposite?'异面同网参考':'新版同网参考',boardB,q)+'</div>'+
    fileProof(boardA,boardB)+'<h3>原位复核</h3>'+kv('原针号 / 网络',r.id+' / '+r.net)+kv('旧治具针心',pos(r))+
    kv('变换到新版的针心',pos(r.at))+kv('针心处的焊盘',r.hits.join('、')||'无')+
    kv('针心处的网络',r.nets.join('、')||'无')+kv('旧板原位余量',signed(r.sourceMargin,6))+
    kv('新版核对焊盘',r.nearest||'无')+kv('原位对核对焊盘的余量',signed(r.margin,6))+
    kv('所需半径 A / B',fixed(r.needA,6)+' / '+fixed(r.needB,6))+
    '<p>余量 = 针心到铜面边缘的带符号距离 − 阻焊内缩 − 针尖半径 − 位置公差。新版再减去基准最大残差。铜面外的距离记负。过孔及邻网另行否决。</p>'+
    screening(r.screen)+'<h3>分配结果 · '+modeLabel[mode(r)]+'</h3>'+
    (a?kv('目标焊盘',a.target)+kv('治具坐标 A',pos(a.fixture))+kv('实际落点 B',pos(a.point))+
      kv('治具移动 ΔX / ΔY',signed(a.delta.x,6)+' / '+signed(a.delta.y,6))+
      kv('两版余量 A / B',signed(a.marginA,6)+' / '+signed(a.marginB,6)):'')+
    (plan.moveStepMm?kv('移针步距',concise(plan.moveStepMm,6)+' mm')+
     (a?.steps?kv('X / Y 相对步数',a.steps.x+' / '+a.steps.y):''):'')+
    (r.status!=='KEEP'?kv('移针候选个数',r.candidates):'')+kv('最大移针 / 最小针距',concise(plan.maxMoveMm)+' / '+concise(plan.minPitchMm))+
    '<p>'+esc(r.detail)+' '+esc(r.note)+'</p><div class="actions">'+act('alignment','配准明细')+act('save','导出结果','primary','download')+'</div>',true);
}
function openHelp(){
  modal('用 ProbeFit 做一次复核',
    '<h3>从示例开始</h3>'+
    '<p>在「综合改版」点 TP03。针没有动，焊盘却从 3V3 变成了 GND。点 TP01，看旧板与新版的重叠区域。换到「双版共针」，把位置公差由 0.10 调到 0.16 mm，看共针建议怎样变化。再试「移针步距」的 0.20 和 0.25 mm，对照整数步能到的位置。</p>'+
    '<p>在「定位孔缩小」对照 H2 两版孔径。即使中心一致，孔径或孔壁金属化状态改变仍须复核。再试「定位孔换号」，用 TP09 辨认方向。自己的两版板图可在「基准与选点」里按孔距试配。「双针联调」可在 4.24、4.245 和 4.247 mm 之间切换，比较两根针还能选多少种组合。</p>'+
    '<h3>换入自己的设计</h3><p>在嘉立创 EDA 专业版保存两版工程，导入两个 .epcb2 文件，或选择含 .eprj3 索引与 pcb 子目录的文件夹。可同时导入英文原生测试点 CSV 或实测表。坐标一律使用顶视图 PCB 数据原点，底面针表请先换算，工具不会静默镜像。</p>'+
    '<p>至少配对三个不共线的可靠基准。核对 TEST 标记或手动指定未装件且可接触的焊盘，按实际针具设置半径、公差、行程与针距。导出菜单提供复核清单、JSON 与可重新打开的离线报告。</p>'+
    '<h3>看懂叠图</h3><p>琥珀虚线为旧板，青绿实线为新版，十字是原针心。清单左侧圆点表示最终建议，文字说明原针不动时的结论。局部图的实线圆为针尖，虚线圆包含公差和新版配准残差。针位标签采用原针号。</p>'+
    '<h3>操作</h3><p>在板图滚轮缩放，放大后拖动平移，双击复位。↑ ↓ 切换针号，/ 搜索，0 复位。点击页首统计可按建议筛选。关闭页面后不会保存导入记录。</p>'+
    '<h3>适用边界</h3><p>只核对明确授权的单面规则平面焊盘、网络名、过孔及邻近焊盘。暂不验证铜皮、走线裸露、板边、元件高度、机械干涉、板翘、磨损、压力、接触电阻与工艺能力。图中的走线仅供定位。基准孔径、公差与实际装夹须另行核对。结果不能直接作为加工文件。</p>'+
    '<p>文件只在本机内存处理。离线报告内含设计几何、网络与所用针表，分享前请检查保密要求。</p>'+
    '<div class="actions">'+act('close','知道了','primary')+'</div>');
}
const prettyJSON=x=>JSON.stringify(x,null,2)+'\n';
function savedHTML(){
  const copy=template.cloneNode(true);
  const data={schema:1,example:payload.example,state:bundle()};
  copy.querySelector('#payload').textContent=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
  return '<!DOCTYPE html>\n'+copy.outerHTML;
}
function openExport(){
  if(!report)return;
  const basename='ProbeFit-'+slug(boardLabel(boardA,boardB))+'-'+slug(boardLabel(boardB,boardA));
  const actionList=[
    ['moves','逐针复核清单','CSV · 坐标区分治具与新版，包含判定、余量、建议与记录行号。',()=>download(basename+'-moves.csv',PF.exports.reviewCSV(report),'text/csv')],
    ['fixture','整套双版共针表',fixture?'CSV · 已将实际导出坐标回读两版。可重新导入，仍需实物验证。':report.verification.message,()=>download(basename+'-dual.csv',fixture,'text/csv')],
    ['delivery','核对回传针表',!fixture?'先取得完整双版共针表。':replaySource?'先恢复原针表，再核对回传。':'CSV · 对照原始任务找出少针、多针、坐标改动和两版接触风险。',()=>openDelivery(false)],
    ['cam','核对制板开窗',!fixture?'先取得完整双版共针表。':replaySource?'先恢复原针表，再核对制板文件。':'Gerber · 对照两版铜焊盘、阻焊开窗和飞针表，找出针表中看不到的差异。',()=>openArtwork(false)],
    ['seat','试算两销装夹',!fixture?'先取得完整双版共针表。':replaySource?'先恢复原针表，再试算装夹。':'按两个孔和圆销的尺寸，检查同一套针表可能偏出哪些焊盘。',()=>openSeating(false)],
    ['brief','试用统计摘要','JSON · 仅含统计和状态，不含文件名、坐标、网络或针号。数量也可能敏感，分享前请检查。',()=>download('ProbeFit-brief.json',prettyJSON(PF.brief.checkBrief(report)),'application/json')],
    ['json','完整结果','JSON · 包含设置、基准残差、逐针证据和回读结论。',()=>download(basename+'.json',prettyJSON(report),'application/json')],
    ['html','交互式离线报告','HTML · 含板图、网络与针表。文件保存在本机，请注意保密。',()=>download(basename+'.html',savedHTML(),'text/html')],
    ['plan','复核配置','JSON · 供 CLI 或下次导入使用，不含针表。',()=>download('plan.json',prettyJSON(plan),'application/json')],
    ['print','打印或另存为 PDF','完整复核单 · 包含原位网络、逐针半径、移针量和核对栏。',()=>{closeModal();window.print();}]
  ];
  modal('导出结果', '<div class="save-list">'+actionList.map(([key,name,note])=>
    '<button data-file="'+key+'" '+(key==='fixture'&&!fixture||(key==='delivery'||key==='cam'||key==='seat')&&(!fixture||replaySource)?'disabled':'')+'>'+icon(key==='print'?'print':(key==='delivery'||key==='cam'||key==='seat')?'search':'download')+'<span><b>'+name+
      '</b><small>'+esc(note)+'</small></span>'+icon('next')+'</button>').join('')+'</div>');
  for(const [key,,,fn] of actionList)$('dialog-body').querySelector('[data-file="'+key+'"]').onclick=fn;
}

function openInput(){
  const buffer=[];
  let pending=0;
  modal('导入设计', '<p>选择两份 .epcb2，或把完整的 .eprj3 文件夹工程逐个加入。可从同一工程选出两个版本。文件不会上传。</p>'+
    '<div class="dropzone" id="dropzone">'+icon('folder')+'<b>拖入 PCB 文件，或从本机选择</b><div class="actions">'+
    '<label class="primary file-btn">选择 PCB 文件<input id="pick-files" type="file" accept=".epcb2" multiple></label>'+
    '<label class="secondary file-btn">选择工程目录<input id="pick-folder" type="file" webkitdirectory multiple></label></div></div>'+
    '<div class="muted" id="incoming" aria-live="polite">尚未加入文件</div>'+
    '<div class="two-cols"><label class="field">旧板 A<select id="load-a"></select></label><label class="field">新版 B<select id="load-b"></select></label></div>'+
    '<div class="two-cols"><label class="field">针表 CSV（可选）<input type="file" id="measure" accept=".csv,.tsv,.txt"></label>'+
    '<label class="field">复核配置（可选）<input type="file" id="pick-plan" accept=".json"></label></div>'+
    '<p>未导入 CSV 时，按旧板选中焊盘的中心建表。导入实测针表时，请先确认坐标系和单位。支持嘉立创英文原生测试点表，或下列表头。</p>'+
    '<code>id,net,x_mm,y_mm,side,radius_mm,pad</code><p>side 使用 top 或 bottom。最后两列可选。示例按毫米处理。</p>'+
    '<div class="actions">'+act('close','取消')+'<button id="to-plan" class="primary" disabled>核对基准与参数 '+icon('arrow')+'</button></div>',true);
  const status=$('incoming'),next=$('to-plan');
  async function add(files,folder=false){
    pending++;next.disabled=true;
    try {
      const list=[...files];
      let project=null,members=null;
      if(folder){
        const manifests=list.filter(f=>/^[^/]+\/[^/]+\.eprj3$/i.test(f.webkitRelativePath));
        if(manifests.length!==1)throw Error('请选择直接含一个 .eprj3 索引与 pcb 子目录的工程根目录。');
        const manifest=JSON.parse(await readLocal(manifests[0],4194304));
        project=manifests[0].name;
        members=PF.eda.projectMembers(manifest);
      }
      const valid=list.filter(f=>folder?/^[^/]+\/pcb\/[^/]+\.epcb2$/i.test(f.webkitRelativePath):/\.epcb2$/i.test(f.name));
      if(!valid.length)throw Error('没有读到 PCB，请选择 .epcb2 文件或完整的工程根目录。');
      const total=[...valid,...buffer.map(i=>i.file)].reduce((n,f)=>n+f.size,0);
      if(total>192*1024*1024)throw Error('本次所选文件合计超过 192 MiB，可分别选两份 PCB 或使用 CLI。');
      const options=valid.map(f=>({file:f,label:(f.webkitRelativePath||f.name),project,members}));
      const prev=buffer.length;
      buffer.push(...options);
      for(const id of ['load-a','load-b']){
        const select=$(id),value=select.value;
        select.innerHTML=buffer.map((entry,i)=>option(i,(i+1)+' · '+entry.label)).join('');
        select.value=id==='load-a'?(value||'0'):String(Math.min(prev||1,buffer.length-1));
      }
      status.textContent='已选入 '+buffer.length+' 份 PCB。文件名相同时请按前方序号区分。';
      $('form-error').textContent='';
    }catch(e){failDialog(e);}
    finally{pending--;next.disabled=!!pending||buffer.length===0;}
  }
  $('pick-files').onchange=e=>add(e.target.files);
  $('pick-folder').onchange=e=>add(e.target.files,true);
  $('dropzone').ondragover=e=>e.preventDefault();
  $('dropzone').ondrop=e=>{e.preventDefault();add(e.dataTransfer.files);};
  next.onclick=async()=>{
    next.disabled=true;
    try {
      async function parse(entry){
        const identity={};
        const b=PF.eda.parseBoard(await readLocal(entry.file,PF.eda.MAX_FILE,identity),entry.file.name);
        b.sha256=identity.sha256??null;
        return PF.eda.checkMembership(b,entry.members,entry.project);
      }
      const i=Number($('load-a').value),j=Number($('load-b').value);
      const a=await parse(buffer[i]),b=i===j?a:await parse(buffer[j]);
      const pinFile=$('measure').files[0],json=$('pick-plan').files[0];
      const initial={};
      const probes=pinFile?PF.csv.parseProbes(await readLocal(pinFile,4194304,initial)):null;
      const imported=json?JSON.parse(await readLocal(json,4194304)):{datums:PF.plan.datumSuggestions(a,b)};
      const validated=PF.plan.validatePlan(imported,{draft:true});
      if(!$('dialog').open||!next.isConnected)return;
      openConfig({a,b,plan:validated,measured:probes,measurementName:pinFile?.name||'',measurementSha256:initial.sha256},true);
    }catch(e){failDialog(e);}
    finally{next.disabled=false;}
  };
}
function openConfig(draft=bundle(),isImport=false){
  const {a,b,plan:p}=draft;
  const keys=(id,bb)=>'<datalist id="'+id+'">'+bb.pads.map(x=>option(x.key,x.net+' · '+sideNames[x.side])).join('')+'</datalist>';
  const selection=(name,title,list)=>'<label class="field">'+esc(title)+'<textarea id="'+name+'" rows="3" spellcheck="false">'+
    esc(PF.plan.selectionText(list))+'</textarea></label>';
  const desc=bb=>esc(boardLabel(bb,bb===a?b:a))+' · '+bb.stats.pads+' 焊盘 · '+bb.stats.tests+' TEST';
  modal('基准与选点', '<section id="config-pane"><div class="project-info"><span>A　'+desc(a)+'</span><span>B　'+desc(b)+'</span></div>'+
    (a.sha256&&a.sha256===b.sha256?'<p class="note">两份 PCB 的内容完全相同，请确认是否要做同版复核。</p>':'')+
    fileProof(a,b)+'<div class="actions pick-actions"><button class="secondary" id="pick-a">'+icon('crosshair')+'在 A 板上选点</button>'+
    '<button class="secondary" id="pick-b">'+icon('crosshair')+'在 B 板上选点</button></div>'+
    '<p>请确认至少三对分散且不共线的可靠基准。可输入不同的焊盘键。自动推荐的同心 H 圆孔和 MARKER 仍须人工确认。</p>'+
    keys('old-keys',a)+keys('new-keys',b)+'<div id="datum-list"></div><div class="actions mini"><button class="text-btn" id="add-pair">'+icon('plus')+
    '添加一对</button><button class="text-btn" id="suggest">重新推荐</button>'+
    '<button class="text-btn" id="by-spacing" aria-expanded="false" aria-controls="mount-editor">按孔距试配</button></div>'+
    '<section id="mount-editor" class="mount-panel" hidden></section>'+
    '<label class="checkwrap"><input id="cfg-holes" type="checkbox" '+(p.requireRoundHoles?'checked':'')+'>逐对核对定位圆孔</label>'+
    '<p>勾选后，任一对不是同心圆孔、标称孔径不同或孔壁金属化状态不同，复核都会停止。用光学标记或其他基准时可仅按焊盘中心配准。</p>'+
    '<h3>治具参数 · mm</h3><div class="three-cols">'+inputNumber('cfg-radius','针尖半径',p.radiusMm)+inputNumber('cfg-tol','位置公差',p.toleranceMm)+
    inputNumber('cfg-limit','配准残差上限',p.datumLimitMm)+inputNumber('cfg-move','最大移针距离',p.maxMoveMm)+
    inputNumber('cfg-pitch','同面最小针距',p.minPitchMm)+inputNumber('cfg-mask','继承阻焊内缩量',p.inheritedMaskInsetMm??'','未知时留空')+'</div>'+
    '<div class="increment">'+inputNumber('cfg-step','移针步距（0 为连续）',p.moveStepMm)+
    '<p>可选。非零时，只允许相对原针沿旧治具 X、Y 轴移动整数步。例如 0.0254 mm 为 1 mil。</p></div>'+
    '<p>阻焊继承值留空时，涉及它的针位需人工复核。填写 0 表示已经确认开窗覆盖整个铜面。针表内逐针半径优先。</p>'+
    '<h3>允许接触的焊盘</h3><p>TEST 代表该版所有已标记的测试点。也可逐行填写焊盘键，或填 JSON 数组。[] 表示不选，["TEST"] 仅选名为 TEST 的焊盘。选普通焊盘前请确认该处没有实装件遮挡，且允许探针接触。</p>'+
    '<div class="two-cols">'+selection('src-pads','A · 原针来源',p.sources)+selection('dst-pads','B · 允许的落点',p.targets)+'</div>'+
    '<div class="actions mini"><button class="text-btn" id="old-pads">下载 A 焊盘清单</button><button class="text-btn" id="new-pads">下载 B 焊盘清单</button></div>'+
    '<div class="two-cols"><label class="field">更换针表（CSV，可选）<input type="file" id="replace-measured" accept=".csv,.tsv,.txt"></label>'+
    '<label class="checkwrap"><input id="use-centers" type="checkbox" '+(!draft.measured?'checked':'')+'>用 A 选点中心建表</label></div>'+
    '<p id="probe-info">'+(draft.measured?'已导入 '+esc(draft.measurementName)+' · '+draft.measured.length+' 根针。':'尚未导入针表。')+'</p>'+
    '<div class="actions">'+act('close','取消')+'<button id="apply" class="primary">开始复核 '+icon('arrow')+'</button></div></section><div id="picker" hidden></div>',true);
  function pair(v=''){
    const row=document.createElement('div');row.className='datum';
    const [x,y]=Array.isArray(v)?v:[v,v];
    row.innerHTML='<input list="old-keys" aria-label="旧板基准" value="'+esc(x)+'" placeholder="旧板焊盘键">'+icon('arrow')+
      '<input list="new-keys" aria-label="新版基准" value="'+esc(y)+'" placeholder="新版焊盘键"><button class="icon-btn" aria-label="删除基准对">'+icon('x')+'</button>';
    row.querySelector('button').onclick=()=>{hideMounts();row.remove();};$('datum-list').append(row);
  }
  function loadPairs(d){
    $('datum-list').replaceChildren();for(const v of d)pair(v);
    for(let i=d.length;i<3;i++)pair();
  }
  const hideMounts=mountEditor(a,b,loadPairs);
  loadPairs(p.datums??[]);
  for(const letter of ['a','b'])$('pick-'+letter).onclick=()=>{
    hideMounts();
    try{
      const datums=all('.datum',$('datum-list')).map(r=>all('input',r).map(el=>el.value));
      const element=$(letter==='a'?'src-pads':'dst-pads');
      const list=PF.plan.parseSelection(element.value);
      startPicker(letter,a,b,datums,list,(pairs,keep)=>{
        loadPairs(pairs);
        if(keep!==null)element.value=keep;
      });
    }catch(e){failDialog(e);}
  };
  $('add-pair').onclick=()=>{hideMounts();pair();};
  $('suggest').onclick=()=>{hideMounts();loadPairs(PF.plan.datumSuggestions(a,b));};
  $('old-pads').onclick=()=>download('A-pads.csv',PF.exports.padCSV(a),'text/csv');
  $('new-pads').onclick=()=>download('B-pads.csv',PF.exports.padCSV(b),'text/csv');
  $('replace-measured').onchange=e=>{$('use-centers').checked=!e.target.files[0]&&!draft.measured;};
  const submit=$('apply');
  submit.onclick=async()=>{
    submit.disabled=true;
    try {
      const datums=all('.datum',$('datum-list')).map(row=>{
        const [x,y]=all('input',row).map(e=>e.value);
        if(!x||!y)throw Error('请填全每对定位基准，或删除空行。');
        return x===y?x:[x,y];
      });
      if(datums.length<3||datums.length>128)throw Error('请提供 3 至 128 对定位基准。');
      const cfgNum=(k,min=0)=>numberOr($('cfg-'+k).value,min);
      const pads=id=>PF.plan.parseSelection($(id).value);
      const cfg={datums,requireRoundHoles:$('cfg-holes').checked,sources:pads('src-pads'),targets:pads('dst-pads'),radiusMm:cfgNum('radius'),
        toleranceMm:cfgNum('tol'),datumLimitMm:cfgNum('limit'),maxMoveMm:cfgNum('move'),minPitchMm:cfgNum('pitch'),
        moveStepMm:cfgNum('step'),inheritedMaskInsetMm:$('cfg-mask').value===''?null:cfgNum('mask')};
      PF.plan.validatePlan(cfg);
      const replacement=$('replace-measured').files[0],centers=$('use-centers').checked;
      const initial={};
      const pins=centers?null:replacement?PF.csv.parseProbes(await readLocal(replacement,4194304,initial)):draft.measured;
      if(!centers&&!pins)throw Error('请导入一份针表，或勾选按旧板选点中心建表。');
      if(!$('dialog').open||!submit.isConnected)return;
      const state={a,b,plan:cfg,measured:pins,measurementName:centers?'':replacement?.name||draft.measurementName,
        measurementSha256:centers?undefined:replacement?initial.sha256:draft.measurementSha256,selected:draft.selected};
      closeModal();custom=state;setCase('custom');
    }catch(e){failDialog(e);}
    finally{submit.disabled=false;}
  };
}

function contentionDiagram(g){
  if(g.pins.length>7||g.targets.length>6||[...g.pins,...g.targets].some(k=>k.length>12))return '';
  const h=44+g.pins.length*48,w=440;
  const y=(i,n)=>32+(h-40)*(i+.5)/n;
  const heads='font-weight="650"';
  const art=['<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="原针和新版候选的分配关系">'+
    textAt(87,23,'旧治具针号','#bfdbcb',13,'middle',heads)+textAt(w-87,23,'新版候选焊盘','#bfdbcb',13,'middle',heads)];
  for(const [i,list] of g.choices.entries())for(const j of list){
    const assigned=g.assigned[j]===g.pins[i],ta=y(i,g.pins.length),tb=y(j,g.targets.length);
    const color=assigned?'#c6fa80':'#ffb36d';
    art.push('<path d="M151 '+ta+' C213 '+ta+' 227 '+tb+' 289 '+tb+'" fill="none" stroke="'+color+
      '" stroke-width="'+(assigned?3:2)+'" '+(assigned?'':'stroke-dasharray="5 5"')+'/>');
  }
  function node(label,x,cy,color){
    art.push(rect({x,y:cy},128,32,7,'fill="#11342d" stroke="'+color+'" stroke-width="1.4"'));
    art.push(textAt(x,cy+5,label,color,15,'middle',heads));
  }
  g.pins.forEach((id,i)=>node(id,87,y(i,g.pins.length),rowById.get(id).action?'#c6fa80':'#ffbb8f'));
  g.targets.forEach((key,i)=>node(key,w-87,y(i,g.targets.length),'#effcf3'));
  return '<div class="contention-map">'+art.join('')+'</svg><span>实线为本次分配，虚线为未选候选</span></div>';
}
function openContention(){
  const r=current();
  if(!r?.shortage)return;
  const g=report.shortages[r.shortage-1];
  const preview=g.pins.slice(0,160).map((id,i)=>{
    const a=rowById.get(id).action,keys=g.choices[i];
    const available=keys.slice(0,12).map(j=>g.targets[j]).join('、')+(keys.length>12?' … 共 '+keys.length+' 个':'');
    return '<tr><th><button data-jump="'+rowIndices.get(id)+'" class="text-btn">'+esc(id)+icon('next')+'</button></th><td>'+
      esc(available)+'</td><td>'+esc(a?a.target+' · '+modeLabel[a.mode]:'无建议')+'</td></tr>';
  });
  const clipped=preview.length<g.pins.length||g.choices.some(v=>v.length>12);
  modal('候选争用 · '+g.net+' · '+sideNames[g.side],
    '<p>这组 <b>'+g.pins.length+' 根针</b>合起来只能选 <b>'+g.targets.length+' 个不同焊盘</b>。一个焊盘只能分给一根针。即使重新分配，至少还有 <b class="ink-none">'+g.shortfall+' 根</b>拿不到落点。</p>'+
    contentionDiagram(g)+'<div class="table-wrap choices"><table><thead><tr><th>查看针号</th><th>候选焊盘</th><th>本次分配</th></tr></thead><tbody>'+
    preview.join('')+'</tbody></table></div>'+(clipped?'<p>此处只列部分候选，完整分组在 JSON 的 shortages 中。</p>':'')+
    '<p>这里只统计原位占用后，通过本次选点、行程和接触检查的移针候选。针距冲突还可能减少分配。请核对是否另有允许接触的同面同网焊盘，或评估改版增加测试点。</p>'+
    '<div class="actions">'+act('close','返回')+
    (r.screen?.minimum?.travelMm>0?act('reach','对照最短行程','secondary','chart'):'')+
    act('config','核对允许的落点','primary','sliders')+'</div>');
}
