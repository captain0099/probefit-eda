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

// Use contiguous characters rather than a tokenizer dependency. Length is
// measured in Unicode code points, after normalization for retrieval only.
// No user text is written to the index, and the index has no board context.
function features(s){
  const text=Array.from(s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''));
  const set=new Set();
  for(let n=1;n<=3;n++){
    for(let i=0;i+n<=text.length;i++)set.add(text.slice(i,i+n).join(''));
  }
  return set;
}
const corpus=lexicon.flatMap((lines,index)=>lines.map(line=>({
  choice:'ABCD'[index],line,tokens:features(line)
})));
const frequency=new Map();
for(const row of corpus)for(const t of row.tokens)frequency.set(t,(frequency.get(t)??0)+1);
// Unigrams are weak hints. Downweight very common fragments and very long
// examples. Query normalization is constant across all candidates.
const weight=new Map();
for(const [t,n] of frequency){
  const factor=[0,.095,1,1.7][Array.from(t).length];
  weight.set(t,factor*Math.log(1+corpus.length/(1+n)));
}
export function similarWording(question){
  const query=features(question);
  const ranked=corpus.map(({choice,line,tokens},index)=>{
    let common=0,total=0;
    for(const t of tokens){
      const w=weight.get(t);
      total+=w;
      if(query.has(t))common+=w;
    }
    const order=common===0?(index%lexicon[0].length)*lexicon.length+Math.floor(index/lexicon[0].length):index;
    return {order,choice,line,score:common/Math.sqrt(total)};
  });
  // For empty overlap, interleave the lists instead of filling all slots
  // from the first section. Other ties follow the frozen source order.
  // Put the closest example immediately before the user's question.
  return ranked.sort((a,b)=>b.score-a.score||a.order-b.order)
    .slice(0,8).reverse().map(({choice,line})=>({choice,line}));
}
