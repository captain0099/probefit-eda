// General in-context examples for the three inspection scopes and clarification.
// Each of the four classes is represented equally. No hardware data or test cases here.
export const lexicon=Object.freeze([
  [
    '能否不动任何探针直接换板？',
    '现有探针的位置全部锁死，可以沿用吗？',
    '一个位置也不要改，我能原样接着用吗？',
    '无法改动旧针床，现状能用吗？',
    '现有探针都保留，原封不动测可以吗？',
    '这次不打算返工测试架，照旧行不行？',
    '我需要拿现成的夹具直接测，不允许调位置。',
    '工装按原样使用，禁止改造。',
    '新板插上去就得能测，不得改针座。',
    '治具一律不改，测试点还对得上吗？',
    '不能动原有的针，这版能直接上机吗？',
    '夹具已经定型，只检查原位。',
    '针固定不动，现成的能用吗？',
    '不进行调整，用现有的测。',
    '我想知道原来的位置还能对上多少个？',
    '针床目前没改动，直接试能过吗？'
  ],
  [
    '两种版本都要测，想用一套针床兼容它们。',
    '我要混测，调整后还得能测旧板。',
    '改完后能否轮流测两个版号的板子？',
    '新旧产品都得上同一条线，找一套通用针位。',
    '换来换去太麻烦，能共用同一副夹具来测两版板吗？',
    '新旧两块交替测试，移动探针后得两边都够着。',
    '调一次工装同时支持前后两批。',
    '两代产品都要继续测，用公共落点行吗？',
    '同一套治具要照顾原板和改版板。',
    '两个批次轮换生产，换完针位还能一起用吗？',
    '找一个方案让老样与新样共享探针。',
    '新版本必须测，还想保留原版的测试能力。',
    '下个月会新旧混跑，两种都得照顾。',
    '能否一套工装同时兼容两个不同料号？',
    '同一个位置在两边都得接触，能做到吗？',
    '要做一副通用测试架，前后版本都通用。'
  ],
  [
    '旧板以后不用测了，改一下针床能把新板测全吗？',
    '调一下针位，只需要新版测试全覆盖。',
    '只看新板，换位置没有关系。',
    '老版本不用管，我能改针以满足新款吗？',
    '以前的板子已经淘汰，新款可以改动针的位置，能不能覆盖？',
    '上一代产品已经停产，现在只做这一代。',
    '第一批已下线，新品的探针可以重排，能保证都测到吗？',
    '夹具可以返工改造，旧板不再返测。',
    '专门给新型号调位置，尽量让测试点全覆盖。',
    '不必兼容老产品，现在的能测多少？',
    '老型号已退市，只关心改版后的产品。',
    '只验收新样品，现有位置随便改。',
    '只针对下一批，没必要测试旧产品。',
    '只服务新一代的工装，可以重新安排测针。',
    '以后不再测前一个版本，如何调整才能全检新板？',
    '允许改动测试架，只考虑最近一次改版。'
  ],
  [
    '帮我联络厂家报价。',
    '这块板怎么样？',
    '请确认价格和排产时间，可以寄到苏州吗？',
    '想让程序帮我画一块电路板。',
    '这家店质量如何，单价是多少？',
    '物流要几天？帮我查下快递。',
    '改一次治具多少钱？',
    '可以推荐卖探针的商家吗？',
    '我要开发新设备，有什么建议？',
    '工厂什么时候能交货？',
    '有没有材料的规格和寿命参数？',
    '给这块板写个程序。',
    '怎么给芯片刷固件？',
    '你能帮我做什么？',
    '给我列个采购清单。',
    '测试架装配需要哪些工具？'
  ]
].map(lines=>Object.freeze(lines)));

// Shared vocabulary only increases recall when finding illustrations.
// A term can occur in any class, including negations and questions about
// other topics. The model sees eight natural examples and the raw question,
// never these codes, a predicted answer, the score, or a PCB fact.
const dictionary=[
 ['fixture',/针床|针座|针板|针套|针盘|测架|治具|夹具|工装|测试架|测试床|测试工位/],
 ['probe',/探针|测针|针|触点|落点|点位|位置|坐标/],
 ['unit',/版本|板子|板卡|批次|料号|型号|批货|机型|产品|板号/],
 ['old',/旧|老|以前|过去|早期|前一|前代|之前|原版|原板|第一|上一|原有|早先|前期|上批|前次|上回/],
 ['new',/新|改版|当前|这次|本次|改款|本批|后一|最近|现在|下一|这版|这个|这块/],
 ['many',/两|二种|两个|前后|两代|不同|新旧|老新|新老|旧新|双方|各种/],
 ['common',/共享|共用|公共|一套|一副|一台|一张|一把|同一|通用|一起|一块儿|一并|混合/],
 ['alternate',/交错|交替|轮换|轮着|轮流|同时|来回|换着|混|都要|都得|两边|一起/],
 ['support',/支持|兼容|满足|适应|照顾|适配/],
 ['limit',/只(?!(?:有|要有|要是|要能))|专门|专用|仅|单独|专供|就看|就关心|光看|单看|纯粹|特别给/],
 ['end',/停产|下线|淘汰|不再|无需|没必要|不必|不用|不考虑|不需要|不管|退市|报废|不关心|放弃|不要求/],
 ['change',/挪|移|改|返工|返修|调|重排|重做|重新|换位置|换针|移动|更换|变动|拆|动/],
 ['permission',/允许|容许|可以|随便|没关系|能调|能移|可改|可调|可挪|可以改|都行/],
 ['lock',/锁|固定|定型|焊死|保持|铅封|封住|封死|不变|不动/],
 ['present',/原位|原地|直接|照旧|照常|原封|原样|原来|现有|现成|原状|原处|原先|接着|直接用|沿用|照搬|现状/],
 ['deny',/不能|不可|不允许|不许|不准|禁止|拒绝|不得|别|无法|莫|不让|不想|不打算|不进行|不要|一律不|不动|不改|不换|不移|不挪|不调/],
 ['coverage',/所有|全|每根|每个|覆盖|漏|测完|测到|全部|都能|都够/],
 ['cost',/价|费|钱|成本|预算|开销|工时/],
 ['buy',/买|卖|店|厂家|工厂|商家|公司|推荐|供应|采购|下单|商城/],
 ['deliver',/排产|发货|交货|交期|交付|多长时间|快递|物流|运输|邮寄|邮递|生产周期|送到|寄到/],
 ['engineering',/参数|材料|质量|规格|照片|图片|寿命|温度|电流|电压|实物|定额|耐用|工艺|材质|型号推荐/],
 ['software',/软件|程序|代码|烧录|固件|刷机|写|开发|画图|画板/]
];
function terms(text){
  const clean=text.normalize('NFKC').replace(/能不能|可不可以|行不行|要不要|是不是|够不够|该不该|好不好|有没有/g,'');
  return new Set(dictionary.filter(([,pattern])=>pattern.test(clean)).map(([key])=>key));
}

function grams(text){
  const chars=Array.from(text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''));
  const set=new Set();
  for(let n=1;n<=3;n++)for(let i=0;i+n<=chars.length;i++)set.add(chars.slice(i,i+n).join(''));
  return set;
}
const corpus=lexicon.flatMap((lines,i)=>lines.map(line=>({
  choice:'ABCD'[i],line,chars:grams(line),words:terms(line)
})));
function weights(key){
  const counts=new Map();
  for(const row of corpus)for(const t of row[key])counts.set(t,(counts.get(t)||0)+1);
  const out=new Map();
  for(const [t,n] of counts){
    const base=Math.log(1+corpus.length/(1+n));
    const w=key==='words'?Math.sqrt(base):base*[0,.095,1,1.7][Array.from(t).length];
    out.set(t,w);
  }
  return out;
}
const letters=weights('chars'),vocabulary=weights('words');
function score(query,example,weights){
  let same=0,total=0;
  for(const t of example){
    const w=weights.get(t);
    total+=w;
    if(query.has(t))same+=w;
  }
  return total?same/Math.sqrt(total):0;
}
export function similarWording(question){
  const words=terms(question),chars=grams(question);
  const ranked=corpus.map((row,index)=>{
    const value=score(chars,row.chars,letters)+2.6*score(words,row.words,vocabulary);
    const order=value===0?(index%lexicon[0].length)*lexicon.length+Math.floor(index/lexicon[0].length):index;
    return {line:row.line,choice:row.choice,value,order};
  });
  return ranked.sort((a,b)=>b.value-a.value||a.order-b.order)
    .slice(0,8).reverse().map(({choice,line})=>({choice,line}));
}
