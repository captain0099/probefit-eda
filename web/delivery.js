// The returned table is scoped to this dialog. It never replaces measured
// and is not persisted in a reopened HTML report or the feedback brief.
function deliveryBanner(job){
  const n=job.counts;
  const text=job.ok?'与原任务一致':job.state==='CHANGED'?'坐标改过，请复核':'回传表未通过';
  return '<div class="return-banner '+job.state+'"><div><strong>'+text+'</strong>'+
    '<small>原任务 '+job.expected+' 根　收到 '+job.received+' 根</small></div>'+
    '<div><b>'+n.MATCH+' / '+job.expected+'</b><small>逐针一致</small></div></div>'+
    '<div class="return-counts">'+[['MISSING','缺针'],['EXTRA','多针'],['CHANGED','仅改坐标'],['BLOCKED','不符合']].map(([key,title])=>
      '<span class="'+(n[key]?key:'')+'">'+title+' <b>'+n[key]+'</b></span>').join('')+'</div>';
}
function returnedPin(row){
  const {expected:a,received:b}=row;
  const names=PF.delivery.deliveryLabels;
  const warn=s=>'<p class="return-note">'+esc(s)+'</p>';
  const signal=row.status==='MATCH'?'针号、参数和坐标一致，两版指定焊盘均符合。':
    row.status==='CHANGED'?'两版仍能接触，但回传坐标和共针表不同。请核对改动。':
      row.issues.map(issue=>issue.detail).join('');
  const table=[['网络','net'],['X / mm','x'],['Y / mm','y'],['探测面','side'],['半径 / mm','radius'],['旧板焊盘','pad']];
  const field=(p,key)=>!p?'—':key==='side'?sideNames[p[key]]:String(p[key]);
  const compare='<table class="return-table"><thead><tr><th>字段</th><th>双版共针表</th><th>回传表</th></tr></thead><tbody>'+
    table.map(([title,key])=>{
      const diff=a?.[key]!==b?.[key];
      return '<tr'+(diff?' class="changed"':'')+'><th scope="row">'+title+'</th><td>'+
        esc(field(a,key))+'</td><td>'+esc(field(b,key))+'</td></tr>';
    }).join('')+'</tbody></table>';
  const margins=row.old&&row.next?'<div class="return-margins">'+[row.old,row.next].map((m,i)=>
    '<div class="'+(m.ok?'safe':'unsafe')+'"><span>'+(i?'新版':'旧板')+' · '+esc(m.pad)+' 余量</span>'+
    '<b>'+concise(m.marginMm,9)+' mm</b><small>'+(m.ok?'满足接触条件':esc(m.hit&&m.hit!==m.pad?'实际接触 '+m.hit:PF.contacts.statusNames[m.status]))+'</small></div>').join('')+'</div>':'';
  const drift=row.delta?.mm?kv('相对共针表 ΔX / ΔY',concise(row.delta.x,6)+' / '+concise(row.delta.y,6)+' mm'):'';
  const pitch=row.pitch?kv('针距 · '+row.pitch.other,concise(row.pitch.mm,9)+' < '+concise(row.pitch.minimumMm,9)+' mm'):'';
  const steps=row.grid&&!row.grid.ok?kv('原针移位 / 步距',concise(row.travel.x,7)+'、'+concise(row.travel.y,7)+' / '+concise(row.grid.stepMm,7)+' mm'):'';
  const jump=a&&rowIndices.has(row.id)?'<button class="text-btn" data-jump="'+rowIndices.get(row.id)+'">看原任务中的 '+esc(row.id)+icon('next')+'</button>':'';
  return '<div class="return-detail '+row.status+'"><div class="return-head"><b>'+esc(row.id)+'</b><span>'+names[row.status]+'</span></div>'+
    warn(signal)+drift+pitch+steps+margins+compare+jump+'</div>';
}

function displayDelivery(job,host,sample){
  const states=PF.delivery.deliveryLabels;
  const rows=job.rows,focus=rows.findIndex(p=>p.status!=='MATCH');
  const first=focus<0?0:focus;
  const item=(r,i)=>option(i,r.id+' · '+states[r.status],i===first);
  const choices=rows.length<=40?
    '<div class="return-grid" role="group" aria-label="按针号查看回传结果">'+rows.map((r,i)=>
      '<button data-return="'+i+'" class="'+r.status+'" aria-label="'+esc(r.id+' · '+states[r.status])+'" title="'+esc(states[r.status])+'">'+esc(r.id)+'</button>').join('')+'</div>':
    '<label class="field">选择一根针<select id="return-list">'+rows.map(item).join('')+'</select></label>';
  const source=job.receivedFile;
  const same=job.originalFile?.sha256&&job.originalFile.sha256===source.sha256;
  host.innerHTML=(same?'<p class="return-warning">两份 CSV 字节完全一样。请确认原始针表来自独立的任务记录。误把回传件当作原始任务会漏掉缺针。</p>':'')+
    deliveryBanner(job)+choices+'<div id="return-probe" aria-live="polite"></div>'+
    '<details class="file-proof"><summary>核对输入与判据</summary>'+
    kv('回传表',(sample?'模拟 · ':'')+source.file)+
    (sample?'':kv('SHA-256',source.sha256||'当前浏览器无法计算'))+
    kv('旧板',job.old.file)+kv('新版',job.next.file)+kv('原始来源',measured?measurementName:'旧板选点')+
    (job.originalFile?.sha256?kv('原表 SHA-256',job.originalFile.sha256):'')+
    kv('位置公差',concise(job.config.toleranceMm,8)+' mm')+kv('最大基准残差',concise(job.fitMaxMm,8)+' mm')+
    '<p>使用最初生成共针表时的两版板图、配置和原针表。按针号核对字段与坐标，检查两个指定焊盘、行程、步距和同面针距。不重新分配。身份字段不符时暂停该针接触判定。</p>'+
    '<p>按导出数值核对。换行、行序和数字末尾的零不影响结果。坐标只要改过，就算仍能接触也须复核。</p></details>'+
    '<div class="actions">'+(sample?'<button class="secondary" id="return-source">模拟表 CSV</button>':'')+
      '<button class="secondary" id="return-json">核对记录 JSON</button>'+act('close','返回','primary')+'</div>'+
    '<p>'+(sample?'模拟数据仅供练习。':'')+'结果只核对设计文件，仍需实物确认。记录含设计信息，请妥善保管。</p>';
  const pills=all('[data-return]',host);
  const show=index=>{
    for(const [i,pill] of pills.entries())pill.setAttribute('aria-pressed',String(i===index));
    $('return-probe').innerHTML=returnedPin(rows[index]);
  };
  for(const [i,pill] of pills.entries())pill.onclick=()=>show(i);
  if(!pills.length)$('return-list').onchange=e=>show(Number(e.target.value));
  show(first);
  $('return-json').onclick=()=>download('ProbeFit-delivery.json',prettyJSON(job),'application/json');
  if(sample)$('return-source').onclick=()=>download('ProbeFit-'+sample.file,sample.text,'text/csv');
}

function openDelivery(lesson=false){
  if(!fixture||replaySource)return;
  const examples=scenario==='2'&&JSON.stringify(plan)===JSON.stringify({...PF.plan.defaults,...samplePlan})?
    payload.example.returns:[];
  const labels=['漏一根','改针号','取两位','移过头','倒序'];
  const practice=examples.length?'<div class="return-practice" role="group" aria-label="试用五张模拟回传表">'+examples.map((ex,i)=>
    '<button class="secondary" data-sample-return="'+i+'" aria-pressed="false">'+labels[i]+'</button>').join('')+'</div>':'';
  modal('核对回传针表','<div class="return-file"><div><b>'+esc(boardLabel(boardA,boardB))+' → '+
    esc(boardLabel(boardB,boardA))+'</b><small>'+esc(measured?measurementName:'旧板选点')+' · 原任务 '+report.summary.total+' 根</small></div>'+
    '<label class="primary file-btn">选回传 CSV<input id="return-input" type="file" accept=".csv,.tsv,.txt"></label></div>'+
    practice+'<div class="return-meta" role="status" id="return-meta"></div><div id="return-result"></div>',true);
  const input=$('return-input'),host=$('return-result'),meta=$('return-meta');
  const pills=all('[data-sample-return]');
  let generation=0;
  async function run(sample,index=-1){
    const file=sample??input.files[0];
    if(!file)return;
    const stamp=++generation;
    const active=()=>host.isConnected&&$('dialog').open&&stamp===generation;
    const source={file:sample?sample.file:file.name};
    host.replaceChildren();$('form-error').textContent='';
    meta.textContent='正在核对…';
    for(const [i,button] of pills.entries())button.setAttribute('aria-pressed',String(i===index));
    try{
      const text=sample?sample.text:await readLocal(file,4194304,source);
      if(!active())return;
      const record=PF.delivery.compareDelivery(boardA,boardB,plan,measured,text);
      record.receivedFile=source;
      if(measured)record.originalFile={file:measurementName,sha256:measurementSha256};
      if(sample)record.simulated=true;
      meta.textContent=(sample?'模拟回传 · ':'回传文件 · ')+source.file;
      displayDelivery(record,host,sample);
    }catch(e){
      if(!active())return;
      host.replaceChildren();meta.textContent='无法核对 · '+source.file;
      failDialog(e.name==='NotReadableError'?new Error('无法读取该文件。请确认仍可访问，重新选择保存在本机的 CSV。'):e);
    }
  }
  input.onchange=()=>{run(null);input.value='';};
  for(const [i,button] of pills.entries())button.onclick=()=>run(examples[i],i);
  if(lesson&&examples.length)run(examples[0],0);
  else host.innerHTML='<p>从最初的板图、配置和原针表复算应交的双版针表，再核对发回的文件。本次核对不会替换当前针表。</p>'+
    '<p>请使用七列双版共针表，单位 mm。回传表只用于比对，不要将它作为原始任务。</p>'+
    '<code>id,net,x_mm,y_mm,side,radius_mm,pad</code>';
}
