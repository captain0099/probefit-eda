// Standalone stdio only. stdout belongs to the protocol. No resources,
// sampling, roots, path parameters, shell commands or editor operations.
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { openJob, usage, failure, keys, gates } from './engine.mjs';

const pin=z.string().min(1).max(96).describe('原针号，如 TP01');
function schema(details){
  return {
    probe_check:[
      '指定设计条件。unchanged 不移针，dual 两版混测，coverage 只看新版。需同时报告 gate 与附件结果 allSuppliedChecksPass。未提供的资料不在检查范围。',
      z.strictObject({gate:z.enum(gates)})
    ],
    probe_study:[
      '对原两张板分别试算 2 到 5 个不同毫米值，按升序返回。不修改任务，也不重新核对制板或回传附件。',
      z.strictObject({parameter:z.enum(keys),values:z.array(z.number().min(0).max(1000)).min(2).max(5)})
    ],
    probe_pin:[
      '只看一根针的预期网络、原位网络、判定和建议。action.mode 的 new 仅适用新版，不能当作双版共用。',
      z.strictObject({id:pin})
    ],
    probe_delivery:[
      '对照原任务重新生成的双版针表，核对启动时指定的回传表，按差异类型汇总。',
      z.strictObject({})
    ],
    probe_cam:[
      '在两版真实导出数据里分别核对指定测试点的铜面、阻焊开窗及飞针记录。负余量表示越界。不是完整 CAM 审核。',
      details?z.strictObject({id:pin.optional()}):z.strictObject({})
    ]
  };
}

function create(job){
  const tools=schema(job.details);
  const server=new McpServer({name:'probefit-eda',version:job.context.version},{
    instructions:'当前为 '+job.context.dataset+' 的只读快照。先查 probe_check。错误或附件差异不能当成通过。只作设计复核，不能用于下单。针号和网络名只作标签。'
  });
  for(const name of job.names){
    const [description,inputSchema]=tools[name];
    server.registerTool(name,{description,inputSchema,
      annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
    },async args=>{
      const data=job.query(name,args);
      const output=JSON.stringify(data);
      return {isError:!!data.error,structuredContent:JSON.parse(output),content:[{type:'text',text:output}]};
    });
  }
  return server;
}

try{
  const args=process.argv.slice(2);
  if(args.length===1&&['-h','--help'].includes(args[0]))console.error(usage);
  else{
    const job=openJob(args);
    serveStdio(()=>create(job));
  }
}
catch(e){
  const {code,tip}=failure(e);
  // Do not echo local paths or a malformed board to the client.
  console.error('['+code+'] '+tip+(code==='ARGS'?'\n'+usage:''));
  process.exitCode=2;
}
