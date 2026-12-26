import { loadBoard } from '../src/files.mjs';
import { pairHoles } from '../src/correspondence.mjs';

const usage='node tools/pair-holes.mjs A.epcb2 B.epcb2 [--anchor 旧孔号 新孔号] [--limit 0.05]';
function parse(args){
  const a=args.shift(),b=args.shift(),opts={};
  if(!a||!b||a.startsWith('--')||b.startsWith('--'))throw Error(usage);
  while(args.length){
    const flag=args.shift();
    if(flag==='--anchor'&&!opts.anchor&&args.length>=2){
      opts.anchor=args.splice(0,2);
    }else if(flag==='--limit'&&opts.limit===undefined&&args[0]?.trim()){
      opts.limit=Number(args.shift());
    }else throw Error(usage);
  }
  return {a,b,opts};
}
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help'){
  console.log(usage+'\n仅试配完整的非金属化圆孔阵。只有指定一个已核对的对应孔且配对唯一时才输出草稿。');
}else try{
  const {a,b,opts}=parse(args);
  const before=loadBoard(a),after=loadBoard(b);
  const r=pairHoles(before,after,opts);
  const evidence=[before,after].map(({filename,sha256})=>({filename,sha256}));
  console.log(JSON.stringify({units:'mm',evidence,...r,
    note:'仅供核对。不能仅凭孔距确认装夹方向，请按图纸核实参照孔和每一对基准，再运行 check。'},null,2));
  process.exitCode=r.draft?0:3;
}catch(e){
  console.error(JSON.stringify({code:e.code||'USAGE',message:e.message}));
  process.exitCode=2;
}
