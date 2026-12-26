# ProbeFit · 针位复核

**板子改版后，旧针床还能用吗？如果两版要混测，针该往哪儿移？**

[看 2 分 28 秒普通话演示](https://captain0099.github.io/probefit-eda/)　·　[看 62 秒开窗实验](https://captain0099.github.io/probefit-eda/#opening)　·　[打开工具](https://captain0099.github.io/probefit-eda/ProbeFit.html)　·　[离线试用包](https://captain0099.github.io/probefit-eda/ProbeFit-trial.zip)　·　[做十一项试用任务](https://captain0099.github.io/probefit-eda/#try)　·　[目标验收表](docs/acceptance.md)　·　[计算原理](docs/engineering.md)　·　[原生板图核对](docs/native/)　·　[Agent 用法](docs/agent.md)　·　[本地模型实测](docs/models/)

同一根旧针，过去接 3V3，现在可能碰到 GND。ProbeFit 读入嘉立创 EDA 专业版的两份 PCB，按定位孔对齐，逐针核对网络、探测面和接触余量。旧针落空时，优先寻找两版都能接触的坐标。只能给新版用的建议单独列出。

[![旧版 TP03 预期 3V3，新版原位为 GND，右侧显示移至 TP04 的建议](docs/TP03.png)](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)

#嘉立创EDA AI生态热身赛

> 工具生态赛道 · [立项目标和需求依据](docs/proposal.md)。立项申请已提交。审核期间的工程样板、验证实验和可运行原型保留在 `prototype` 分支。这里列出的结果来自设计文件和编辑器，尚未做治具加工和实物测量。

**0.10.0 圆角修正**　早期版本把 RECT 焊盘的圆角值当成 mil。实测它表示短边的比例。请用新版重算涉及圆角的针位。[查看七组制板文件对照和三种阻焊开窗](examples/mask-check/)

## 用十一个问题试一遍

1. **[TP03 原位换网](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)**　点「核对来源与计算依据」。旧板来源是 TP03 / 3V3，新版原位是 TP03 / GND，新版建议是 TP04 / 3V3。不能把这个建议拿去混测。
2. **[TP01 双版共针](https://captain0099.github.io/probefit-eda/ProbeFit.html#dual/TP01)**　新板焊盘右移 0.9144 mm。只把针右移 0.4572 mm，两版还能各剩 0.0556 mm。把位置公差从 0.10 调到 0.16 mm，整套共针表停止导出。恢复后再导出，用针表重算。
3. **[整板旋转](https://captain0099.github.io/probefit-eda/ProbeFit.html#frame) 与 [定位孔失配](https://captain0099.github.io/probefit-eda/ProbeFit.html#datum)**　整板旋转仍保留 16 根。若单独移动 H2，残差超限，页面停止判定并列出各孔偏差。
4. **[按步距移针](https://captain0099.github.io/probefit-eda/ProbeFit.html#steps/TP01)**　在 TP01 上方点 0.20，再点 0.25。步距换大后，整套共针从 15 根恢复到 16 根。
5. **[H2 孔径变化](https://captain0099.github.io/probefit-eda/ProbeFit.html#bore)**　四个基准的残差都显示 0，为什么还要停下来？对照 H2 新旧两版的圆孔直径。
6. **[TP16 争用](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP16)**　点「查看候选争用」与「对照最短行程」。到 2.0272 mm 时，TP15 和 TP16 同时有了候选，为何只能安排一根？可[手算行程并验证争用缺口](docs/contention.md)。
7. **[定位孔换号](https://captain0099.github.io/probefit-eda/ProbeFit.html#mounts)**　旧板选 H1，新版选离亮点最近的 MH4，再试对角孔 MH1。定位残差都显示 0，为什么后一组会有 8 根错网、8 根落空？[核对试板和配对命令](examples/mount-check/)。
8. **[两根针一起调](https://captain0099.github.io/probefit-eda/ProbeFit.html#paired/TP01)**　在 TP01 详情点「双针联调 · 查看组合」。针距设为 4.245 mm，用「下一组」找出 6 种搭配。改为 4.247 mm，为什么连最远的一组也放不下？[用两版原生坐标复算 7,225 种搭配](examples/paired-grid/)。
9. **[回传针表少一根](https://captain0099.github.io/probefit-eda/ProbeFit.html#delivery)**　退回来的 15 根都能测，原任务却有 16 根。点「改针号」「取两位」「移过头」和「倒序」，对照[五张模拟回传表](examples/delivery/)。核对自己的表，在原任务的「导出结果」中选「核对回传针表」。
10. **[铜面没变，开窗缩了](https://captain0099.github.io/probefit-eda/ProbeFit.html#mask)**　看红色月牙。每边内缩 3 mil，原探测范围有 20.6 μm 越界。按新版板图重算，右移 38.1 μm 后两版都能测。改成 −5 mil，整套共针表会被拦下。可在「导出结果」中选「核对制板开窗」，或用[四条命令](examples/mask-check/)对照本机制板资料。

11. **[定位销有间隙](https://captain0099.github.io/probefit-eda/ProbeFit.html#seating)**　两根假设的 2.70 mm 圆销都能装进 2.794 mm 的孔，针就对得准吗？拖动滑块，再点 ×12 看 TP01 边缘。把 H1 换成 H3，16 个针位不动，两版覆盖从 15 根变为 16 根。[六种孔位和独立验算](examples/seating/)列出另计的误差和适用条件。

手机上点板图里的原针，图下会显示针号、判定与建议，点「详情」可跳转到局部对照。「板图」和「清单」可以来回切换。默认视野下可直接上下滑动页面。点加号放大后，在图内拖动查看局部。若建议点恰好覆盖另一根原针，点中心会选择该处的原针。顶面和底面重叠时，请先切换探测面。

**想用原始文件复算**，请解压[离线试用包](https://captain0099.github.io/probefit-eda/ProbeFit-trial.zip)，打开 `ProbeFit/START.html`。内含工具、五版自制工程、孔径、换号和双针对照板、原生 CSV、参数、制板文件、四份验算表、六组装夹记录和五张模拟回传表。无需 Git、Node.js 或联网。下载后可对照[发布校验值](https://captain0099.github.io/probefit-eda/SHA256SUMS.txt)。

想用自己的设计，请在[演示页](https://captain0099.github.io/probefit-eda/)点击「保存离线工具」。用桌面浏览器打开下载的 `ProbeFit.html`，可以断网使用。没有后端或模型密钥。工程、针表和计算都留在本机。导出的 HTML、CSV、JSON 包含设计信息，请按原工程的保密要求保管。

## 安装与运行

命令行和打包工具需要 **Node.js 20 或更新版本**，新装建议使用[在维护期内的 LTS 版本](https://nodejs.org/en/about/previous-releases)。从 GitHub 拉取源码需 Git。无第三方运行依赖，无需 `npm install`。在终端依次执行。

```sh
git clone --branch prototype --single-branch https://github.com/captain0099/probefit-eda.git
cd probefit-eda
node tools/build.mjs
node tools/demo.mjs
node --test
```

- 双击 `out/ProbeFit.html` 体验内置案例。单文件与 CLI 共用同一套计算代码。
- `node tools/trial.mjs` 可从源码另建离线包，固定 ZIP 元数据以便对照，文件日期不表示制作时间。
- `demo.mjs` 每次新建 `out/demo-…`，执行下表六组命令并断言结果。`runs.json` 记录实际参数和退出码，`independent.json` 记录独立的接触检查。示例内含预期失败，全部符合预期时演示程序自身退出 0。
- `node --test` 跑全部自动化测试。单独用 `node tools/eda/compare.mjs` 比对试板和随附的编辑器读回值。复现这些步骤无需安装 EDA。只有重新向编辑器取数、定位图元时才需要[带 CLI 的专业版](https://prodocs.lceda.cn/cn/api/guide/cli.html)。

## 六组可运行案例

输入是一份[自制的五版 PF-Link 工程](examples/PF-Link/)和[针具参数](examples/plan.json)。下列命令均从仓库根目录执行。`--out` 会创建新目录，不会覆盖既有报告。重复执行可改目录名或使用上方的一键演示。

| 案例 | 预期结果 | 退出码 |
| --- | --- | ---: |
| 01 整板变换 | 逆时针 90°，16 根原位保留 | 0 |
| 02 综合改版 | 原位 7，移后共用 2，仅新版 4，无建议 3。新版仅覆盖 13/16 | 3 |
| 03 求双版落点 | 原位 14，移后共用 2。导出后回查两版各 16/16 | 0 |
| 04 回读针表 | 导入 03 的共针坐标，16 根原位保留 | 0 |
| 05 改变公差 | 0.10 和 0.1556 mm 可共用 16 根，0.16 mm 只剩 15 根 | 试算 0，单点 `dual` 条件不满足时 3 |
| 06 基准异常 | `DATUM_RESIDUAL`，H2 残差约 0.311927 mm，大于 0.05 mm，无复用结论 | 2 |

**01 / 原生 CSV + 整板旋转**

```sh
node cli.mjs check examples/PF-Link --from A_Base --to B_Frame --plan examples/plan.json --csv examples/PF-Link/evidence/A_Base.csv --gate unchanged
```

**02 / 原位换网和候选争用**　用 `--pin` 查看单根针的依据。依然会计算全部针位，避免忽略其他针已占用的目标。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to C_ECO --plan examples/plan.json --pin TP03 --out out/eco --gate coverage
```

**03、04 / 先求共针，再用导出的坐标重算**

```sh
node cli.mjs check examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --pin TP01 --out out/dual --gate dual
node cli.mjs check examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --csv out/dual/dual-fixture.csv --gate unchanged
```

**05 / 公差临界点**　下列试算会逐次重新分配并回查。也可以试 `maxMoveMm`、`minPitchMm` 和 `radiusMm`。一次给 2 至 32 个不重复的值。针表中已填半径的行不随默认针尖半径变化。

```sh
node cli.mjs study examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --parameter toleranceMm --values 0.10,0.1556,0.16 --out out/study
```

**06 / 只移动一个定位孔**

```sh
node cli.mjs check examples/PF-Link --from A_Base --to D_Datum --plan examples/plan.json --gate unchanged
```

## 治具只能整步移动时

`moveStepMm` 缺省为 0，允许连续移动。[步距示例](examples/plan-grid.json)设为 0.05 mm。给出非零步距后，以**每根原针为起点**，沿旧治具的 X、Y 轴分别移动整数步。步距按毫米填写，最多六位小数。它描述相对调整，不要求原针本身在某个统一网格上。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan-grid.json --pin TP01 --gate dual
node cli.mjs study examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --parameter moveStepMm --values 0,0.05,0.1,0.2,0.25
```

- 第一个命令按 0.05 mm 步距求得 TP01 水平向右 9 步。旧板余量 0.0628 mm，新版余量 0.0484 mm。两版都能回读。
- 第二个命令依次得到 16、16、16、15、16 根共用针。TP01 要兼顾两版，X 至少移 0.4016 mm，最多 0.5128 mm。0.20 mm 步距跨过这一区间，0.25 mm 却能走两步到达 0.50 mm。
- 搜索会重新检查离散位置的余量、行程与邻点，再分配目标，详见[步距搜索](src/grid.mjs)和[穷举对照](test/grid.test.mjs)。每对焊盘先提交一个优选落点。若两个可移动的共针点仅互相冲突，且各有唯一、无人争用的目标，程序还可按步距[联合调整两根针](examples/paired-grid/)。单次复核超过 240,000 个搜索节点时停止并报告 `GRID_LIMIT`。CSV 六位小数回读还会检查实际移动量能否按步数复现。

## 焊盘中点离旁边的针太近

[避让固定针](https://captain0099.github.io/probefit-eda/ProbeFit.html#pitch/TP01)用同样的 A 和 E 两版。最小针距设为 4.66 mm，TP01 若按原方案右移 0.4572 mm，距 TP02 只剩 4.6228 mm。程序改为右移 0.42 mm，仍可导出 16 根共针。设为 4.69 mm 时，TP01 能达到的最远间距只有 4.6784 mm，整套导出停止。可[手算这个上限并用原生数据独立验证](docs/spacing.md)。

## 孔心一致，孔径变了

[H2 单变量实验](examples/bore-check/)单独使用一个 B 版副本。编辑器 DRC 仍为 0，H2 的孔径从 110 mil 变到 100 mil。下列命令报告 `DATUM_HOLE`，退出 2。检查会保留四对基准，指出 H2 孔径缩小了 0.254 mm。

```sh
node cli.mjs check examples/PF-Link/pcb/A_Base.epcb2 examples/bore-check/B_H2_100.epcb2 --plan examples/plan.json --gate unchanged
```

示例配置勾选「逐对核对定位圆孔」，即 `requireRoundHoles: true`。各对基准都须为同心圆孔，两版标称孔径和孔壁金属化状态须一致。省略时默认按焊盘中心配准，适用于光学标记和其他自选基准。槽孔、偏心孔不会自动推荐为圆孔基准。请根据实际定位方式设置，成品孔和定位销配合仍需实测。

## 回到工程核对落点

下图来自嘉立创 EDA 专业版原生画布。图中内圆是针尖，外圆包含公差。两版的焊盘中心不同，程序在两张图中把针心标在了同一个 X 坐标 318 mil。

| 旧板 A · 同一针心在焊盘右侧 | 新板 E · 同一针心在焊盘左侧 |
| --- | --- |
| ![A 上共用点](docs/native/overlap-a.png) | ![E 上共用点](docs/native/overlap-e.png) |

另看 [TP02 顶面与底面](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP02)。两版都叫 UART_RX，原方向却探不到新版焊盘。「核对来源与计算依据」会列出异面同网参考，可用 `--which reference` 回看。越界邻网、阻挡针尖的过孔也会留下相应的参考图元。一处参考只说明判定的部分依据，不代表建议目标。

可选的 [`locate` 命令](docs/native/)会打开报告指定的 PCB，校对焊盘 ID、位置、网络和几何，选中后再读回选中项及视口。`--mark` 会替换当前标签页上的临时指示标记。请在专用副本的会话里运行。它不会下达布线或保存设计的指令。

## 换入自己的工程

**1. 选两张板。** 在嘉立创 EDA 专业版保存完整工程。界面可以选择两个 `.epcb2` 文件，也可选择含 `.eprj3` 与 `pcb/` 的整个目录。命令行传入目录、工程索引或 PCB 路径。使用两个工程时，将旧、新路径依次写在 `check` 后。可先导出焊盘清单，确认板名和焊盘键。

```sh
node cli.mjs inspect examples/PF-Link --out out/inventory
node cli.mjs inspect examples/PF-Link/PF-Link.eprj3 --board A_Base
node cli.mjs --help
```

**2. 确认基准和选点。** 至少用 3 对分散、不共线的可靠基准。`datums` 可写同名键或 `["旧键","新键"]`。`sources`、`targets` 用 `"TEST"` 表示该版已标记的测试点，也可填焊盘键数组。网页上可逐行输入，也可填 JSON 数组。`["TEST"]` 只选字面键名为 TEST 的一个焊盘。`[]` 表示不选任何点。未导入针表且旧版选点为空时停止，新版选点为空时不会给出任何落点。普通器件焊盘需先确认可达。遇到继承的阻焊规则，先核对实际开窗。`inheritedMaskInsetMm` 留空或为 `null` 时转人工复核，填写 0 表示已确认开窗覆盖整个铜面。

**3. 核对单位和方向。** 默认按旧版所选焊盘中心建表。可传入专业版英文测试点 CSV，或按下列格式导入实测坐标。后两列可省略。`pad` 是旧板焊盘键，缺省时必须能唯一匹配。坐标基于旧板 PCB 数据原点，顶视图，Y 向上，底面也按该坐标系提供。不会自动翻面、换轴或改名。

```csv
id,net,x_mm,y_mm,side,radius_mm,pad
P01,UART_TX,7.62,29.972,top,0.2,TP01
P13,VREF,27.94,6.096,bottom,0.2,TP13
```

**4. 分清复核结果与共针表。** `moves.csv` 是逐针复核清单，含原位判定、目标、移动量、两版余量和源记录。`report.html` 可重开交互，`report.json` 保留参数、残差和图元依据。`dual-fixture.csv` 只有在每根针都能兼顾两版，并按导出精度回查两版均通过后才生成。`study` 另出 `study.csv` 和 `study.json`。

要带到现场逐根核对，在「导出结果」中选择「打印或另存为 PDF」。[四份 A4 样张](docs/print/)分别展示错网、整套共针回读、孔径变化和基准偏移。复核单同时列出预期网络与新版原位网络、逐针半径、建议坐标、相对位移和两版余量。

**5. 识别临界值。** 当原针或建议点有一项余量的绝对值 ≤ 0.002 mm，页面可点「查看临界针」，CSV 的 `within_2um_of_limit` 列出相关项。2 µm 是本项目提醒核对输入精度的范围，沿用四层板的数值比对阈值。它不改变任何通过条件，也不代表治具的实际精度。校验值按 PCB 文件原始字节计算，可在「配准明细」中核对同名版本。

**6. 接入脚本。** 加 `--json` 获取结构化结果。`--gate unchanged` 要求旧针全数不动，`dual` 要求共针表通过回读，`coverage` 只要求新版全覆盖。未指定条件时，正常算完退出 0，即使报告中仍有错网。指定条件未满足退出 3，输入、定位或输出错误退出 2，内部错误退出 1。

## 让本地 Agent 核算

给能运行本地命令的助手指定 [中文 Skill](skills/probefit-eda/SKILL.md) 和本仓库根目录。也可直接照着[命令与预期结果](docs/agent.md)运行。使用 `--brief` 先读统计摘要。混测要看 `verification.ok`，仅有新版落点不能代替双版回读。加 `--pin` 会带出指定针的相关设计信息。网页「导出结果」中也可单独保存试用统计摘要。程序不会代发反馈。

也可以把两张板交给[只读 MCP 服务](integrations/mcp/)。助手只能查询启动时选定的任务，自选文件默认只返回汇总。[实测记录](integrations/mcp/verified.json)里有一次设计满足 16 根共用，制板核对却只有 15 根符合。对照 `gate.passed` 和 `allSuppliedChecksPass` 看哪一项有问题。网页和普通命令行不需要安装 MCP 依赖。

## 用中文提问（可选）

“能用旧针床吗”可能指一根针都不动，也可能允许调一次后混测。可在命令行用 [`ask` 和本机模型](docs/questions.md)选择要核对的条件。程序会分别列出原位、混测、新版覆盖的结果，再说明哪些原位问题导致了当前缺口。模型不接触板图和计算结果，不改参数。使用问答需要另备 llama.cpp 和本地 GGUF 文件。模型即使通过固定用例，也可能把“能不能继续用？”误认为明确要求。可核对[32 条模拟提问中的误判](docs/phrasing/)。对固定要求，直接用 `check --gate` 即可。

[逐题实测](https://captain0099.github.io/probefit-eda/#models)只统计当前程序的记录。以 0.10.0 的 OpenBMB MiniCPM4 0.5B 为例，7 次分类和 1 次拦截都符合预期，换用[另外 32 个口语情境](https://captain0099.github.io/probefit-eda/#phrasing)却有 8 次误判。IBM Granite 4.0 1B 在 0.8.0 全部通过，到 0.9.0 答错了 Q04。[使用说明](docs/questions.md)保留了两次“允许挪针”的实际对照和工程复核命令。

## 验证与限制

- [五份原生试板](examples/PF-Link/)有 179 个焊盘、79 个 TEST 点。随附编辑器原生 CSV、DRC、逐点读回和[独立检查程序](tools/eda/witness.mjs)。另在[四层板及翻面副本](docs/reference.md)上核对了 295 个器件、719 个焊盘的解析。还用 514 个裸板位置对照了两种坐标来源，记录了极小余量下的判定差别。
- 对圆、矩形、圆角矩形和胶囊形单面平面焊盘，按针尖半径、径向公差和阻焊内缩计算。新版另扣最大配准残差。孔、槽、未知外形和开窗等情况需人工确认。作为邻近障碍的孔槽会计入偏移与尺寸，分层特殊焊盘取各层外接范围，遇到无法可靠限定范围的异形焊盘时，该面的针位会转入复核。网络按名称匹配。整板允许旋转和平移。禁止镜像、缩放和静默丢弃失配基准。
- 原位可用针先占位。其余针在候选落点中分配，避免重复占用和同面针距冲突。搜索受限时报告 `allocation.truncated`。无建议未必意味着现实中无解。每次最多 5,000 根针。分组检查时需另查组间冲突。
- 这是设计预检。裸露走线、铺铜、板边、元件高度、机械可达性、板翘、压力、磨损和电气接触仍需另行核验。**不要直接将结果发给加工设备。**

欢迎用[脱敏反馈模板](https://github.com/captain0099/probefit-eda/issues/new?template=trial.md)说明遇到的问题、预期与实际结果。请勿附上客户工程或真实针表。源码与自制试板按 [MIT](LICENSE) 开放。
