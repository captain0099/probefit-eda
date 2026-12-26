# 用 MCP 查询一对板图

工程师把两张板、复核条件和可选附件交给本机的 ProbeFit 进程。助手可以问“旧针一根不动，有几根能用？”或“换两版混测呢？”。工具参数里没有文件名或命令，也没有修改工程、安装软件或下单的入口。

**想直接看证据**　[实测记录](verified.json)中查找 `example:mask`。这次通信里，设计上的 16 根都能共用，回传表却有一根移过头，制板开窗又和原设计不符。`gate.passed` 为 true，`allSuppliedChecksPass` 为 false。不能只摘录“16 根通过”。

## 先跑公开试板

普通网页和原来的命令行仍可独立使用。这个可选接入需要 Node.js 20+ 和 npm。在仓库根目录执行下方命令。前一步联网下载锁定的依赖，第二步在本机启动客户端和服务器进程，无须模型、密钥或嘉立创客户端。

```sh
npm ci --prefix integrations/mcp --ignore-scripts --no-fund --no-audit
npm --prefix integrations/mcp run verify
```

核对末行以 `OK` 开头。需要留档时，在仓库根目录运行 `node integrations/mcp/verify.mjs --out verification.local.json`。只写新文件。对照两次记录的 `inputs`、`checks`、`datasets`。运行时间和 Node 版本可不同。没有安装可选依赖时，`node --test test/mcp.test.mjs` 仍可验证查询逻辑。

### 连接支持标准输入输出的助手

以 [Codex MCP 配置](https://developers.openai.com/codex/mcp/)为例。把路径换成自己克隆的源码位置，保留 `--example` 和样例名。这个例子不需要把私有工程交给助手。在其他宿主里同样填写 `command` 和 `args`。不要把 `npm run verify` 当成服务端命令。

```toml
[mcp_servers.probefit]
command = "node"
args = ["D:/EDA/probefit-eda/integrations/mcp/server.mjs", "--example", "mask"]
```

可以这样问助手。

> 先用 probe_check 按 dual 核对两版。再查回传表和制板开窗。只要交接有一处没过，就分别说清哪份资料不符。TP01 的铜面和开窗各剩多少余量？

| 查询 | 预期 |
| --- | --- |
| `probe_check({"gate":"dual"})` | `gate.count` 为 16，设计条件通过。合并已提供的附件后未通过 |
| `probe_delivery({})` | 16 根回传，其中 15 根一致，1 根不符合 |
| `probe_cam({"id":"TP01"})` | 新版铜余量 +0.0556 mm，阻焊开窗余量 −0.0206 mm，出现 `MASK_SHAPE` 和 `MASK_OUT` |
| `probe_pin({"id":"TP01"})` | 设计建议相对原针沿 X 移 0.4572 mm。这一项不评价实际制板附件 |
| `probe_study({"parameter":"toleranceMm","values":[0.1,0.1556,0.16]})` | 设计共用数依次 16、16、15。试算不会修改原参数，也不把旧附件套到新条件上 |

这里把两类故障放在同一次查询中。回传表是[模拟的偏移](../../examples/delivery/offset.csv)，制板文件是[内缩 3 mil 的真实编辑器导出](../../examples/mask-check/)。前者核对旧任务对应的回传坐标，后者核对原任务重新生成的双版针表。两项都不能替对方作证。

换示例时更改 `--example` 后的名字并重启这个服务器。`eco` 展示原位 7 根、两版共用 9 根、仅看新版 13 根，TP03 的 3V3 在原位变成 GND。`frame` 展示 16 根原位保留。`dual` 可查公差。`datum` 故意让定位偏差超限，返回 `DATUM_RESIDUAL`，不提供针数。`mask` 才同时带着两份附件。所有自制样本均开放逐针查询。

## 仅绑定自己指定的本地文件

把宿主的 `args` 换成下面这组示例参数，注意用绝对路径。只启用需要的文件。不能将 `--example` 和自选路径混用。

```json
[
  "D:/EDA/probefit-eda/integrations/mcp/server.mjs",
  "--old", "D:/review/A.epcb2",
  "--new", "D:/review/E.epcb2",
  "--plan", "D:/review/plan.json"
]
```

| 可选启动参数 | 作用 |
| --- | --- |
| `--csv` 加原始 CSV 路径 | 从针表建任务。省略时按旧板选点 |
| `--received` 加回传 CSV 路径 | 增加 `probe_delivery`。回传件与原始针表必须分开 |
| `--cam-a`、`--cam-b` 各加一个已解压目录 | 增加 `probe_cam`。每版读取[五个固定文件](../../examples/mask-check/)。单面无孔 TEST、指定导出版本等限制仍适用 |
| `--details` | 允许用针号查询网络、状态和建议的相对移动量，同时允许按针号查开窗余量。部分特殊字符的标签会被拒绝 |

自选文件默认只返回汇总。`probe_check` 的 `unchanged` 要求旧针不动，`dual` 要求整套双版针位回读合格，`coverage` 只看新版是否都有设计建议。未提供的附件不会核对，请同时看 `attachments`。`probe_study` 一次仅接受 2 到 5 个不同毫米值，参数包括 `toleranceMm`、`radiusMm`、`moveStepMm`、`minPitchMm` 与 `maxMoveMm`。针表自带的半径优先于默认值。

- 只用本机可信的直接文件和目录。进程启动时分别读取输入，读取前先保存并停止改动。给工具发消息不会触发重新读盘。每次换版、改文件或换批次后重启该进程。`snapshot` 是按载入内容计算的短标识，便于比对本次数据，不能证明文件来源或导出批次一致。
- `isError` 表示这次工具调用没有给出有效判定。正常返回的 `passed:false` 或 `ok:false` 是复核发现差异。定位失败时先停下核对基准。任何结果都不等同于实物通过。
- 服务端只使用标准输入输出。宿主可能把统计、工具结果或启动参数发送给在线模型，自选文件的摘要也可能涉及商业信息。请按保密要求决定是否接入。需要完全离线时可单独使用网页和本机命令行。

## 实测范围

[验证程序](verify.mjs)使用 [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) 的正式客户端和服务端 2.6.0，按 [stdio 传输规则](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio)分别连接 2025-11-25 和 2026-07-28 两版协议。每版启动 6 次，包含一次直接绑定公开文件的默认汇总模式。合计检查 38 个响应和 10 次预期拒绝。两种协议的业务结果逐项相同，公开记录保留一份内容和两组摘要。此处的 `local` 仍然使用公开试板。

测试覆盖真实子进程、列出工具、并发查询、参数拒绝、定位失败、隐私开关和几何结果。没有连接用户的商业模型、代改宿主配置或把协议连接次数计入[模型开发方数](../../docs/models/)。[查询内核](engine.mjs)和[服务入口](server.mjs)分开，普通命令行和离线网页不加载 SDK。
