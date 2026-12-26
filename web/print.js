function sheetSources(a,b){
  return '<div class="sheet-sources">'+[a,b].map((board,i)=>'<div><b>'+(i?'B 新版':'A 旧板')+'</b><span>'+
    esc(board.filename??board.file)+'</span><code>SHA-256　'+esc(board.sha256||'当前浏览器未计算')+'</code></div>').join('')+'</div>';
}

// The paper sheet covers the entire run, even when the on-screen table is
// filtered. Its suggested X/Y coordinates use the review CSV's old fixture
// frame. A paper row never confers permission to use a combined fixture.
function reviewSheet(result,origin,warnings=''){
  const {summary:s,fit,config:c,old:a,next:b,verification:v}=result;
  const total=s.total;
  const stamp=board=>esc(board.file)+' · '+esc(board.sha256?.slice(0,10)||'无摘要');
  const value=n=>Number.isFinite(n)?PF.csv.mm6(n):'—';
  const shift=n=>Number.isFinite(n)&&value(n)>0?'+'+value(n):value(n);
  const pair=(x,y,cls='')=>'<td class="'+cls+'"><div>'+esc(x)+'</div><div>'+esc(y)+'</div></td>';
  const metric=(heading,count)=>'<div><span>'+heading+'</span><b>'+count+'</b> / '+total+'</div>';
  const watched=new Set(result.marginWatch.ids);
  const pins=result.rows.map(r=>{
    const p=r.action,at=r.nets.filter(Boolean).join(' / ')||'未确认';
    const risk=['WRONG_NET','BRIDGE','CONFLICT'].includes(r.status);
    const status=PF.contacts.statusNames[r.status],target=p?.target||'—';
    return '<tr data-review-pin="'+esc(r.id)+'">'+
      pair(r.id,sideNames[r.side]+' · '+r.radius,'sheet-id')+
      pair(r.net,at,risk?'sheet-risk':'')+
      '<td class="'+(risk?'sheet-risk':'')+'">'+esc(status)+(watched.has(r.id)?'<br><b>临界</b>':'')+'</td>'+
      pair(modeLabel[mode(r)],target,'sheet-mode')+
      pair(value(p?.fixture.x),value(p?.fixture.y),'sheet-num')+
      pair(shift(p?.delta.x),shift(p?.delta.y),'sheet-num')+
      pair(signed(p?.marginA,6),signed(p?.marginB,6),'sheet-num')+
      '<td class="sheet-box"><i></i></td></tr>';
  });
  const labels=fit.requireRoundHoles?fit.datumChecks.map(d=>PF.holes.describeHole(d.from.hole)):[];
  const same=labels.length>0&&new Set(labels).size===1;
  const datums=fit.residuals.map((r,i)=>{
    const bore=labels[i]&&!same?' · '+esc(labels[i]):'';
    return '<span><b>'+esc(r.id)+'</b>　'+fixed(r.error,6)+bore+'</span>';
  }).join('');
  const notices=[];
  if(watched.size)notices.push(watched.size+' 根针接近边界，表中标为“临界”。请确认坐标精度和公差预算。');
  if(warnings)notices.push(warnings);
  return '<div class="sheet-top"><h2>ProbeFit <span>针位复核单</span></h2>'+
    '<div>v'+esc(result.version)+'　·　顶视图　/　旧板坐标系　/　mm</div></div>'+
    sheetSources(a,b)+
    '<div class="sheet-metrics">'+metric('原位保留',s.modes.keep)+metric('两版可共用',s.dualUse)+metric('新版有落点',s.covered)+
    '<div><b>'+(v.ok?'共针表回读通过':'不可导出共针表')+'</b></div></div>'+
    '<p class="sheet-state">'+esc(v.message)+'　共用针中需移动 '+s.modes.common+' 根，仅新版 '+s.modes.new+' 根，无建议 '+s.modes.none+' 根。</p>'+
    '<p><b>针表</b>　'+esc(origin)+'　·　位置公差 '+esc(c.toleranceMm)+'　最大行程 '+esc(c.maxMoveMm)+'　最小针距 '+esc(c.minPitchMm)+
    '　移针步距 '+(c.moveStepMm?esc(c.moveStepMm):'连续')+'</p>'+
    '<p><b>配准</b>　A → B　旋转 '+fixed(fit.angle,4)+'°　平移 ('+value(fit.tx)+', '+value(fit.ty)+')　最大残差 '+
    fixed(fit.max,6)+'　上限 '+esc(fit.limit)+'　'+(fit.requireRoundHoles?'两版同心圆孔标称孔径与孔壁相符':'只按焊盘中心配准')+'</p>'+
    '<div class="sheet-datums"><b>残差</b>'+datums+(same?'<span>各孔均为'+esc(labels[0])+'</span>':'')+'</div>'+
    (notices.length?'<p class="sheet-note"><b>注意</b>　'+notices.map(esc).join(' ')+'</p>':'')+
    '<table class="sheet-table"><colgroup>'+[15,16,11,15,12,12,13,6].map(n=>'<col style="width:'+n+'%">').join('')+'</colgroup>'+
    '<thead><tr><th colspan="8">A　'+stamp(a)+'　 →　B　'+stamp(b)+'　 /　旧板坐标 mm　 /　仅供复核</th></tr>'+
    '<tr><th>针号<br>面 · 半径</th><th>预期网络<br>新版原位网络</th><th>原位判定</th><th>建议类别<br>新版目标</th>'+
    '<th>建议 X<br>建议 Y</th><th>位移 X<br>位移 Y</th><th>旧板余量<br>新版余量</th><th>核对</th></tr></thead>'+
    '<tbody>'+pins.slice(0,-4).join('')+'</tbody><tbody class="sheet-closing">'+pins.slice(-4).join('')+
    '<tr><td colspan="8">'+
    '<div class="sheet-end"><p>新版原位网络按针心处已知焊盘列出。未确认不代表没有铜。横线表示无建议或该项不适用。位移从原针位置算起。</p>'+
    '<p>仅适用新版的落点不可用于混测。加工前请核对导出的坐标和对应版本，另测开窗、装夹误差、机械干涉及电气接触。</p>'+
    '<div class="sheet-sign">复核人 <span></span> 日期 <span></span> 实物验证记录编号 <span></span></div></div></td></tr></tbody></table>';
}

function printView(){
  $('print-view').innerHTML=report?reviewSheet(report,measured?measurementName:'按旧板焊盘中心建表',$('notice').textContent):'';
}
