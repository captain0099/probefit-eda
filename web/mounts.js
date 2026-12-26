// Top view, common scale. The two drawings are independent of the fit.
// Only the teaching example has a known, deliberately unchanged TP09.
function mountMaps(a,b,r,lesson){
  const extent=pts=>{
    const range=key=>[Math.min(...pts.map(p=>p[key])),Math.max(...pts.map(p=>p[key]))];
    const [left,right]=range('x'),[bottom,top]=range('y');
    return {x:(left+right)/2,y:(top+bottom)/2,w:right-left,h:top-bottom};
  };
  const boxes=[extent(r.from),extent(r.to)];
  const scale=Math.min(178/Math.max(...boxes.map(x=>x.w)),144/Math.max(...boxes.map(x=>x.h)));
  function one(board,list,index){
    const box=boxes[index],color=index?'#86f0d5':'#ffcc82';
    const map=p=>({x:126+(p.x-box.x)*scale,y:107-(p.y-box.y)*scale});
    const visible=p=>p.x>=5&&p.x<=247&&p.y>=4&&p.y<=210;
    const dots=board.pads.length>1500?'':board.pads.map(map).filter(visible)
      .map(p=>circle(p.x,p.y,2,'fill="#597d74"')).join('');
    const trace=lesson?board.outlines.map(o=>'<path d="'+linePath(o,map,true)+'" fill="#16473d" stroke="#609085"/>').join(''):'';
    const mark=lesson?map(board.pads.find(p=>p.key==='TP09')):null;
    const highlight=mark?circle(mark.x,mark.y,5,'fill="#d3fc66" stroke="#152c26" stroke-width="1.5"'):'';
    const glyphs=list.map((v,i)=>{
      const p=map(v),label=v.key.length<=5?v.key:'['+(i+1)+']';
      const selected=v.key===r.anchor?.[index];
      return '<g data-hole="'+i+'" data-side="'+index+'"><title>'+esc(v.key)+' · '+pos(v)+' mm · Ø '+concise(v.d,8)+' mm</title>'+
        circle(p.x,p.y,14,'fill="transparent" class="mount-hit"')+
        circle(p.x,p.y,7,'fill="'+(selected?color:'#092b26')+'" stroke="'+color+'" stroke-width="2.4"')+
        (selected?circle(p.x,p.y,11,'fill="none" stroke="'+color+'"'):'')+
        textAt(p.x,p.y+(p.y<107?-13:24),label,color,15,'middle','font-weight="700"')+'</g>';
    }).join('');
    return '<div class="mount-map"><b>'+(index?'B　新版':'A　旧板')+'</b>'+
      '<svg viewBox="0 0 252 214" role="img" aria-label="'+(index?'新版':'旧板')+'非金属化孔顶视图">'+
      trace+dots+highlight+glyphs+'</svg></div>';
  }
  return one(a,r.from,0)+one(b,r.to,1);
}

function markOffset(a,b,s){
  const u=a.pads.find(p=>p.key==='TP09'),v=b.pads.find(p=>p.key==='TP09');
  const theta=PF.registration.radians(s.angle);
  return distance(transform({...s,c:Math.cos(theta),s:Math.sin(theta)},u),v);
}
function mountCandidates(r,confirmed,a,b,lesson){
  const n=r.solutions.length;
  const caption=!n?'没有满足条件的配对':n===1?'1 组配对符合孔距和方向要求':n+' 组都能对齐，不能据此确定方向';
  const body=r.solutions.map(s=>{
    const angle=(s.angle>0?'+':'')+concise(s.angle,5)+'°';
    return '<li><strong>'+angle+'</strong><span>'+s.datums.map(([x,y])=>
      '<span>'+esc(x)+' → '+esc(y)+'</span>').join('')+'</span><small>孔位残差最大 '+concise(s.max,7)+' mm'+
      (lesson?'　TP09 偏差 '+concise(markOffset(a,b,s),4)+' mm':'')+'</small></li>';
  }).join('');
  const text=!n?'请检查两版孔距、参照孔和残差上限，不会剔除异常孔。':
    !confirmed?'请在两图各点一个已知的对应孔，或在下方选择。':
    n===1?'请逐对核实。填入后，还要在设置里点「开始复核」。':'该参照孔仍不能区分方向，请换用靠近板边的参照孔。';
  return '<b>'+caption+'</b><ul>'+body+'</ul><span>'+text+'</span>';
}

function showMounts(panel,a,b,limit,lesson,onDraft){
  panel.hidden=false;
  let base;
  try{base=PF.correspondence.pairHoles(a,b,{limit});}
  catch(e){panel.textContent=e.message;return;}
  const select=(name,pts)=>'<label class="field">'+name+'<select>'+option('','待确认')+pts.map((p,i)=>
    option(p.key,(p.key.length<=5?'':'['+(i+1)+'] ')+p.key+' · Ø '+concise(p.d,8)+' mm')).join('')+'</select></label>';
  panel.innerHTML='<div class="mount-map-pair"></div><p class="mount-hint">'+(lesson?
    '<i></i>两版都保留了 TP09（亮点）。试选离它最近的两个孔，再试把其中一个换成对角孔。':
    '顶视图，比例相同。孔心以圆圈标记，圈的大小不代表孔径。请按图纸、装夹标记或实物辨认对应孔。')+'</p>'+
    '<div class="mount-result" aria-live="polite"></div><div class="mount-inputs">'+
    select('A · 参照孔',base.from)+select('B · 对应孔',base.to)+
    '<button class="primary" disabled>填入这组配对</button></div>'+
    '<small>本次只用 '+base.from.length+' 对非金属化圆孔，残差上限 '+concise(limit,8)+
    ' mm。即使配对唯一，也要核实方向。装夹标记、销孔公差和成品尺寸须另行核对。</small>';
  const [selA,selB]=all('select',panel),maps=panel.querySelector('.mount-map-pair');
  const button=panel.querySelector('button'),result=panel.querySelector('.mount-result');
  const currentAnchor=()=>selA.value&&selB.value?[selA.value,selB.value]:null;
  function redraw(){
    button.disabled=true;
    const anchor=currentAnchor();
    try{
      const r=anchor?PF.correspondence.pairHoles(a,b,{limit,anchor}):base;
      maps.innerHTML=mountMaps(a,b,{...r,anchor:[selA.value,selB.value]},lesson);
      result.innerHTML=mountCandidates(r,!!anchor,a,b,lesson);
      const opposite=lesson&&r.draft&&markOffset(a,b,r.solutions[0])>limit+1e-9;
      if(opposite)result.querySelector(':scope > span').textContent='参照孔选反，TP09 没有重合。可继续查看这组错误配对对针位的影响。';
      result.classList.toggle('mount-wrong',!!opposite);
      button.textContent=opposite?'填入反例配对':'填入这组配对';
      button.disabled=!r.draft;
    }catch(e){result.textContent=e.message;}
  }
  selA.onchange=selB.onchange=redraw;
  maps.onclick=e=>{
    const g=e.target.closest('[data-hole]');
    if(!g)return;
    const i=Number(g.dataset.side),node=i?selB:selA;
    const key=(i?base.to:base.from)[Number(g.dataset.hole)].key;
    node.value=node.value===key?'':key;redraw();
  };
  button.onclick=()=>{
    const anchor=currentAnchor();
    if(!anchor)return;
    try{
      const {draft}=PF.correspondence.pairHoles(a,b,{limit,anchor});
      if(draft)onDraft(draft);
    }catch(e){button.disabled=true;result.textContent=e.message;}
  };
  redraw();
}

function mountEditor(a,b,loadPairs){
  const panel=$('mount-editor'),toggle=$('by-spacing');
  function hide(){
    panel.hidden=true;panel.replaceChildren();toggle.setAttribute('aria-expanded','false');
    toggle.textContent='按孔距试配';
  }
  toggle.onclick=()=>{
    if(!panel.hidden)return hide();
    try{
      const limit=numberOr($('cfg-limit').value);
      showMounts(panel,a,b,limit,false,draft=>{
        if(numberOr($('cfg-limit').value)!==limit)throw Error('上限已更改，请重新试配。');
        hide();loadPairs(draft.datums);
        $('cfg-holes').checked=true;
        $('datum-list').scrollIntoView({block:'nearest'});
        $('datum-list').querySelector('input').focus({preventScroll:true});
      });
      toggle.setAttribute('aria-expanded','true');
      toggle.textContent='收起试配';
      panel.scrollIntoView({block:'nearest'});
    }catch(e){failDialog(e);}
  };
  $('cfg-limit').addEventListener('input',hide);
  $('datum-list').addEventListener('input',hide);
  return hide;
}

function baselineProof(fit){
  const {edges,shared}=PF.correspondence.pairConflicts(fit);
  if(!edges.length)return '<p>逐对距离差没有给出单独超限的证据。仍须检查所有基准共同拟合后的残差。</p>';
  const edge=edges[0],unit=x=>concise(x,7)+' mm';
  const common=shared.length===1?'可先检查共同的端点 '+esc(shared[0])+'，尚不能判定只有它出错。':
    '距离差不能单独判定是哪一端出错。';
  return '<section class="baseline-proof"><strong>只量两点也能复核　'+edge.ids.map(esc).join(' — ')+'</strong>'+
    '<div><span>旧板间距 <b>'+unit(edge.oldMm)+'</b></span><span>新版间距 <b>'+unit(edge.newMm)+
    '</b></span><span>距离差的一半 <b>'+unit(edge.lowerBoundMm)+'</b></span></div>'+
    '<p>旋转和平移不改变间距。两点间距相差 '+unit(edge.deltaMm)+'，至少一端的偏差不小于差值的一半。'+
    '共 '+edges.length+' 对超限。'+(edges.length===2?edges[1].ids.map(esc).join(' — ')+' 也超限。':'')+
    common+' 显示值已取近似数。</p></section>';
}
