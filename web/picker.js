// Select datums and approved test surfaces before an alignment exists.
// Positions are raw data-origin coordinates; nothing is mirrored or saved.
function startPicker(letter,a,b,pairs,list,commit){
  const i=Number(letter==='b'),j=1-i,board=i?b:a,other=i?a:b;
  const pads=board.pads, index=new Map(pads.map((p,n)=>[p.key,n]));
  const otherKeys=new Set(other.pads.map(p=>p.key));
  const tests=()=>new Set(pads.filter(p=>p.type==='TEST').map(p=>p.key));
  let testKeys=list==='TEST'?tests():new Set(list),testEdited=false;
  let mode='align',selected=-1,scale=1,offset={x:0,y:0},mapUnit=1,drag;
  const edit=p=>p.side!=='both'&&!p.unknown&&!!p.net;
  const ref=letter.toUpperCase();
  const root=$('picker');
  $('dialog').classList.add('picking');$('dialog-title').textContent=ref+' · '+board.title+' · 顶视';
  $('form-error').textContent='';$('config-pane').hidden=true;root.hidden=false;
  root.innerHTML='<div class="picker-bar"><div class="tabs"><button id="pick-align" aria-pressed="true">定位基准</button>'+
    '<button id="pick-test" aria-pressed="false">允许下针</button></div><span id="pick-summary"></span></div>'+
    '<div id="pick-hint"></div><div class="pick-grid"><div class="graphic">'+
    '<svg id="pad-plot" role="group" aria-label="从板图选择焊盘"></svg><div class="zoom"><button id="pick-less" aria-label="缩小选点板图">'+icon('minus')+
    '</button><button class="percent" id="pick-reset">100%</button><button id="pick-more" aria-label="放大选点板图">'+icon('plus')+'</button></div></div>'+
    '<div class="pick-panel"><div class="search">'+icon('search')+'<input id="pick-query" aria-label="在焊盘中搜索" placeholder="焊盘键或网络" type="search"></div>'+
    '<div class="pick-filters"><select id="pick-kind" aria-label="焊盘类型筛选"><option value="all">全部焊盘</option><option value="hole">含钻孔</option><option value="marker">MARKER</option><option value="test">TEST</option><option value="plain">可指定的单面焊盘</option><option value="selected">已选</option></select>'+
    '<select id="pick-side" aria-label="焊盘层面筛选"><option value="all">全部层</option><option value="top">顶面</option><option value="bottom">底面</option><option value="both">多层</option></select></div>'+
    '<div id="pick-list"></div></div></div><div id="pick-detail"></div><div class="actions picker-submit">'+
    '<button class="text-btn" id="pick-default">恢复推荐</button><button class="text-btn" id="pick-none">清空本组</button>'+
    '<button id="pick-cancel" class="secondary">取消</button><button class="primary" id="pick-done">确认选点</button></div>';
  const svg=$('pad-plot'),dialogBody=$('dialog-body');
  dialogBody.scrollTop=0;
  function active(p){return mode==='align'?pairs.some(q=>q[i]===p.key):testKeys.has(p.key);}
  function flipPad(p){
    if(mode==='align'){
      const found=pairs.find(q=>q[i]===p.key);
      if(found)found[i]='';
      else {
        const matched=pairs.find(q=>q[j]===p.key&&!q[i]);
        const same=otherKeys.has(p.key)&&!pairs.some(q=>q[j]===p.key);
        const q=matched??pairs.find(q=>!q[i]&&!q[j])??pairs.find(q=>!q[i]);
        const pair=q??['',''];
        pair[i]=p.key;
        if(!pair[j]&&same)pair[j]=p.key;
        if(!q)pairs.push(pair);
      }
    }else{
      if(!active(p)&&!edit(p))return;
      testEdited=true;
      if(testKeys.has(p.key))testKeys.delete(p.key);else testKeys.add(p.key);
    }
    renderAll();
  }
  function mark(n,focus=false){
    selected=n;
    const p=pads[n];
    if(focus&&scale>1)offset={x:-(p.x-box.x)*mapUnit,y:(p.y-box.y)*mapUnit};
    renderAll();
    const row=$('pick-list').querySelector('[aria-current=true]');
    if(row){
      const br=row.getBoundingClientRect(),cont=$('pick-list').getBoundingClientRect();
      if(br.top<cont.top||br.bottom>cont.bottom)$('pick-list').scrollTop+=br.top-cont.top-cont.height/2;
    }
  }
  const xValues=pads.map(p=>p.x),yValues=pads.map(p=>p.y);
  for(const line of board.outlines)for(const p of line){xValues.push(p.x);yValues.push(p.y);}
  const extent=vs=>vs.reduce(([lo,hi],v)=>[Math.min(lo,v),Math.max(hi,v)],[Infinity,-Infinity]);
  const [xmin,xmax]=extent(xValues),[ymin,ymax]=extent(yValues);
  const box={x:(xmin+xmax)/2,y:(ymin+ymax)/2,w:Math.max(1,xmax-xmin),h:Math.max(1,ymax-ymin)};
  let visibleSet=new Set();
  function draw(){
    if(!svg.isConnected||root.hidden)return;
    const w=svg.clientWidth,h=svg.clientHeight;
    if(w<50||h<50)return;
    const unit=mapUnit=Math.min((w-45)/box.w,(h-50)/box.h)*scale;
    const m=p=>({x:(p.x-box.x)*unit+w/2+offset.x,y:(box.y-p.y)*unit+h/2+offset.y});
    const paths=[];
    const outlines=board.outlines.map(points=>linePath(points,m,true)).join('');
    if(outlines)paths.push('<path fill="#123e36" fill-rule="evenodd" stroke="#5e9b88" d="'+outlines+'"/>');
    if(board.tracks.length<=12000){
      const lines=board.tracks.filter(t=>[1,2].includes(t.layer)).map(t=>linePath([t.a,t.b],m)).join('');
      paths.push('<path d="'+lines+'" stroke="#48776a" opacity=".62" fill="none"/>');
    }
    const drawPad=(p,n)=>{
      const q=m(p),r=Math.max(4,Math.max(p.w,p.h)*unit*.5);
      if(q.x<-r||q.y<-r||q.x>w+r||q.y>h+r)return;
      const on=active(p),focused=n===selected;
      const c=on?'#c8f677':p.drill?'#f5c96c':p.side==='bottom'?'#92bff1':'#67c3a8';
      const dim=!visibleSet.has(n)&&!focused;
      paths.push('<g class="entity" data-pad="'+n+'" opacity="'+(dim?.2:1)+'"><title>'+esc(p.key+' · '+p.net)+'</title>');
      paths.push(padShape(p,m,unit,'fill="'+c+'" fill-opacity=".82" stroke="'+c+'" stroke-width=".7"'));
      if(p.hole)paths.push(holeShape(p,m,unit,c,'fill="#0e2d29" stroke="'+c+'" stroke-width="1.2"'));
      const hit=Math.max(r,Math.min(8,unit*.7));
      paths.push(circle(q.x,q.y,hit+(on?2:0),'fill="transparent" stroke="'+(on?'#c8f677':'none')+'" stroke-width="1.6"'));
      if(focused)paths.push(circle(q.x,q.y,hit+6,'fill="none" stroke="white" stroke-width="1.8"')+crosshair(q,hit+9,'white',1));
      if(focused||(pads.length<70&&unit>7&&on)){
        const tx=Math.max(32,Math.min(w-32,q.x)),ty=q.y>35?q.y-hit-13:q.y+hit+16;
        const title=p.key.slice(0,18);
        paths.push(rect({x:tx,y:ty-3.5},title.length*7+9,17,4,'fill="'+(focused?'#fff':'#c8f677')+'"'));
        paths.push(textAt(tx,ty,title,'#103329',11,'middle','font-weight="bold"'));
      }
      paths.push('</g>');
    };
    pads.forEach((p,n)=>{if(n!==selected)drawPad(p,n);});
    if(selected>=0)drawPad(pads[selected],selected);
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    svg.innerHTML=paths.join('');
    $('pick-reset').textContent=Math.round(scale*100)+'%';
  }
  function renderAll(){
    const align=mode==='align';
    $('pick-align').setAttribute('aria-pressed',align);
    $('pick-test').setAttribute('aria-pressed',!align);
    $('pick-summary').textContent=pairs.filter(q=>q[i]).length+' 个基准　·　'+testKeys.size+' 个允许下针点';
    $('pick-hint').textContent=align?'按焊盘中心配准。请选稳定的同心孔或标记，确认同名配对。偏心孔只标焊盘中心。':
      '仅选择未被器件覆盖、开窗可靠且允许接触的单面焊盘。普通焊盘需自行确认。';
    const kind=$('pick-kind').value,side=$('pick-side').value,key=$('pick-query').value.trim().toLowerCase();
    const matches=pads.filter(p=>(side==='all'||p.side===side)&&
      (kind==='all'||kind==='hole'&&p.drill>0||kind==='marker'&&p.type==='MARKER'||
      kind==='test'&&p.type==='TEST'||kind==='plain'&&edit(p)||kind==='selected'&&active(p))&&
      (!key||p.key.toLowerCase().includes(key)||p.net.toLowerCase().includes(key)));
    visibleSet=new Set(matches.map(p=>index.get(p.key)));
    const selectedKeys=align?new Set(pairs.map(d=>d[i])):testKeys;
    $('pick-list').innerHTML=matches.slice(0,2000).map(p=>{
      const n=index.get(p.key);
      return '<button class="pick-row" data-idx="'+n+'" aria-current="'+(selected===n)+'" title="'+esc(p.key)+'"><b>'+
        (selectedKeys.has(p.key)?'✓ ':'')+esc(p.key)+'</b><span>'+esc(p.net||'—')+'</span><small>'+sideNames[p.side]+'</small></button>';
    }).join('')+(matches.length>2000?'<p>请搜索以缩小范围。</p>':!matches.length?'<p>未找到匹配的焊盘。</p>':'');
    const p=pads[selected],details=$('pick-detail');
    if(!p)details.innerHTML='<span>从板图或列表选一个焊盘，滚轮可放大。</span>';
    else{
      const available=align||active(p)||edit(p);
      const counterpart=align?pairs.find(d=>d[i]===p.key)?.[j]:null;
      const text=available?(counterpart?'配对 '+counterpart:sideNames[p.side]+' · '+(p.net||'未命名网络')):p.unknown||'未指定网络，不能下针';
      details.innerHTML='<div><b>'+esc(p.key)+'</b> · '+esc(text)+'<small>'+pos(p)+' mm · 第 '+p.line+' 行'+(p.hole?' · '+esc(PF.holes.describeHole(p.hole)):'')+'</small></div>'+
        '<button class="primary" id="pick-toggle" '+(available?'':'disabled')+'>'+(active(p)?'移出选择':align?'加入基准':'允许下针')+'</button>';
      $('pick-toggle').onclick=()=>flipPad(p);
    }
    draw();
  }
  function dismiss(save){
    if(save){
      const valid=pairs.filter(q=>q[0]||q[1]);
      try{
        const next=testEdited?PF.plan.selectionText([...testKeys]):null;
        commit(valid,next);
      }catch(e){failDialog(e);return;}
    }
    ro.disconnect();root.hidden=true;root.replaceChildren();
    $('config-pane').hidden=false;$('dialog').classList.remove('picking');$('dialog-title').textContent='基准与选点';
    dialogBody.scrollTop=0;
  }
  const ro=new ResizeObserver(draw);
  ro.observe(svg);
  $('dialog').addEventListener('close',()=>ro.disconnect(),{once:true});
  $('pick-align').onclick=()=>{mode='align';renderAll();};
  $('pick-test').onclick=()=>{mode='test';renderAll();};
  $('pick-kind').onchange=$('pick-side').onchange=$('pick-query').oninput=renderAll;
  $('pick-list').onclick=e=>{const el=e.target.closest('[data-idx]');if(el)mark(Number(el.dataset.idx),true);};
  $('pick-cancel').onclick=()=>dismiss(false);$('pick-done').onclick=()=>dismiss(true);
  $('pick-none').onclick=()=>{
    if(mode==='align')for(const q of pairs)q[i]='';
    else{testEdited=true;testKeys.clear();}
    renderAll();
  };
  $('pick-default').onclick=()=>{
    if(mode==='align')pairs=PF.plan.datumSuggestions(a,b).map(k=>[k,k]);
    else{testEdited=true;testKeys=tests();}
    renderAll();
  };
  function changeView(factor,x=0,y=0){
    const before=scale;
    scale=Math.max(1,Math.min(80,scale*factor));
    offset=scale===1?{x:0,y:0}:{x:x+(offset.x-x)*scale/before,y:y+(offset.y-y)*scale/before};
    draw();
  }
  $('pick-less').onclick=()=>changeView(.7);$('pick-more').onclick=()=>changeView(1.4);$('pick-reset').onclick=()=>changeView(0);
  svg.addEventListener('wheel',e=>{
    e.preventDefault();const br=svg.getBoundingClientRect();
    changeView(e.deltaY<0?1.3:1/1.3,e.clientX-br.left-br.width/2,e.clientY-br.top-br.height/2);
  },{passive:false});
  svg.onpointerdown=e=>{
    drag={x:e.clientX,y:e.clientY,offset,n:e.target.closest('[data-pad]')?.dataset.pad};
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove=e=>{
    if(!drag||scale===1)return;
    offset={x:drag.offset.x+e.clientX-drag.x,y:drag.offset.y+e.clientY-drag.y};draw();
  };
  svg.onpointerup=e=>{
    if(drag&&drag.n!==undefined&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)mark(Number(drag.n));
    drag=null;
  };
  svg.onpointercancel=()=>{drag=null;};
  renderAll();
}
