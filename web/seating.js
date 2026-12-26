// Separate replay: both dowels and every needle follow one rigid motion.
// The chosen plan, base table, masks and normal exports remain unmodified.
const seatLower=x=>x<.00001?'大于 0，显示精度不足':'≥ '+concise(Math.floor(x*1e5)/100,2)+' μm';
const seatMargins=rec=>rec.rows.flatMap(row=>[row.old.lowerMm,row.next.lowerMm]);
const seatTone=state=>state==='COVERED'?'good':state==='REVIEW'?'wait':'bad';
const seatWord=state=>PF.seating.seatLabels[state];
const seatText=(p,n=6)=>fixed(p.x,n)+', '+fixed(p.y,n);

function seatMap(rec,choices,row,side){
  const w=rec.windows[side],old=side==='old';
  const list=old?boardA.pads:boardB.pads;
  const set=new Set(choices.map(q=>old?q.key:q.next));
  const holes=list.filter(p=>set.has(p.key));
  const items=[...holes,...rec.rows.map(q=>q[side].center)];
  const bounds=key=>items.reduce(([a,b],q)=>[Math.min(a,q[key]),Math.max(b,q[key])],[Infinity,-Infinity]);
  const [left,right]=bounds('x'),[bottom,top]=bounds('y');
  const k=Math.min(266/(right-left||1e-8),124/(top-bottom||1e-8));
  const X=p=>150+k*(p.x-(left+right)/2),Y=p=>86-k*(p.y-(bottom+top)/2);
  const circle=(p,r,attr)=>'<circle cx="'+X(p)+'" cy="'+Y(p)+'" r="'+r+'" '+attr+'/>';
  const [a,b]=w.holes;
  const line='<path d="M '+X(a)+' '+Y(a)+' L '+X(b)+' '+Y(b)+'" stroke="#bde968" stroke-width="2" stroke-dasharray="6 4"/>';
  const dots=rec.rows.map(q=>{
    const t=q[side],color={COVERED:'#6ad6b8',REVIEW:'#ffc35e',OUTSIDE:'#ff8a73'}[t.state];
    return circle(t.center,rec.total>80?2:4.2,'fill="'+color+'"');
  }).join('');
  const pins=holes.map(p=>{
    const selected=w.holes.some(h=>h.pad===p.key);
    const label=p.key.length<=12?p.key:p.key.slice(0,9)+'…';
    const x=Math.max(17,Math.min(283,X(p)));
    return circle(p,7,'fill="#0b2b27" stroke="'+(selected?'#d1f88d':'#7c9d91')+'" stroke-width="1.5"')+
      (selected?circle(p,4,'fill="#cdf680"'):'')+
      (holes.length<=6||selected?'<text x="'+x+'" y="'+(Y(p)+(Y(p)>85?19:-11))+'" text-anchor="'+
       (x<65?'start':x>235?'end':'middle')+'" font-size="11" fill="'+(selected?'#d1f88d':'#b1c9c3')+'">'+esc(label)+'</text>':'');
  }).join('');
  return '<svg viewBox="0 0 300 172" role="img" aria-label="当前板的定位基线和目标焊盘分布，白圈标出所选针位">'+
    line+dots+pins+circle(row[side].center,8.1,'stroke="white" stroke-width="1.45" fill="none"')+'</svg>';
}

// Find an edge on the actual rounded opening for the magnifier.
// All calculations and the numeric readout still come from the engine.
function seatEdge(b,p){
  const a=b.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const x=(p.x-b.x)*c+(p.y-b.y)*s,y=(p.y-b.y)*c-(p.x-b.x)*s;
  const u=Math.abs(x)-b.w/2+b.r,v=Math.abs(y)-b.h/2+b.r;
  const d=Math.hypot(Math.max(u,0),Math.max(v,0));
  const i=(x<0?-1:1)*(d?Math.max(u,0)/d:Number(u>=v));
  const j=(y<0?-1:1)*(d?Math.max(v,0)/d:Number(u<v));
  const h=PF.geometry.clearance(b,p);
  return {x:p.x+h*(c*i-s*j),y:p.y+h*(s*i+c*j)};
}

function seatGlyph(p,h){
  const k=h.gapMm>1e-8?14/h.gapMm:0;
  return '<svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">'+
    '<circle cx="19" cy="19" r="14" fill="#fff" stroke="#4a8c78" stroke-width="1.3"/>'+
    '<path d="M5 19h28 M19 5v28" stroke="#bad3c7" stroke-dasharray="2 2"/>'+
    '<circle cx="'+(19+k*(p.x-h.x))+'" cy="'+(19-k*(p.y-h.y))+'" r="3" fill="#074938"/></svg>';
}

function seatDisk(row,r,pose,zoom=false){
  const pad={...r.center,w:r.widthMm,h:r.heightMm,r:r.cornerMm,angle:r.angle,inset:r.insetMm};
  const point=PF.registration.transform(pose.transform,row.fixture);
  const margin=PF.geometry.contact(pad,point,r.requiredMm);
  const box=PF.geometry.erode(pad,r.insetMm);
  if(!box)throw new Error('可接触区域为空，请核对焊盘。');
  // A single scale for both translation endpoints. Centre the view on
  // the pad. Draw the actual size of the missed crescent, with no warp.
  const d=PF.registration.distance(r.quickDisk.center,pad)+r.quickDisk.radiusMm;
  const k=76/Math.max(.00001,Math.max(box.w,box.h)/2+(Math.SQRT2-1)*(Math.min(box.w,box.h)/2-box.r),d+r.requiredMm);
  const X=p=>150+k*(p.x-pad.x),Y=p=>86-k*(p.y-pad.y);
  const rect=attr=>'<rect x="'+(150-k*box.w/2)+'" y="'+(86-k*box.h/2)+'" width="'+k*box.w+'" height="'+k*box.h+
    '" rx="'+k*box.r+'" transform="rotate('+(-box.angle)+' 150 86)" '+attr+'/>';
  const disk=(rad,attr)=>'<circle cx="'+X(point)+'" cy="'+Y(point)+'" r="'+k*rad+'" '+attr+'/>';
  // Keep a fixed focus at the counterexample's edge when replaying.
  const focus=seatEdge(box,r.witness?.point||point);
  const group=zoom?'translate(150 86) scale(12) translate('+(-X(focus))+' '+(-Y(focus))+')':'';
  const plot='<svg viewBox="0 0 300 172" role="img" aria-label="指定焊盘可用区、针尖和误差圆，红色为越界部分">'+
    '<defs><mask id="seat-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="172">'+
    '<rect width="300" height="172" fill="white"/>'+rect('fill="black"')+'</mask></defs>'+
    '<g transform="'+group+'">'+rect('fill="#a56a38" stroke="#fac28b" stroke-width="'+(zoom ? 0.11:1.3)+'"')+
    '<path d="M 144 86 h12 M150 80 v12" fill="none" stroke="#ffdcaa" stroke-width="1.2"/>'+
    disk(r.requiredMm,'stroke="#fcfafa" fill="#fff" fill-opacity=".14" stroke-width="'+(zoom ? 0.12:1)+'" stroke-dasharray="'+(zoom?'.48 .3':'3 2')+'"')+
    disk(row.radiusMm,'fill="#164f48" stroke="#8defd1" stroke-width="'+(zoom ? 0.12:1.45)+'"')+
    disk(r.requiredMm,'mask="url(#seat-cut)" fill="#ff694c" stroke="#ff7955" stroke-width="'+(zoom ? 0.08:1)+'"')+
    '<path d="M '+(X(point)-4)+' '+Y(point)+' h8 M '+X(point)+' '+(Y(point)-4)+' v8" stroke="#f1fff9" stroke-width="1.25"/>'+
    '</g></svg>';
  return {plot,margin,point};
}

function seatBanner(rec){
  const {state,counts,total,windows:{old,next}}=rec;
  const passed=state==='COVERED';
  const message=!counts?state==='NO_FIT'?'圆销无法装入':'孔距接近计算精度边界':
    passed?'所选接触面均有余量':(counts.outside?counts.outside+' 根存在越界姿态':'')+
    (counts.review?(counts.outside?'，':'')+counts.review+' 根待复核':'');
  const hint=counts?(passed?'两版全范围余量 '+seatLower(Math.min(...seatMargins(rec))):
    '仅统计在两版都已证实覆盖的针位'):'未计算针位覆盖';
  return '<div role="status" class="art-banner '+(passed?'':'bad')+'"><div><strong>'+message+
    '</strong><small>'+hint+'</small></div><div><b>'+(counts?counts.covered+' / '+total:'—')+
    '</b><small>'+(counts?'两版覆盖':'停止')+'</small></div></div>'+
    (counts?'':[old,next].map((w,i)=>'<p><strong>'+(i?'新版':'旧板')+'</strong>　'+
      (w.fits?'可装入':w.reason==='DIAMETER'?'销的直径大于孔径':w.reason==='SPAN'?'孔距差大于两处径向间隙之和':'距相切太近，待复核')+
      '。径向间隙 '+w.holes.map(h=>esc(h.pad)+' '+artMicro(h.gapMm)).join('，')+'。孔距差 '+artMicro(w.mismatchMm)+'。</p>').join(''));
}


function seatView(rec,choices){
  const panel=$('seat-panel');
  let index=rec.rows.findIndex(r=>r.state===rec.state);
  if(index<0)index=0;
  const firstSide=row=>row.next.state===row.state?'next':'old';
  let side=firstSide(rec.rows[index]);
  panel.innerHTML='<div class="art-nav"><label>逐针查看<select id="seat-pin" aria-label="逐针查看">'+rec.rows.map((r,i)=>
      option(i,r.id+' · '+seatWord(r.state),i===index)).join('')+
    '</select></label><div class="art-switch" role="group" aria-label="查看哪一版">'+
      artPill('data-seat-side',0,'旧板',false)+artPill('data-seat-side',1,'新版',true)+
    '</div></div><div id="seat-focus"></div>';
  function refresh(){
    const row=rec.rows[index],r=row[side],w=rec.windows[side],host=$('seat-focus');
    const pose=!!r.witness;
    for(const [i,button] of all('[data-seat-side]').entries())button.setAttribute('aria-pressed',String(side===(i?'next':'old')));
    const status=r.state==='COVERED'?'余量下界 '+seatLower(r.lowerMm):
      r.state==='OUTSIDE'?'有一处越界 '+artMicro(-r.witness.marginMm):'结论待复核';
    const note=r.state==='REVIEW'?'尚未覆盖所有姿态，也未找到越界姿态。图中只显示一处可行位置。':
      pose?'拖动滑块，观察同一套针和圆销一起移动。终点是找到的越界位置之一，未必最差。':
      (r.basis==='GLOBAL'?'用两处间隙合并出的圆覆盖所有针心。':'分段核对了整个角度范围，共检查 '+r.testedIntervals+' 段。')+
      '图中取基线平行时的一个位置。';
    host.innerHTML='<div class="seat-head"><b>'+esc(row.id)+' · '+esc(row.net)+'</b><span class="'+seatTone(r.state)+'">'+esc(status)+
      '</span></div><div class="seat-pair"><div class="seat-plot">'+seatMap(rec,choices,row,side)+
      '<small>黄线定位　白圈选中</small></div><div class="seat-plot"><div id="seat-local"></div>'+
      (pose?'<button id="seat-zoom" aria-pressed="false" aria-label="放大越界边缘十二倍">×12</button>':'')+
      '<small id="seat-legend">绿圈针尖　虚线含误差</small></div></div>'+
      (pose?'<div class="seat-path"><button id="seat-start" class="secondary">起点</button>'+
        '<input aria-label="回放装夹偏移" type="range" min="0" max="100" step="1" value="100" id="seat-slider">'+
        '<button id="seat-end" class="secondary">越界位置</button></div>':'')+
      '<div id="seat-reads"></div><p>'+esc(note)+' 小圆表示销心可移动的范围，点表示销心。</p>'+
      '<details class="seat-calc"><summary>复核孔距、坐标和误差</summary>'+
      kv('显示的板',boardLabel(side==='old'?boardA:boardB,side==='old'?boardB:boardA))+
      kv('目标焊盘（俯视）',r.pad+' · '+sideNames[r.side])+
      kv('阻焊内缩',artMm(r.insetMm)+(r.maskAssumed?'（按配置假设）':''))+
      kv('治具针心 / mm',seatText(row.fixture))+kv('焊盘中心 / mm',seatText(r.center))+
      kv('针尖半径 ＋ 其余误差',artMm(row.radiusMm)+' ＋ '+artMm(rec.spec.otherMm))+
      kv('销距 / 孔距',artMm(w.spanMm)+' / '+artMm(w.holeSpanMm))+
      kv('基线夹角 / 可偏转范围',fixed(w.baseAngleDeg,6)+'° / ±'+fixed(w.limitDeg,6)+'°')+
      w.holes.map((h,i)=>kv('销 '+(i+1)+' · 孔径 / 销径',h.pad+'　'+artMm(h.diameterMm)+' / '+artMm(w.dowels[i].diameterMm))+
        kv('径向间隙',artMicro(h.gapMm))).join('')+'<div id="seat-coords"></div></details>';
    const read=(key,value,bad=false)=>'<div><span>'+esc(key)+'</span><b class="'+(bad?'bad':'')+'">'+esc(value)+'</b></div>';
    const slider=$('seat-slider');
    let zoom=false;
    const show=()=>{
      try{
        const pct=pose?Number(slider.value):0;
        const live=pose?PF.seating.seatTravel(w,r.witness,pct/100):PF.seating.referenceSeat(w);
        const {plot,point,margin}=seatDisk(row,r,live,zoom);
        $('seat-local').innerHTML=plot;
        if(pose){
          $('seat-zoom').setAttribute('aria-pressed',String(zoom));
          $('seat-zoom').textContent=zoom?'全貌':'×12';
          $('seat-zoom').setAttribute('aria-label',zoom?'恢复焊盘全貌':'放大越界边缘十二倍');
          $('seat-legend').textContent=zoom?'边缘 ×12　红色越界':'绿圈针尖　虚线含误差';
        }
        if(slider)slider.setAttribute('aria-valuetext','回放 '+pct+'%，当前余量 '+artMicro(margin));
        $('seat-reads').innerHTML=read('此处余量',artMicro(margin),margin<0)+read('相对转角',signed(live.relativeDeg,5)+'°')+
          live.seats.map((q,i)=>'<div class="seat-gap">'+seatGlyph(q,w.holes[i])+read(q.key+' 销边余隙',artMicro(Math.max(0,q.slackMm)))+'</div>').join('');
        $('seat-coords').innerHTML=kv('当前针心 / mm',seatText(point,8))+
          live.seats.map((q,i)=>kv('当前销 '+(i+1)+' 中心 / mm',seatText(q,8))).join('');
      }catch(e){
        for(const id of ['seat-local','seat-reads','seat-coords'])$(id).replaceChildren();
        failDialog(e);
      }
    };
    if(slider){
      slider.oninput=show;
      $('seat-zoom').onclick=()=>{zoom=!zoom;show();};
      $('seat-start').onclick=()=>{slider.value=0;show();};
      $('seat-end').onclick=()=>{slider.value=100;show();};
    }
    show();
  }
  for(const [i,b] of all('[data-seat-side]').entries())b.onclick=()=>{side=i?'next':'old';refresh();};
  $('seat-pin').onchange=()=>{index=Number($('seat-pin').value);side=firstSide(rec.rows[index]);refresh();};
  refresh();
}


// Only the packaged A/E lesson gets preset hardware. Imported boards
// always start with blank inputs, including the non-dowel error term.
function openSeating(lesson=false){
  if(!fixture||replaySource)return;
  const api=PF.seating,choices=api.seatChoices(boardA,boardB,plan);
  const lab=scenario==='2'&&!measured&&JSON.stringify(plan)===JSON.stringify({...PF.plan.defaults,...samplePlan});
  if(choices.length<2){
    modal('试算两销装夹','<p>两版至少要有两对已匹配的同心非金属化圆孔。请在基准设置中核对孔型、镀层和对应关系。</p>');
    return;
  }
  const pick=i=>'<label class="field">定位孔 '+i+' · 旧 → 新<select id="seat-key-'+i+'">'+
    '<option value="">请选择</option>'+choices.map((q,j)=>option(j,q.key+' → '+q.next+'　⌀'+concise(q.oldHoleMm)+' / '+concise(q.newHoleMm))).join('')+
    '</select></label>'+inputNumber('seat-d-'+i,'圆销 '+i+' 直径 / mm','','必填');
  const units='<div class="seat-inputs">'+pick(1)+pick(2)+inputNumber('seat-rest','其余径向误差 / mm','','必填')+
    '<button class="primary" id="seat-run">按输入试算</button></div>'+
    '<p>尺寸按图纸填写。两根直圆销的中心固定在旧板标称孔心。请单列针尖半径以外、已扣除销孔游隙的径向误差，本次计算用它替换原公差项。原针表不变。</p>';
  const presets='<div class="art-switch seat-presets" role="group" aria-label="切换示例销位或尺寸">'+
    artPill('data-seats',0,'同边 H1＋H2',false)+artPill('data-seats',1,'对角 H2＋H3',false)+artPill('data-seats',2,'换粗销',false)+'</div>'+
    '<p id="seat-intro"></p><details id="seat-edit"><summary>自选两个孔，修改圆销尺寸</summary>'+units+'</details>';
  modal('试算两销装夹',(lab?presets:units)+'<div id="seat-output"></div>'+
    '<p class="seat-limit">只检查两根圆销允许的平面刚体运动，以及指定焊盘与设计开窗。邻近网络、走线、夹紧变形和实物公差仍需另查。</p>',true);
  const output=$('seat-output');
  const key=i=>$('seat-key-'+i),diam=i=>$('seat-d-'+i),rest=$('seat-rest');
  let active=null;
  const clear=()=>{
    output.replaceChildren();$('form-error').textContent='';
    if(lab){
      for(const b of all('[data-seats]'))b.setAttribute('aria-pressed','false');
      $('seat-intro').textContent='尺寸或孔位已更改。请按输入重新试算。';
    }
    active=null;
  };
  function show(rec,preset){
    active=rec;
    if(lab){
      for(const [i,b] of all('[data-seats]').entries())b.setAttribute('aria-pressed',String(i===preset));
      const spec=rec.spec;
      $('seat-intro').textContent='示例假设　孔径 2.794 mm，销径 '+
        (spec.diametersMm[0]===spec.diametersMm[1]?spec.diametersMm[0]:spec.diametersMm.join(' / '))+
        ' mm，另计径向误差 '+spec.otherMm+' mm。16 根共针的坐标不变。';
    }
    output.innerHTML=seatBanner(rec)+'<div id="seat-panel"></div>'+(lab?'<div id="seat-options"></div>':'')+
      '<div class="actions"><button class="secondary" id="seat-json">装夹记录 JSON</button>'+act('close','返回','primary')+'</div>';
    if(rec.rows.length)seatView(rec,choices);
    if(lab)seatCompare();
    $('seat-json').onclick=()=>{
      if(rec===active)download('ProbeFit-seating.json',prettyJSON(rec),'application/json');
    };
  }
  const trial=(keys,diametersMm,otherMm)=>{
    const rec=api.checkSeating(boardA,boardB,plan,measured,{keys,diametersMm,otherMm});
    if(measured)rec.originalFile={file:measurementName,sha256:measurementSha256};
    return rec;
  };
  const run=(preset=-1)=>{
    clear();
    try{
      const use=[1,2].map(i=>choices[key(i).value]);
      if(use.some(q=>!q))throw new Error('请选择两个定位孔。');
      const record=trial(use.map(q=>q.key),[1,2].map(i=>numberOr(diam(i).value)),numberOr(rest.value));
      show(record,preset);
    }catch(e){clear();failDialog(e);}
  };
  const load=(keys,d1,d2,other,preset)=>{
    [1,2].forEach(i=>{key(i).value=choices.findIndex(p=>p.key===keys[i-1]);diam(i).value=i===1?d1:d2;});
    rest.value=other;
    $('seat-edit').open=false;
    run(preset);
  };
  function seatCompare(){
    const root=$('seat-options');
    root.innerHTML='<details class="seat-calc"><summary>按这组尺寸，比较全部六种孔位</summary>'+
      '<p>点一行查看该组合。若两销尺寸不同，编号较小的孔配销 1。正数是余量下界，不能按它推断实际最小余量的高低。</p><div class="seat-six"></div></details>';
    root.firstChild.ontoggle=()=>{
      const box=root.querySelector('.seat-six');
      if(!root.firstChild.open||box.childElementCount||!active)return;
      const {diametersMm:d,otherMm:mm}=active.spec;
      try{
        for(let i=1;i<=3;i++)for(let j=i+1;j<=4;j++){
          const keys=['H'+i,'H'+j],rec=trial(keys,d,mm);
          const line=document.createElement('button');
          const same=keys.every((q,n)=>q===active.spec.keys[n]);
          const caption=rec.state==='COVERED'?seatLower(Math.min(...seatMargins(rec))):seatWord(rec.state);
          line.className=seatTone(rec.state);
          line.setAttribute('aria-pressed',String(same));
          line.innerHTML='<span>'+keys.join(' ＋ ')+'</span><span>'+(rec.counts?rec.counts.covered+' / '+rec.total:'—')+'</span><b>'+caption+'</b>';
          line.onclick=()=>{
            load(keys,...d,mm,-1);
            $('dialog-body').scrollTop=0;
          };
          box.append(line);
        }
      }catch(e){box.replaceChildren();failDialog(e);}
    };
  }
  for(const c of all('.seat-inputs input,.seat-inputs select'))c.oninput=clear;
  $('seat-run').onclick=()=>run();
  if(lab){
    const preset=i=>load(i===0?['H1','H2']:['H2','H3'],i===2?2.8:2.7,i===2?2.8:2.7,.1,i);
    for(const [i,b] of all('[data-seats]').entries())b.onclick=()=>preset(i);
    if(lesson)preset(0);
    else{
      $('seat-edit').open=true;
      $('seat-intro').textContent='请填入尺寸，或点上方任一示例。';
    }
  }
}
