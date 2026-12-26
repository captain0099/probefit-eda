// All geometry lives in new-board mm. Mirror the Y axis for display only.
const {transform,distance}=PF.registration;
const {movePad,erode}=PF.geometry;
const sf=n=>Number(n.toFixed(4));
function circle(x,y,r,style){
  return '<circle cx="'+sf(x)+'" cy="'+sf(y)+'" r="'+sf(r)+'" '+style+'/>';
}
function segment(a,b,style){
  return '<path d="M'+sf(a.x)+' '+sf(a.y)+'L'+sf(b.x)+' '+sf(b.y)+'" '+style+'/>';
}
function linePath(points,map,close=false){
  return points.map((p,i)=>{
    const {x,y}=map(p);
    return (i?'L':'M')+sf(x)+' '+sf(y);
  }).join('')+(close?'Z':'');
}
function textAt(x,y,label,color='#abc5bd',size=11,anchor='middle',extra=''){
  return '<text x="'+sf(x)+'" y="'+sf(y)+'" font-size="'+size+'" fill="'+color+'" text-anchor="'+anchor+'" '+extra+'>'+esc(label)+'</text>';
}
function rect(p,w,h,r,style,angle=0){
  return '<rect x="'+sf(p.x-w/2)+'" y="'+sf(p.y-h/2)+'" width="'+sf(w)+'" height="'+sf(h)+
    '" rx="'+sf(r)+'" transform="rotate('+sf(-angle)+' '+sf(p.x)+' '+sf(p.y)+')" '+style+'/>';
}
function padShape(p,map,scale,style){
  if(!p||!p.w||!p.h)return '';
  const c=map(p);
  if(p.shape==='ELLIPSE'&&p.unknown)return '<ellipse cx="'+sf(c.x)+'" cy="'+sf(c.y)+'" rx="'+sf(p.w*scale/2)+
    '" ry="'+sf(p.h*scale/2)+'" transform="rotate('+sf(-p.angle)+' '+sf(c.x)+' '+sf(c.y)+')" '+style+'/>';
  return rect(c,p.w*scale,p.h*scale,p.r*scale,style,p.angle);
}
// Draw only holes with known center and orientation. The cross marks a
// pad reference, never a guessed offset drill center or round slot.
function holeShape(p,map,scale,color,style){
  const h=p.hole;
  if(!h)return '';
  const c=map(p);
  if(PF.holes.concentric(h)){
    if(h.type==='ROUND')return circle(c.x,c.y,h.d*scale/2,style);
    if(h.angle!==null&&(h.type==='SLOT'||h.type==='RECT'))
      return rect(c,h.w*scale,h.d*scale,h.type==='SLOT'?h.d*scale/2:0,style,p.angle+h.angle);
  }
  return crosshair(c,Math.min(9,Math.max(4,scale*.22)),color,1.4,0);
}
function crosshair(p,r,color,width=1.3,hole=.28) {
  const x=p.x,y=p.y,h=hole*r;
  return '<path d="M'+(x-r)+' '+y+'H'+(x-h)+'M'+(x+h)+' '+y+'H'+(x+r)+'M'+x+' '+(y-r)+'V'+(y-h)+'M'+x+' '+(y+h)+'V'+(y+r)+
    '" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" fill="none"/>';
}
function arrowLine(a,b,color,width=2) {
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  if(d<8)return '';
  const u=dx/d,v=dy/d,len=Math.min(8,d*.3);
  return segment(a,b,'stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round"')+
    '<path d="M'+b.x+' '+b.y+'l'+(-u*len-v*len*.6)+' '+(-v*len+u*len*.6)+'l'+(v*len*1.2)+' '+(-u*len*1.2)+'Z" fill="'+color+'"/>';
}
function boardBounds() {
  const box={x0:Infinity,x1:-Infinity,y0:Infinity,y1:-Infinity};
  function include(p,gap=0){
    box.x0=Math.min(box.x0,p.x-gap);box.x1=Math.max(box.x1,p.x+gap);
    box.y0=Math.min(box.y0,p.y-gap);box.y1=Math.max(box.y1,p.y+gap);
  }
  for(const b of [boardA,boardB]){
    const pt=p=>b===boardA?transform(report.fit,p):p;
    for(const line of b.outlines)for(const p of line)include(pt(p));
    for(const p of b.pads)include(pt(p),Math.hypot(p.w,p.h)/2);
  }
  for(const row of report.rows)include(row.at);
  return {...box,x:(box.x0+box.x1)/2,y:(box.y0+box.y1)/2,
    width:Math.max(1,box.x1-box.x0),height:Math.max(1,box.y1-box.y0)};
}

let mapMetrics=null,frameRequest=null;
function requestMap(){
  if(frameRequest===null)frameRequest=requestAnimationFrame(()=>{frameRequest=null;drawBoard();});
}
function drawBoard() {
  if(!report||$('workspace').hidden)return;
  const svg=$('plot'),w=svg.clientWidth,h=svg.clientHeight;
  if(w<20||h<20)return;
  const bb=bounds;
  const scale=Math.min((w-52)/bb.width,(h-72)/bb.height)*zoom;
  if(!(scale>0))return;
  const map=p=>({x:w/2+(p.x-bb.x)*scale+pan.x,y:h/2-(p.y-bb.y)*scale+pan.y});
  const old=p=>map(transform(report.fit,p));
  const shift=p=>movePad(p,report.fit);
  const onSide=side=>face==='all'||side==='both'||side===face;
  const visible=(p,pad=20)=>p.x>-pad&&p.x<w+pad&&p.y>-pad&&p.y<h+pad;
  mapMetrics={w,h,scale,map,centers:[],drawnReport:report};
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  const chunks=[];
  const add=s=>chunks.push(s);
  const active=rowById.get(selected);
  const body=view==='old'?boardA:boardB;
  const lines=body.outlines.map(loop=>linePath(loop,body===boardA?old:map,true)).join('');
  const grid=Math.max(10,scale*(scale<6?5:scale>42?.25:2.5));
  const ref=map({x:0,y:0});
  const dotId='board-grid';
  add('<defs><pattern width="'+grid+'" height="'+grid+'" x="'+(ref.x%grid)+'" y="'+(ref.y%grid)+'" id="'+dotId+
    '" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".9" fill="#7ebcae" opacity=".24"/></pattern>'+
    '<linearGradient id="board-fill" x1="0" y1="0" x2=".9" y2="1"><stop stop-color="#16463e"/><stop offset="1" stop-color="#0d3834"/></linearGradient>'+
    '<linearGradient id="gold" x1="0" x2=".8" y1="0" y2="1"><stop stop-color="#ffc774"/><stop offset="1" stop-color="#c78f46"/></linearGradient></defs>');
  if(lines)add('<path d="'+lines+'" fill="url(#board-fill)" fill-rule="evenodd" stroke="#5f9a8a" stroke-width="1.6" stroke-linejoin="round"/>');
  add('<rect width="100%" height="100%" fill="url(#'+dotId+')"/>');
  if(view==='overlay'){
    for(const loop of boardA.outlines){
      const d=linePath(loop,old,true);
      if(d!==lines)add('<path d="'+d+'" stroke="#ebc583" stroke-dasharray="5 5" stroke-width="1.1" fill="none" opacity=".85"/>');
    }
  }
  function traces(b,previous){
    const m=previous?old:map;
    const group=new Map();
    for(const t of b.tracks){
      if(![1,2].includes(t.layer)||!onSide(t.layer===1?'top':'bottom')||!(t.width>0))continue;
      const focus=active&&t.net===active.net;
      const color=previous?'#e8bf74':focus?'#92eebd':t.layer===1?'#52a999':'#82a6dc';
      const alpha=previous&&view==='overlay'?.32:focus?.94:.62;
      const stroke=sf(Math.max(.65,scale*t.width));
      const attr='stroke="'+color+'" opacity="'+alpha+'" stroke-width="'+stroke+'"'+(previous&&view==='overlay'?' stroke-dasharray="3 5"':'');
      if(!group.has(attr))group.set(attr,[]);
      group.get(attr).push(linePath([t.a,t.b],m));
    }
    for(const [attr,paths] of group)add('<path d="'+paths.join('')+'" '+attr+' fill="none" stroke-linecap="round"/>');
  }
  if(view!=='next')traces(boardA,true);
  if(view!=='old')traces(boardB,false);
  function drawPads(b,previous){
    const also=previous&&view==='overlay';
    const m=previous?old:map;
    const ref=active?.reference;
    const focusRef=ref&&(previous?'old':'next')===ref.board?ref:null;
    const activeTargets=new Set([...active?.hits??[],active?.nearest,active?.action?.target].filter(Boolean));
    if(!also)for(const via of b.vias){
      const c=m(via);
      if(visible(c)&&via.d>0){
        add(circle(c.x,c.y,Math.max(.8,via.d*scale/2),'fill="#0a2625" stroke="#87b5a7" stroke-width=".7"'));
        if(focusRef?.kind==='via'&&focusRef.uid===via.uid)
          add(circle(c.x,c.y,Math.max(6,via.d*scale/2+3),'fill="none" stroke="#ff8573" stroke-width="1.9"'));
      }
    }
    for(const p of b.pads){
      if(!onSide(p.side))continue;
      const q=previous?shift(p):p;
      const c=map(q);
      if(!visible(c,Math.max(q.w,q.h)*scale+30))continue;
      const hot=previous?p.key===active?.source:activeTargets.has(p.key);
      const tp=p.type==='TEST'||hot;
      if(also&&p.side==='both'&&!hot)continue;
      const style=also?'fill="#eecb7c" fill-opacity=".10" stroke="#fad083" stroke-width="'+(hot?2.2:1.25)+'" stroke-dasharray="3 2"':
        p.side==='both'?'fill="url(#gold)" stroke="#ffda94" stroke-width=".8"':
        'fill="'+(tp?(previous?'#e3be74':'#58c3a1'):'#d3b576')+'" fill-opacity="'+(hot?.82:.67)+
        '" stroke="'+(tp?(previous?'#fcd484':'#90eed1'):'#eccb87')+'" stroke-width="'+(hot?2:1)+'"';
      add(padShape(q,map,scale,style));
      if(focusRef&&focusRef.kind!=='via'&&focusRef.uid===p.uid)add(padShape(q,map,scale,
        'fill="none" stroke="'+(focusRef.kind==='opposite'?'#93b5ff':'#ff8573')+'" stroke-width="2"'));
      if(!also&&q.hole)add(holeShape(q,map,scale,'#ffd38b','fill="#092221" stroke="#c49e62" stroke-width="1.2"'));
      if(!q.w||!q.h)add(crosshair(c,3,'#b69562',1,0));
    }
  }
  if(view!=='old')drawPads(boardB,false);
  if(view!=='next')drawPads(boardA,true);
  if($('silk').getAttribute('aria-pressed')==='true'&&face!=='bottom'){
    const suppress=new Set(report.rows.flatMap(r=>[r.id,r.source,r.nearest]));
    for(const label of body.labels??[]){
      const size=label.height*scale;
      if(size<7||suppress.has(label.text))continue;
      const p=(body===boardA?old:map)(label);
      if(!visible(p,size*5))continue;
      const angle=label.angle+(body===boardA?report.fit.angle:0);
      add(textAt(p.x,p.y+size*.3,label.text,'#c3ddce',sf(size),'middle',
        'opacity=".79" font-weight="600" transform="rotate('+sf(-angle)+' '+sf(p.x)+' '+sf(p.y)+')"'));
    }
  }
  const occupied=[];
  for(const [i,p] of report.fit.residuals.entries()){
    const c=map(view==='old'?p.predicted:p.to);
    const r=Math.max(5,Math.min(23,scale*1.36));
    if(!visible(c,r))continue;
    const label=datumLabel(p,i),width=label.length*6.5+6,dy=(c.y<h/2?1:-1)*(r+13);
    const dx=width/2+r+6;
    const place=[[0,dy],[dx,0],[-dx,0],[0,-dy]].map(([u,v])=>({x:c.x+u,y:c.y+v,width}))
      .find(q=>q.x>width/2&&q.x<w-width/2&&q.y>7&&q.y<h-7&&
        !occupied.some(a=>Math.abs(q.y-a.y)<14&&Math.abs(q.x-a.x)<(q.width+a.width)/2));
    add('<g class="datum-marker"><title>'+esc(p.id)+'</title>'+crosshair(c,r+3,'#99b7af',1,.5));
    if(place){
      occupied.push(place);
      add(textAt(place.x,place.y+3,label,'#bedbd2',10,'middle','stroke="#0f302c" stroke-width="2.5" paint-order="stroke"'));
    }
    add('</g>');
  }
  const shown=new Set(filteredRows().map(r=>r.id));
  const small=report.rows.length>64||scale<4.7;
  const compactLabels=scale<7.8;
  const pins=report.rows.filter(r=>onSide(r.side)).sort((a,b)=>Number(a===active)-Number(b===active));
  for(const row of pins){
    const pt=map(row.at),focus=row===active,c=theme[mode(row)];
    const r=Math.max(small?4:7,Math.min(22,scale*.87));
    const delta=row.action&&row.action.mode!=='keep'?map(row.action.point):null;
    if(!visible(pt,50)&&!focus)continue;
    const idx=rowIndices.get(row.id);
    mapMetrics.centers.push({x:pt.x,y:pt.y,radius:r+2,idx});
    add('<g class="entity" data-pin="'+idx+'" opacity="'+(focus||shown.has(row.id)?1:.26)+'" role="button" aria-label="'+esc(row.id+' '+row.net)+'">');
    add('<title>'+esc(row.id+' · '+row.net+' · '+PF.contacts.statusNames[row.status])+'</title>');
    if(focus){
      add(circle(pt.x,pt.y,r+7,'stroke="#fff" stroke-width="1.4" fill="#fff" fill-opacity=".03"'));
      add(circle(pt.x,pt.y,r+10,'stroke="'+c+'" stroke-width="1" fill="none" opacity=".48"'));
      if(delta&&view!=='old'&&distance(delta,pt)>8)add(arrowLine(pt,delta,'#d3ff85',2.3));
    }
    add(circle(pt.x,pt.y,r+2,'fill="transparent" stroke="'+c+'" stroke-width="'+(focus?2.6:1.7)+'"'));
    add(circle(pt.x,pt.y,Math.max(1.75,row.radius*scale),'fill="#14332c" stroke="#fbfffd" stroke-width=".9"'));
    add(crosshair(pt,Math.max(4,r*.84),'#f8fff8',focus?1.65:1.1,.24));
    if(focus&&delta&&view!=='old')add(circle(delta.x,delta.y,4.2,'fill="#c8f677" stroke="#0e362a" stroke-width="1.3"'));
    if(!small||focus){
      const above=(row.at.y>=bb.y);
      const y=pt.y+(above?-1:1)*(r+(focus&&compactLabels?34:focus?23:17));
      const label=row.id.length>12?row.id.slice(0,10)+'…':row.id;
      const width=label.length*(compactLabels?6:7.3)+10;
      if(focus)add(rect({x:pt.x,y},width,18,5,'fill="'+c+'"'));
      add(textAt(pt.x,y+3.7,label,focus?'#0b2822':c,compactLabels?10:focus?12:11,'middle','font-weight="700"'));
    }
    add('</g>');
  }
  const size=[.01,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000].filter(u=>u*scale<=w*.16).at(-1);
  if(size&&size*scale>10){
    const len=size*scale;
    add('<path d="M18 '+(h-21)+'v5h'+len+'v-5" stroke="#97bdb3" stroke-width="1.3" fill="none"/>');
    add(textAt(18+len/2,h-24,size+' mm','#a8c5bc',10));
  }
  svg.innerHTML=chunks.join('');
  $('zoomlevel').textContent=Math.round(zoom*100)+'%';
  $('plot').classList.toggle('magnified',zoom>1);
  $('map-note').textContent=report.fit.residuals.length+' 点配准  ·  '+concise(report.fit.angle,2)+'°';
}

function sideLens(row){
  const right=row.evidence.reference,top=row.side==='top';
  const from=top?49:123,tip=top?70:102,red='#ff9e8a',light='#def1e9';
  const items=['<svg role="img" aria-label="两版进针方向与同网焊盘所在板面的示意" viewBox="0 0 320 162">'];
  const font='font-weight="650"';
  for(const [x,side,key,isB] of [[78,row.side,row.source,false],[242,right.side,right.key,true]]){
    const isTop=side==='top',color=isB?'#a7c5ff':'#ffce78';
    items.push(textAt(x,18,(isB?'B · ':'A · ')+sideNames[side],color,12,'middle',font));
    items.push(rect({x,y:86},124,22,4,'fill="#34594e" stroke="#638f7f"'));
    items.push(segment({x:x-56,y:86},{x:x+56,y:86},'stroke="#82b6a2" stroke-width=".8" stroke-dasharray="5 3"'));
    items.push(rect({x,y:isTop?72:100},58,6,1,'fill="'+color+'"'));
    if(!isB)items.push(arrowLine({x,y:from},{x,y:tip},light,2));
    else{
      const y=top?63:109;
      items.push(segment({x,y:from},{x,y:top?y-9:y+9},'stroke="'+red+'" stroke-width="2"'));
      for(const d of [-1,1])items.push(segment({x:x-6,y:y+d*6},{x:x+6,y:y-d*6},
        'stroke="'+red+'" stroke-width="2.4" stroke-linecap="round"'));
    }
    items.push(textAt(x,149,String(key).slice(0,18),color,12,'middle',font));
  }
  items.push(textAt(160,38,top?'原针从上方进入':'原针从下方进入',light,11,'middle'));
  return {graphic:items.join('')+'</svg>',grid:false};
}
function drawLens(row) {
  if(row.reference?.kind==='opposite'&&row.evidence.reference)return sideLens(row);
  const old=oldIndex.get(row.source), next=newIndex.get(row.action?.target??row.nearest);
  const a=old&&movePad(old,report.fit), b=next;
  const actual=row.hits.map(k=>newIndex.get(k)).filter(p=>p&&p!==b);
  const ref=row.reference,v=row.evidence.reference;
  if(v&&ref.kind==='neighbor'&&!(ref.board==='next'&&row.hits.includes(v.key)))
    actual.push(ref.board==='old'?movePad(v,report.fit):v);
  if(v?.via&&v.d>0){
    const via={...v,w:v.d,h:v.d,r:v.d/2,angle:0,shape:'ELLIPSE'};
    actual.push(ref.board==='old'?movePad(via,report.fit):via);
  }
  const point=row.action?.point, at=row.at;
  const w=320,h=162,pad=18, items=[a,b,at,point,...actual].filter(Boolean);
  const spread=(p,axis)=>{
    if(!p.w)return row.needB;
    const t=PF.registration.radians(p.angle),c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
    return (axis==='x'?p.w*c+p.h*s:p.h*c+p.w*s)/2;
  };
  const extent=k=>[Math.min(...items.map(p=>p[k]-spread(p,k))),Math.max(...items.map(p=>p[k]+spread(p,k)))];
  const [left,right]=extent('x'),[bottom,top]=extent('y');
  const scale=Math.min((w-2*pad)/Math.max(.00001,right-left),(h-2*pad)/Math.max(.00001,top-bottom));
  const map=p=>({x:w/2+(p.x-(right+left)/2)*scale,y:h/2-(p.y-(top+bottom)/2)*scale});
  const p=map(at),q=point&&map(point);
  const ea=a&&!a.unknown&&erode(a,row.needA+a.inset);
  const eb=b&&!b.unknown&&erode(b,row.needB+b.inset);
  const parts=['<svg role="img" aria-label="选中针位局部放大，展示两版焊盘和可落针区域" viewBox="0 0 320 162">'];
  const add=s=>parts.push(s);
  if(a)add(padShape(a,map,scale,'fill="#f5ce75" fill-opacity=".06" stroke="#f8c971" stroke-width="1.6" stroke-dasharray="5 4"'));
  if(b)add(padShape(b,map,scale,'fill="#54deba" fill-opacity=".11" stroke="#68d9ba" stroke-width="1.7"'));
  for(const other of actual)add(padShape(other,map,scale,'fill="#ff6e65" fill-opacity=".24" stroke="#ff8573" stroke-width="1.5"'));
  if(ea)add(padShape(ea,map,scale,'fill="#f6bd4f" fill-opacity=".15" stroke="#cfaa59" stroke-width=".9"'));
  if(eb)add(padShape(eb,map,scale,'fill="#4ed9bc" fill-opacity=".18" stroke="#57c7ae" stroke-width=".9"'));
  if(ea&&eb&&row.action&&(row.action.mode!=='new'||plan.moveStepMm)){
    add('<defs><clipPath id="lens-clip">'+padShape(ea,map,scale,'')+'</clipPath></defs>');
    add('<g clip-path="url(#lens-clip)">'+padShape(eb,map,scale,'fill="#c8f677" fill-opacity=".86"')+'</g>');
  }
  const spacingGuard=row.action?.spacing??row.pitchGap;
  if(spacingGuard){
    const anchor=map(spacingGuard.fixed),r=spacingGuard.minimumMm*scale;
    add(circle(anchor.x,anchor.y,r,'class="pitch-zone" stroke="#ff847b" stroke-width="1.45" fill="#fb5e58" fill-opacity=".19"'));
  }
  // Pattern origin is the *old needle*, rotated into the B frame. A
  // decorative screen-aligned grid would be misleading on a turned board.
  const spacing=plan.moveStepMm*scale;
  const grid=spacing>=6;
  if(grid){
    const half=spacing/2;
    add('<defs><pattern id="fixture-grid" x="'+(-half)+'" y="'+(-half)+'" width="'+spacing+'" height="'+spacing+
      '" patternUnits="userSpaceOnUse" patternTransform="translate('+p.x+' '+p.y+') rotate('+(-report.fit.angle)+')">'+
      circle(half,half,spacing>10?1.35:1,'fill="#f6fffc" stroke="#153a32" stroke-width=".6"')+
      '</pattern></defs><rect x="12" y="12" width="296" height="138" fill="url(#fixture-grid)" opacity=".74"/>');
  }
  const landing=q??p;
  add(circle(landing.x,landing.y,row.needB*scale,'stroke="#f3fff5" stroke-width="1" stroke-dasharray="2 2" fill="none" opacity=".87"'));
  add(circle(landing.x,landing.y,row.radius*scale,'stroke="#f1fff9" stroke-width="1.2" fill="#edffff" fill-opacity=".12"'));
  if(q&&distance(p,q)>6)add(arrowLine(p,q,'#dbff96',1.75));
  add(crosshair(p,8,'#fff',1.7,.25));
  if(q)add(circle(q.x,q.y,3.6,'fill="#c8f677" stroke="#142e24" stroke-width="1.3"'));
  add(textAt(12,17,'A','#f7cd78',11,'start','font-weight="700"'));
  add(textAt(308,17,'B','#64e4bd',11,'end','font-weight="700"'));
  if(row.status==='WRONG_NET'||v&&ref.kind!=='uncertain'){
    const label=v?(v.via?'VIA':v.net):row.nets.find(n=>n!==row.net);
    add(textAt(12,150,(label||'').slice(0,18),'#ff948c',11,'start','font-weight="700"'));
  }
  if(b)add(textAt(308,150,b.key.slice(0,20),'#8fe5d1',11,'end','font-weight="700"'));
  return {graphic:parts.join('')+'</svg>',grid};
}

function resetCamera(){zoom=1;pan={x:0,y:0};requestMap();}
function zoomAt(factor,dx=0,dy=0){
  const before=zoom;
  zoom=Math.max(1,Math.min(32,zoom*factor));
  pan={x:dx+(pan.x-dx)*zoom/before,y:dy+(pan.y-dy)*zoom/before};
  if(zoom===1)pan={x:0,y:0};
  requestMap();
}
// The lime destination of one move can sit directly on another original
// probe. Resolve a tap against the closest visible original center first,
// then fall back to labels. Equal centers use the most recently drawn mark.
function closestProbe(markers,x,y,direct,touch=false){
  let idx=direct,best=Infinity;
  for(const marker of markers){
    const dx=x-marker.x,dy=y-marker.y,d2=dx*dx+dy*dy;
    const reach=Math.max(marker.radius,touch?14:7);
    if(d2<=reach*reach&&d2<=best){idx=marker.idx;best=d2;}
  }
  return idx;
}
function attachPlot(){
  let drag=null;
  const root=$('plot');
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return;
    if(!mapMetrics||mapMetrics.drawnReport!==report)return;
    const rect=root.getBoundingClientRect();
    const x=(e.clientX-rect.left)*mapMetrics.w/rect.width;
    const y=(e.clientY-rect.top)*mapMetrics.h/rect.height;
    const idx=closestProbe(mapMetrics.centers,x,y,e.target.closest('[data-pin]')?.dataset.pin,e.pointerType==='touch');
    drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,from:pan,idx,report};
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove',e=>{
    if(!drag||drag.pointer!==e.pointerId||zoom<=1)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    const {w,h}=mapMetrics;
    const cap=(v,max)=>Math.min(max,Math.max(-max,v));
    pan={x:cap(drag.from.x+dx,w*zoom*.47),y:cap(drag.from.y+dy,h*zoom*.47)};
    requestMap();
  });
  root.addEventListener('pointerup',e=>{
    if(!drag||drag.pointer!==e.pointerId)return;
    if(drag.report===report&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6&&drag.idx!==undefined){
      selectPin(report.rows[Number(drag.idx)].id,true);
    }
    drag=null;
  });
  root.addEventListener('pointercancel',()=>{drag=null;});
  root.addEventListener('wheel',e=>{
    if(!e.deltaY)return;
    e.preventDefault();
    const box=root.getBoundingClientRect();
    zoomAt(e.deltaY<0?1.19:1/1.19,e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
  },{passive:false});
  root.addEventListener('dblclick',()=>resetCamera());
  new ResizeObserver(requestMap).observe(root);
}
