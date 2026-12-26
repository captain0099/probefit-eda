function studyReach(){
  const t=current()?.screen?.minimum?.travelMm;
  if(!(t>0&&t<=1000))return openStudy();
  const low=Math.max(0,Math.floor(t*100-.000001)/100),high=Math.min(1000,Math.ceil(t*100+.000001)/100);
  openStudy({key:'maxMoveMm',values:[low,Number(t.toFixed(9)),high]});
}
function openStudy(preset){
  const {sampleStudy,combineStudy,studyCSV,studyValues,parameters}=PF.study;
  const initial={
    toleranceMm:[0,.05,.08,.1,.12,.14,.15,.16,.18,.2,.25,.3,.35],
    radiusMm:[.1,.15,.2,.25,.3,.35,.4,.45,.5],
    maxMoveMm:[0,.2,.3,.4,.42,.5,.75,1,2,3,4,5,6],
    moveStepMm:[0,.01,.0254,.05,.1,.2,.25,.5],
    minPitchMm:scenario==='pitch'?[4.62,4.66,4.6784,4.69,5]:[0,.8,1,1.27,1.5,2,2.54,3,4,5,5.08]
  };
  if(!preset&&scenario==='pitch')preset={key:'minPitchMm',values:initial.minPitchMm};
  if(preset)initial[preset.key]=preset.values;
  const mark={keep:'原',common:'共',new:'新',none:'×'};
  modal('参数试算', '<p>一次改变一个治具参数。每一列都重新配准、分配并检查间距，整套共针还会用 CSV 回读两版。</p>'+
    '<div class="study-controls"><label class="field">参数<select id="study-key">'+Object.entries(parameters).map(([k,v])=>option(k,v)).join('')+'</select></label>'+
    '<label class="field">取值 · mm（逗号分隔）<input id="study-values" autocomplete="off" spellcheck="false"></label><button class="primary" id="study-run">重新试算</button></div>'+
    '<div id="study-output" aria-live="polite"></div>',true);
  $('dialog').classList.add('picking');
  const controls=$('study-key'),field=$('study-values'),run=$('study-run'),out=$('study-output');
  if(preset)controls.value=preset.key;
  let generation=0;
  const setDefaults=()=>{
    const k=controls.value;
    field.value=[...new Set([...initial[k],plan[k]])].sort((a,b)=>a-b).join(', ');
  };
  function show(result) {
    const k=result.parameter,samples=result.samples;
    const changed=result.changes.filter(x=>x.changed);
    const index=result.changes.map((x,i)=>({...x,i})).sort((a,b)=>Number(b.changed)-Number(a.changed));
    const header=samples.map((s,i)=>'<th scope="col"><button data-col="'+i+'" title="带入 '+s.value+' mm">'+s.value+'</button></th>').join('');
    const overview=(label,key)=>'<tr class="study-summary"><th>'+label+'</th>'+samples.map(s=>
      '<td>'+s.summary[key]+'</td>').join('')+'</tr>';
    const verified='<tr class="study-summary"><th>整套回读</th>'+samples.map(s=>
      '<td class="'+(s.verified?'ink-keep':'muted')+'">'+(s.verified?'通过':'—')+'</td>').join('')+'</tr>';
    const contested=samples.some(s=>s.contentionDeficit);
    const shortage=contested?'<tr class="study-summary"><th>争用缺口</th>'+samples.map(s=>
      '<td>'+s.contentionDeficit+'</td>').join('')+'</tr>':'';
    const notes=(contested?'<p>带「争」的单元格有候选争用。争用缺口只统计有候选的针，表示至少还缺几个不同焊盘。无候选的针另计，缺口为 0 也可能无法覆盖。</p>':'')+
      (samples.some(s=>s.rows.some(r=>r.fixedPin))?'<p>「避」表示已避开同面固定针，「距」表示最近目标的整个有效区域都不满足该针距。点单元格查看具体距离。</p>':'')+
      (k==='moveStepMm'?'<p>步距为 0 时允许连续移动。每个非零值都按旧治具坐标系在原针周围重新选点，不能用较小步距的结果直接推断下一列。</p>':'')+
      (k==='radiusMm'&&result.fixedRadii?'<p>CSV 为 '+result.fixedRadii+' 根针指定了半径。这些针不随默认半径改变。</p>':'')+
      (samples.some(s=>s.truncated)?'<p>部分列达到针距搜索上限，可能还有其他可行分配。</p>':'');
    const keyLegend=Object.entries(modeLabel).map(([m,name])=>'<span><i class="bg-'+m+' dot"></i>'+name+'</span>').join('');
    out.innerHTML=notes+'<div class="study-caption"><b>'+changed.length+' 根针的判定、候选或落点变化</b>'+
      '<span>点击单元格，将该数值带回复核页</span></div>'+
      '<div class="matrix-key">'+keyLegend+'</div>'+
      '<div class="matrix"><table><thead><tr><th scope="col">针号 · 网络</th>'+header+'</tr></thead>'+
      '<tbody>'+overview('两版共用','dualUse')+overview('新版覆盖','covered')+shortage+verified+
      index.slice(0,500).map(({id,net,changed,i})=>'<tr><th scope="row" title="'+esc(id+' · '+net)+'">'+(changed?'● ':'')+esc(id)+' <small>'+esc(net)+'</small></th>'+
        samples.map(({value,rows},n)=>{
          const r=rows[i],hint=esc(r.id+' · '+value+' mm · '+statusNames[r.status]+' · '+modeLabel[r.mode]+(r.target?' → '+r.target:'')+(r.contested?' · 候选争用':'')+
            (r.fixedPin?' · '+(r.pitchBlocked?'针距不足 ':'避让 ')+r.fixedPin:''));
          return '<td><button data-col="'+n+'" data-index="'+i+'" class="cell '+r.mode+'" title="'+hint+'" aria-label="'+hint+'">'+mark[r.mode]+(r.contested?' · 争':'')+(r.fixedPin?r.pitchBlocked?' · 距':' · 避':'')+'</button></td>';
        }).join('')+'</tr>').join('')+'</tbody></table></div>'+
      (index.length>500?'<p>表格仅展示前 500 项，下载包含全部针位。</p>':'')+
      '<p>表内是所选离散条件下的结果。点数相同的两列也可能分配给不同的焊盘。实际生产请留出工艺余量。</p>'+
      '<div class="actions">'+act('close','关闭')+'<button id="download-study" class="secondary">'+icon('download')+'全部试算 CSV</button></div>';
    $('download-study').onclick=()=>download('ProbeFit-'+k+'.csv',studyCSV(result),'text/csv');
    out.onclick=e=>{
      const btn=e.target.closest('[data-col]');
      if(!btn)return;
      const s=samples[Number(btn.dataset.col)],r=s.rows[Number(btn.dataset.index)];
      closeModal();clearFilters();if(r)selected=r.id;adjust(k,s.value);
      if(r&&report)selectPin(r.id);
    };
  }
  async function runStudy(){
    const turn=++generation;
    $('form-error').textContent='';out.replaceChildren();
    try{
      const k=controls.value,values=studyValues(k,field.value.trim());
      const samples=[];
      for(const v of values){
        out.textContent='正在核对 '+(samples.length+1)+' / '+values.length+' 组条件…';
        if(report.summary.total>80||samples.length%4===0)await new Promise(r=>requestAnimationFrame(r));
        if(turn!==generation||!out.isConnected||!$('dialog').open)return;
        samples.push(sampleStudy(boardA,boardB,plan,measured,k,v));
      }
      out.textContent='';
      show(combineStudy(boardA,boardB,plan,measured,k,samples));
    }catch(e){out.textContent='';failDialog(e);}
  }
  run.onclick=runStudy;
  controls.onchange=()=>{setDefaults();runStudy();};
  field.oninput=()=>{generation++;out.textContent='输入已更改。点「重新试算」更新各列。';};
  field.onkeydown=e=>{if(e.key==='Enter')runStudy();};
  setDefaults();runStudy();
}
