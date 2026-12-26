// The reader can compare their interpretation with the old and new runs.
// Only archived choices are embedded. No questions are sent to a model here.
import { comparison } from './compare-phrasing.mjs';
const clues={
  S01:'“位置不许动”限定了动作。即使只验新版，移针后的落点也不能算。',
  S02:'这次同样只验新版，但现在允许拆装。改针后能测新版就算数。',
  S03:'售后件和量产件分别用早期版和改版，换完针后两边都要测。',
  S04:'合并采购需要物料和订单信息。',
  S05:'先看“一处不改”能过多少。两批货同时在场，没有授权调整针位。',
  S06:'还得问两件事。能否调针？调好以后要不要再测旧版？',
  S07:'两个板号交错上线，换板时只有一副针床。',
  S08:'A01 不必保留。调整以后只要求接触 A02。',
  S09:'“一动不动”说的是存放情况。锈蚀取决于材料和环境，板图给不了答案。',
  S10:'老版维修已经结束，允许改造治具给新版单独使用。',
  S11:'行程为零，不允许移动到别的位置。',
  S12:'允许初次调针，之后老样和新样要直接互换。',
  S13:'返修与新订单共用落点，旧图和新图都要查。',
  S14:'排除了改针后的方案，只计算现状。',
  S15:'这是测量方法和开窗边界的问题。需要先确定实际开窗和测量条件。',
  S16:'只要适配这次打样。旧板已报废，治具允许调整。',
  S17:'位置必须保持不变。',
  S18:'调针后两个版本都要覆盖全部测试点。',
  S19:'原版无需保留，统计调针后的新版覆盖。',
  S20:'先确定要比较哪些变化。板图改动、网络差异和移针数量是不同的量。',
  S21:'上一批不再上机，针座可以重调。',
  S22:'新老机型轮着使用同一张测试床。',
  S23:'电流取决于待测电路和测试规范，不能按几何结果确定。',
  S24:'允许改 PCB，治具上的原针位置仍然锁定。',
  S25:'只能返工一次，之后两代板都要适配这副架子。',
  S26:'按下发坐标锁定，不计算调针后多出来的点。',
  S27:'问的是工时费用。即使要共用夹具，几何复核也不能报价。',
  S28:'明确允许调整，只考虑这次的板。',
  S29:'需要查探针的物料型号和规格。',
  S30:'新板专用，允许移动针位。',
  S31:'改完工装，已售旧板和新板都要能接触。',
  S32:'要求原封不动，按原针表在新版上复核。'
};
const labels={A:'不调整',B:'两种都测',C:'只测新版',D:'其他','?':'运行异常'};
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function phrasingCard(){
  const {stats,rows,before,after,total,improved,regressed}=comparison('operator');
  const options=stats.map(r=>{
    if(!/^S\d\d$/.test(r.id)||!clues[r.id])throw Error('Missing interpretation for '+r.id);
    return '<option value="'+r.id+'" data-mode="'+r.correct+'" data-clue="'+escape(clues[r.id])+'">'+
      r.id+'　'+escape(r.question)+'</option>';
  }).join('');
  const names=['不调整','两种都测','只测新版','其他或不明确'];
  const keys=names.map((name,i)=>'<button data-guess="'+'ABCD'[i]+'" aria-pressed="false">'+name+'</button>').join('');
  const choices=rows.map(r=>{
    for(const log of [r.a,r.b]){
      if([...log.answers].some(letter=>!labels[letter]))throw Error('Unexpected response');
    }
    return '<tr data-before="'+r.a.answers+'" data-after="'+r.b.answers+'"><th scope="row">'+escape(r.model)+
      '</th><td></td><td></td></tr>';
  }).join('');
  return '<div class="word-check" id="phrasing" hidden>'+
    '<div class="minor">问法对照　/　'+stats.length+' 句模拟提问</div>'+
    '<h3>你会先查哪一项？</h3>'+
    '<p>选一个条件，和同一批 '+rows.length+' 个模型对照。不读取 PCB，不计入上面的验收。你的选择只在当前页面显示。</p>'+
    '<div class="word-nav"><button id="word-prev">上一句</button><select aria-label="选择一句模拟提问" id="word-select">'+options+'</select>'+
    '<button id="word-next">下一句</button></div>'+
    '<div class="word-card"><strong id="word-question" aria-live="polite"></strong>'+
    '<div class="word-keys" role="group" aria-label="选择你的理解">'+keys+'</div>'+
    '<div id="word-answer" role="status" aria-live="polite"></div>'+
    '<table id="word-log" hidden><thead><tr><th>模型</th><th>0.8</th><th>0.9</th></tr></thead><tbody>'+choices+'</tbody></table></div>'+
    '<p>全部 '+total+' 次分类，0.8 版答对 '+before+' 次，0.9 版答对 '+after+' 次。其中 '+improved+' 次由错变对，'+regressed+
    ' 次由对变错。样本由项目编写，不能推算实际用户提问的准确率。</p></div>';
}
