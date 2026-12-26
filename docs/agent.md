# 让 Agent 解释针床复核结果

给能运行本地命令的助手打开项目目录，指明 [技能文件](../skills/probefit-eda/SKILL.md)。例如输入下面这段话。

> 请按 skills/probefit-eda/SKILL.md 复核 PF-Link 的 A、C 两版。旧针能不能原样用？TP03 挪到 TP04 能不能混测？只引用本次计算得到的证据。

源码与 Node.js 20+ 足够完成这一步。可以直接让已获授权的助手读取技能文件。ProbeFit 运行时无需另接模型服务。若在远程 Agent 中处理客户项目，命令、参数和终端回显仍可能被传出本机，请按实际保密范围决定哪些数据可以给它看。也可以直接在本机终端自己跑。

需要限制助手能查哪些文件时，可在启动时选定一对板图，使用[本地 MCP 接口](../integrations/mcp/)。若有回传表或开窗附件，先查看 `probe_check` 的 `attachments`。即使设计共用数是 16，也要单独报告附件中的差异。

## 两次调用

先让工具核算整套针。`--brief` 把标准输出限制为一份精简 JSON。混测用 `--gate dual`，不能只看程序有没有跑完。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to C_ECO --plan examples/plan.json --gate dual --brief
```

对照 `schema = probefit.brief.v1`，应得到进程退出码 3、`gate.passed = false`。16 根中原位保留 7 根、移后共用 2 根、仅新版 4 根、无建议 3 根。`summary.dualUse` 为 9，`summary.covered` 为 13。`verification.ok` 为 false，不能导出完整双版共针表。

只有在需要且允许读取这根针的名称、网络、相对移动及判定细节时，再加 `--pin`。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to C_ECO --plan examples/plan.json --gate dual --pin TP03 --brief
```

加上针号后仍核算全部 16 根，避免漏掉对目标的争用。新增 `pin` 给出 TP03 的预期网络 3V3，原针心下的网络 GND，建议目标 TP04。`pin.action.mode` 为 `new`，所以这处移动只适用于 C 版。可在[交互页面](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)和[原生画布](native/)复核。

## 试算与停机

```sh
node cli.mjs study examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --parameter moveStepMm --values 0,0.05,0.1,0.2,0.25 --brief
node cli.mjs check examples/PF-Link --from A_Base --to D_Datum --plan examples/plan.json --gate dual --brief
```

第一条退出 0，查看 `samples` 得到 16、16、16、15、16 根可共用，`verified` 依次为真、真、真、假、真。第二条退出 2，标准输出为空，标准错误为 `kind = error`、`error.code = DATUM_RESIDUAL`。这次没有可复用针数。需要查看具体位置时，在允许访问设计数据的本地终端去掉 `--brief`。

## 哪些内容会被保留

| 操作 | 包含什么 | 分享前注意 |
| --- | --- | --- |
| 网页「试用统计摘要」或 `check --brief` | 版本、输入类别、各档数量、回读结果和注意事项，命令指定条件时另有 gate | 不输出文件名、网络名、针号、图元 ID、校验值和坐标。数量与状态也可能敏感 |
| `study --brief` | 试算的参数名和取值、各轮汇总、变化数量 | 可能暴露工艺参数 |
| `check --brief --pin` | 另含指定针和相关焊盘、网络、相对移动与余量 | 仅在授权范围内使用 |
| `--json`、`--out`、网页其他导出 | 完整数据或相关设计细节。`--brief --out` 也会在目录里写完整文件 | 按原始设计的保密要求保管 |

试用者可以先核对摘要，再自行决定是否向维护者反馈。工具不会发送报告或自动创建 Issue。

[自动化复核](../test/brief.test.mjs)实际执行技能里的四条命令，对照返回值、门槛判断、错网、共针和公差变化。另用[四层板](reference.md)的 514 个位置做本地对照。在翻面组的 `dual` 检查中，0.5.0 的完整结果按 UTF-8 紧凑序列化为 821,742 字节，汇总为 524 字节，均得到 512 个原位、2 个换面。以上记录来自本地命令，本次未比较不同大模型。