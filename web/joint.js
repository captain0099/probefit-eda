function jointPitchButtons(minimum){
  return '<div class="step-trial joint-pitch" role="group" aria-label="比较双针最小间距"><span>针距 mm</span>'+
    [4.20,4.24,4.245,4.247].map(n=>'<button data-joint-pitch="'+n+'" aria-pressed="'+(minimum===n)+'">'+
      (n===4.2?'4.20':n)+'</button>').join('')+'</div>';
}
function jointButton(r){
  const item=report.allocation.pairs[r.pairCheck-1];
  return '<button class="joint-link" data-do="joint">'+icon('chart')+'<span>双针联调 · 查看组合</span><b>'+
    item.eligible+' / '+item.combinations+'</b>'+icon('next')+'</button>';
}

// Reconstruct both lists from the prepared boards on demand, using the
// solver's own clipping, isolation and pair tests. The report need not
// store thousands of intermediate coordinates. Large sets stay tabular.
function jointCloud(a,b,plan,pins,info,pair){
  if(Math.max(...pair.counts)>300||!pair.combinations)return null;
  const {A,B,cfg,fit}=PF.plan.prepare(a,b,plan,pins);
  const old=PF.contacts.contactIndex(A),next=PF.contacts.contactIndex(B);
  const dots=[[],[]],step=cfg.moveStepMm;
  const requests=info.map((r,i)=>{
    const oldPad=A.index.get(r.source),target=B.index.get(pair.targets[i]);
    const accept=(p,q)=>{
      if(!PF.contacts.isolated(old,oldPad,q,r.needA)||!PF.contacts.isolated(next,target,p,r.needB))return false;
      dots[i].push({point:p,fixture:q,i:Math.round((q.x-r.x)/step),j:Math.round((q.y-r.y)/step)});
      return true;
    };
    return {oldPad,target,fit,origin:r,needA:r.needA,needB:r.needB,step,travel:cfg.maxMoveMm,others:[],accept};
  });
  const proof=PF.paired.jointLanding(requests[0],requests[1],cfg.minPitchMm);
  if(!proof||proof.eligible!==pair.eligible||dots.some((list,i)=>list.length!==pair.counts[i]))return null;
  const free=dots[0].map(u=>dots[1].map(v=>distance(u.point,v.point)>=cfg.minPitchMm-PF.geometry.EPS));
  const find=positions=>dots.map((list,i)=>list.findIndex(pt=>distance(pt.fixture,positions[i])<1e-8));
  const first=find(pair.before),chosen=pair.afterMm===null?null:find(info.map(r=>r.action.fixture));
  if([...first,...(chosen??[])].some(k=>k<0))return null;
  const valid=[];
  let farthest=null,maximum=0;
  for(const [i,u] of dots[0].entries())for(const [j,v] of dots[1].entries()){
    if(free[i][j])valid.push([i,j]);
    const d=distance(u.point,v.point);
    if(!farthest||d>maximum){maximum=d;farthest=[i,j];}
  }
  if(valid.length!==pair.eligible||Math.abs(maximum-pair.maximumMm)>1e-9)return null;
  return {dots,free,first,chosen,valid,farthest};
}

function jointView(cloud,info,pair){
  let selection=[...(cloud.chosen??cloud.farthest)];
  const cursor=()=>cloud.valid.findIndex(([i,j])=>selection[0]===i&&selection[1]===j);
  const {dots,free}=cloud;
  const ranges=dots.map(list=>{
    const xs=list.map(d=>d.i),ys=list.map(d=>d.j);
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    return {i:x+w/2,j:y+h/2,w,h};
  });
  const scale=Math.min(24,180/Math.max(...ranges.map(o=>o.w)),212/Math.max(...ranges.map(o=>o.h)));
  const radius=Math.min(6,Math.max(1,scale*.34));
  function draw(i){
    const acc=i===0?free.map(q=>q.some(Boolean)):free[selection[0]];
    const out=dots[i].map((v,k)=>{
      const x=110+scale*(v.i-ranges[i].i),y=120-scale*(v.j-ranges[i].j);
      const title='X '+v.i+' / Y '+v.j+' 步';
      const color=acc[k]?'#c7fa74':'#568076';
      return '<g><title>'+title+'</title>'+circle(x,y,radius,'fill="'+color+'"')+
        (k===selection[i]?circle(x,y,radius+3.5,'fill="none" stroke="#ffb469" stroke-width="2.7"'):'')+'</g>';
    });
    const number=acc.filter(Boolean).length;
    return '<b>'+esc(info[i].id)+'</b><svg viewBox="0 0 220 240" role="img" aria-label="针心可选位置">'+
      out.join('')+'</svg><span>'+(i?'能与左侧搭配 ':'能找到搭配 ')+number+' / '+acc.length+'</span>';
  }
  const host=$('joint-cloud');
  const controls=all('select',host);
  function redraw(){
    const u=dots[0][selection[0]],v=dots[1][selection[1]],ok=free[selection[0]][selection[1]];
    for(let k=0;k<2;k++){
      const box=host.querySelector('[data-set="'+k+'"]');
      box.innerHTML=draw(k);controls[k].value=String(selection[k]);
    }
    const meter=$('joint-meter');
    meter.classList.toggle('short',!ok);
    const dx=Math.abs(u.fixture.x-v.fixture.x),dy=Math.abs(u.fixture.y-v.fixture.y);
    meter.innerHTML='<span>X 相差 '+concise(dx,8)+'　Y 相差 '+concise(dy,8)+' mm</span>'+
      '<b>相距 '+concise(distance(u.point,v.point),9)+' mm　'+(ok?'满足':'小于')+' '+concise(pair.minimumMm,8)+' mm</b>';
    if(cloud.valid.length)$('joint-position').textContent=ok?'第 '+(cursor()+1)+' / '+pair.eligible+' 组':'浏览 '+pair.eligible+' 组';
  }
  for(const [i,list] of dots.entries()){
    controls[i].innerHTML=list.map((v,k)=>option(k,'X '+v.i+' / Y '+v.j+' 步')).join('');
    controls[i].onchange=()=>{selection[i]=Number(controls[i].value);redraw();};
    const view=host.querySelector('[data-set="'+i+'"]');
    view.onclick=ev=>{
      const svg=view.querySelector('svg');
      if(!svg.contains(ev.target))return;
      const q=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(svg.getScreenCTM().inverse());
      let best=18,chosen;
      for(const [k,v] of list.entries()){
        const d=Math.hypot(q.x-110-(v.i-ranges[i].i)*scale,q.y-120+(v.j-ranges[i].j)*scale);
        if(d<best){best=d;chosen=k;}
      }
      if(chosen!==undefined){selection[i]=chosen;redraw();}
    };
  }
  $('joint-first').onclick=()=>{selection=[...cloud.first];redraw();};
  $('joint-chosen').onclick=()=>{selection=[...(cloud.chosen??cloud.farthest)];redraw();};
  if(cloud.valid.length){
    const move=delta=>{
      const index=cursor(),n=cloud.valid.length;
      const next=index<0?(delta>0?0:n-1):(index+delta+n)%n;
      selection=[...cloud.valid[next]];redraw();
    };
    $('joint-prev').onclick=()=>move(-1);$('joint-next').onclick=()=>move(1);
  }
  redraw();
}

function openJoint(){
  const r=current();
  if(!r?.pairCheck)return;
  const item=report.allocation.pairs[r.pairCheck-1],info=item.ids.map(id=>rowById.get(id));
  let cloud;
  try{cloud=jointCloud(boardA,boardB,plan,measured,info,item);}catch{cloud=null;}
  const graphic=cloud?'<div id="joint-cloud"><div class="joint-dots"><div data-set="0"></div><div data-set="1"></div></div>'+
    '<div id="joint-meter" role="status"></div>'+
    (item.eligible?'<div class="joint-browse"><button id="joint-prev" class="secondary">上一组</button>'+
      '<strong id="joint-position" aria-live="polite"></strong><button class="secondary" id="joint-next">下一组</button></div>':'')+
    '<div class="joint-selection">'+info.map(r=>
      '<select aria-label="'+esc(r.id)+' 相对步数"></select>').join('')+'</div>'+
    '<div class="joint-selection"><button id="joint-first" class="secondary">各自单独选点</button>'+
    '<button id="joint-chosen" class="primary">'+(cloud.chosen?'联调结果':'看最远组合')+'</button></div>'+
    '<p>每个点是一个两版都能接触的位置，两图分别放大，向右为 X 正向，向上为 Y 正向。橙圈是当前选点。左图亮点至少有一种搭配，右图亮点能和左图选中的位置搭配。浏览组合、点图和修改步数只比较两针间距，不改针表。</p></div>':'';
  const top=scenario==='paired'&&!replaySource?jointPitchButtons(plan.minPitchMm):'';
  modal('双针联调 · '+item.ids.join(' / '),top+
    '<section class="joint-summary"><b>'+item.eligible+' / '+item.combinations+'</b><span>组合满足这两针的间距</span></section>'+
    '<p>'+esc(PF.paired.pairNote(item))+'</p>'+graphic+
    '<h3>怎样得到这些组合</h3><p>步距 '+concise(item.stepMm,6)+' mm。两根针分别有 '+item.counts.join(' 和 ')+
    ' 个位置通过行程、两版接触和邻网等检查。逐个组合核对这两针的间距，'+
    (item.maximumMm===null?'没有组合可选。':'最远约 '+concise(item.maximumMm,9)+' mm。')+
    '采用的建议还要避开其他同面针。优先提高四个接触余量中的最小值，余量相同时优先缩短合计行程。</p>'+
    '<p>范围限于指定的两对焊盘和当前步距。导出整套共针表还须通过全板回读。请另外核对实际装夹与工艺公差。</p>'+
    '<div class="actions">'+info.map(x=>'<button class="secondary" data-jump="'+rowIndices.get(x.id)+'">看 '+esc(x.id)+'</button>').join('')+
    act('close','返回','primary')+'</div>',true);
  if(cloud)jointView(cloud,info,item);
}
