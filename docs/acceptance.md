# 立项目标与验收记录

[原始立项说明](proposal.md) · [演示视频和操作入口](https://captain0099.github.io/probefit-eda/) · [自制工程](../examples/PF-Link/) · [试用反馈](https://github.com/captain0099/probefit-eda/issues/new?template=trial.md)

以下记录的是 2026-12-26 的**原型自测**。赛事审核结果由主办方决定。这里的“通过”表示给定输入和判据能复现，范围限于设计数据。所有案例均未做治具加工或实物接触试验。

## 逐项目标

| 编号 | 立项目标和验收判据 | 实际观察 | 复核入口 | 结果 |
| --- | --- | --- | --- | --- |
| A1 | 读嘉立创 EDA 文件夹工程，核对单位、网络、方向和几何 | 5 份 PCB 共 179 个焊盘，与官方客户端 4.1.140 读回一致。另核对 295 个器件的四层工程及翻面副本 | [原生记录](../examples/PF-Link/evidence/readback.json) · [比对脚本](../tools/eda/compare.mjs) · [四层板和 514 个裸板位置](reference.md) · 视频 00:12 | 通过 |
| A2 | 旧版焊盘建表和导入针表都保留针号、网络与坐标 | 5 份原生测试点 CSV 共 79 点与源板相符。A 版两种建表方式得到相同逐针结果，另支持从板图限定候选 | [CSV 测试](../test/csv.test.mjs) · [针位测试](../test/audit.test.mjs) · 视频 00:23 | 通过 |
| A3 | 刚体变换不能被误认成改版 | A → B 转 90° 并平移 (60.96, −25.40) mm，4 个基准无可见残差，16 根原位保留 | [示例](https://captain0099.github.io/probefit-eda/ProbeFit.html#frame) · [配准](../test/registration.test.mjs) · 视频 00:42 | 通过 |
| A4 | 发现原位换网、偏位、换面和余量不足，提供依据 | A → C 的 TP03 预期 3V3，原位为 GND。TP01 偏位，TP02 换面，TP07 太小，TP09 余量不足 | [TP03](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03) · [逐针测试](../test/audit.test.mjs) · [回到编辑器](native/) · 视频 00:51 | 通过 |
| A5 | 锁定已保留焊盘，避免分配重复和针距不足 | TP15 与 TP16 仅剩一个 GND_S 候选。只分给一根。小规模竞争与穷举对照，搜索受限会标明 | [分配](../test/matching.test.mjs) · [候选缺口](contention.md) · [针距](../test/pitch.test.mjs) · 视频 01:09 | 通过 |
| A6 | 基准缺失、镜像或残差超限时停止，证据不足时人工复核 | A → D 最大残差约 0.311927 mm，超过 0.05 mm，不显示复用数。另测过缺点、重复、近共线、未知开窗、孔槽及邻网 | [异常示例](https://captain0099.github.io/probefit-eda/ProbeFit.html#datum) · [H2 孔径变化](../examples/bore-check/) · [格式测试](../test/eda.test.mjs) · 视频 02:00 | 通过 |
| A7 | 交互叠图、针表、源文件行号、CSV 和 JSON 能相互核对 | 清单和图形联动，导出的 HTML 可重开。相同输入的页面和命令行结果交叉核对，公差矩阵 13 × 16 行 | [页面实录](https://captain0099.github.io/probefit-eda/) · [打包测试](../test/render.test.mjs) · [导出测试](../test/exports.test.mjs) · 视频 01:01、01:32 | 通过 |
| A8 | 中文说明、至少 3 组案例、操作视频和连续开发记录 | 6 组 CLI 案例有明确退出码和断言。提供普通话视频、字幕、文字稿和 11 个自测任务 | [运行说明](../README.md) · [完整案例](../tools/demo.mjs) · [公开任务](https://captain0099.github.io/probefit-eda/#try) · [提交记录](https://github.com/captain0099/probefit-eda/commits/prototype/) | 通过 |
| A9 | 求两版共用点，扩大公差后撤回不可行建议，禁止输出不完整针表 | A → E 的 TP01 移 0.4572 mm 后余量各 0.0556 mm。0.16 mm 公差下变为仅新版。恢复后用导出的坐标回查两版各 16 根 | [TP01](https://captain0099.github.io/probefit-eda/ProbeFit.html#dual/TP01) · [几何](../test/geometry.test.mjs) · [试算](../test/study.test.mjs) · 视频 01:17、01:50 | 通过 |

## 从设计复核到交接

[62 秒开窗实验](https://captain0099.github.io/probefit-eda/#opening)从同一条 TP01 测试点记录开始。00:30 查看越界位置，00:35 按新版重算，00:46 再缩小开窗。两段演示均有普通话合成解说与中文字幕。在小屏上播放时，视频下方另有大字字幕。点文字稿左侧的时间可以重听该句。三维片段按图示意，数值以制板文件和工具实录为准。

[回传核对](../examples/delivery/)检查旧任务是否少针、换号或改过坐标。[制板核对](../examples/mask-check/)在同一根针上分别计算铜面和阻焊余量。二者是 A7、A9 的扩展检查，不能替代实物验证。[可选 MCP 接口](../integrations/mcp/)让助手在同一份快照上分别查询设计和附件。[实测记录](../integrations/mcp/verified.json)包括两版协议、每版六组会话，合计 38 个响应与 10 次预期拒绝。协议验证不计入模型厂商数。

## 怎样复核

在装有 Node.js 20 或更新版本的电脑上进入源码根目录。下列命令都不要求模型密钥，也不会连接硬件或下达加工指令。

```sh
node --test
node tools/eda/compare.mjs
node tools/demo.mjs
node tools/build.mjs
```

1. `compare.mjs` 读取随仓库保存的原生 API 结果和 PCB 源文件。希望重新向编辑器取数，可按[原生读回方法](../examples/PF-Link/README.md)操作。
2. `demo.mjs` 为每次运行新建 `out/demo-…`。查看 `runs.json` 的命令和退出码。第 2、5 组故意不满足指定条件，退出 3。第 6 组定位失配，退出 2。六组断言都满足时演示脚本自身退出 0。
3. 打开 `02-eco/report.html` 和 `03-dual/report.html`，对照同目录的 `moves.csv`、`report.json`。只有全套双版坐标通过回读，才应出现 `dual-fixture.csv`。
4. `independent.json` 来自[另一份校验程序](../tools/eda/witness.mjs)。它从编辑器读回值和已知的板图变换出发，针对 86 次接触检查各取 4096 个支撑方向，并扣除方向间隙可能带来的误差。该校验限定于 PF-Link，未调用主程序的接触、配准或分配函数。它只校验所给落点，不证明全局最优。
5. 可下载[离线试用包](https://captain0099.github.io/probefit-eda/ProbeFit-trial.zip)，对照 [SHA256SUMS.txt](https://captain0099.github.io/probefit-eda/SHA256SUMS.txt) 校验。解压后在 `ProbeFit/START.html` 做十一项任务。按页末步骤从文件复算，比较 `expected/E-dual.csv`、`expected/C-moves.csv`、`expected/Inward-dual.csv` 和 `expected/Minus3-dual.csv`，再导入自己导出的针表。要单独保存工具，在[演示页](https://captain0099.github.io/probefit-eda/#try)选择“保存离线工具”。

[回传针表核对](../examples/delivery/)以原任务的 16 根为准。删掉 TP03 后，其余 15 根虽然都能原位复用，回传件仍不完整。改成 TP30 总数不变，同时报缺针和多针。试用包包含 5 张刻意改动的模拟 CSV。对照独立载入的两版 PCB、原生 A 版 CSV 和模拟偏移表，网页导出的 JSON 与命令行的全部字段相同。

[两销装夹试算](../examples/seating/)固定同一张共针表，比较两版、六种孔位和 16 个指定接触面。独立程序从编辑器记录和原板图读数，另按半角坐标验证。192 次判定中，190 次可证明覆盖，另外两次都能在销未越出孔口的情况下让 TP01 超出焊盘。只针对给定假设，不能作实物放行依据。离线包附 `expected/Seat-compare.json`。

[同面固定针避让](spacing.md)延续双版共针试板，将最小针距改为 4.66 mm 时，TP01 应右移 0.42 mm。逐针对照两版原生数据和导出坐标。设为 4.69 mm 时，最远间距仍差 0.0116 mm，撤回 TP01 的建议。

在[双针联调](../examples/paired-grid/)中，TP01 和 TP02 分别选点时只隔 4.16 mm。要求 4.24 mm 时，85 × 85 种搭配有 169 种满足两针间距。重读选定的整套针表，16 根均原位可用。改为 4.245 mm 剩 6 种，4.247 mm 无解。用独立的整数计算复核这对焊盘，另对照了 400 组变换与针距设置。此项是 A9 的补充，视频录制后加入。

[定位孔换号](https://captain0099.github.io/probefit-eda/ProbeFit.html#mounts)中，先看两组孔距相符的结果。确认 H1 对应 MH4 后复核 16 根均原位可用。对角孔 MH1 也能对齐，但会得到 8 根错网和 8 根落空。参照孔不确定时不生成配对草稿。见[两次读回、试配命令和独立间距检查](../examples/mount-check/)。

[定位孔缩小](https://captain0099.github.io/probefit-eda/ProbeFit.html#bore)是演示录制后的补充实验。对同一份 B 版的副本，只改 H2 标称孔径。原生读回从 110 mil 变为 100 mil，DRC 仍为 0。开启圆孔核对时，即使配准残差显示 0，仍停止判定。

新增的 [移针步距示例](https://captain0099.github.io/probefit-eda/ProbeFit.html#steps/TP01)可在 0.20 mm 和 0.25 mm 间切换。对 [1,600 组确定性生成的短行程案例](../test/grid.test.mjs)逐格穷举，搜索返回的相对步数与穷举最优值一致。本次 619 组存在格点，另在不含障碍的可行组里找到 83 组，若直接对连续解取最近整数步，会违反行程或接触条件。

另用 `locate` 在嘉立创 EDA 专业版中选中并缩放到对应焊盘。在 [TP03 三个网络位置和 TP01 两个共用落点](native/)中，对照原生 ID、程序报告和画布临时标记。另将 [TP02 的旧板顶面和新版底面](native/tp02.json)只定位、不标针心，核对异面同网参考。该验证补充了演示录制后的原生定位功能。

[A4 复核单](print/)列出全部针位。把导出的 CSV 与两份正常复核样张逐行对照。另用浏览器打印定位孔缩小案例，应保留两份源文件的校验值和停止原因，不出现上次的针表。

[本机问答的模型验证](models/)单独计数。对每个版本记录七次分类和一次推理前异常拦截，误选条件即使碰巧得出相同数量也判为该题失败。几何工具、六组命令和离线页面可不装模型独立运行。

## 解释边界

- “原位可用”只描述旧针不动。“移后共用”需要移动指定针。仅适用新版的坐标不能混入双版针表。
- 位置公差为径向量，按输入值计算。程序为新版再预留最大基准残差。这不能代替实测的装夹误差预算。
- 选点需要确认可达性。规则焊盘以外的裸露铜、阻焊实物、已装器件、机械干涉、接触压力、板翘和测量电阻不在本次验证范围。

## 运行环境对照

2026-12-26 对 0.6.0 的 Windows x64 原型分别用 Node.js 20.20.2、22.24.0、24.24.0 和 26.13.1 执行 `node --test`、`node tools/demo.mjs`、`node tools/trial.mjs`。四组均通过 96 项自动化测试和六组演示，生成的 ZIP 逐字节一致。该次 ZIP 的 SHA-256 是 `fee033b1139930227fff6b09efad83a0825814d479f91a67bce467132b3e663a`。后续更新按相应版本的校验清单核对。旧版本仅用于兼容性测试，新装运行环境建议选[在维护期内的 LTS](https://nodejs.org/en/about/previous-releases)。

同日，0.7.0 增加本地问答、纸面复核和按题回看。上述四个 Node.js 版本再次完成 108 项测试和六组演示，四个试用包的 SHA-256 均为 `eb8c9efaa709fba15aa33617243a2bc349e4eba001877e5350c26c1f8cd22ead`。这些测试会核对保存的问答记录与工程数据是否一致。记录中的模型答错题目仍记作该题失败，重跑整套 Node.js 测试不会启动模型。

0.8.0 在 [446337b](https://github.com/captain0099/probefit-eda/tree/446337b) 换用按问题检索示范的方式。四个版本的 Node.js 均通过 113 项测试和六组演示。试用包 SHA-256 同为 `5da326c860ca03afd919339e8a545a323394f6ed932966405317ce8e4b9fee8c`。CLI 的 7 项分类和 1 项拦截详见[0.8.0 实测](models-080/)。控制用例之外的[24 句对照](phrasing/)也有错判，不能由模型替工程师选定放行条件。

同一问答程序的 [9ca7953](https://github.com/captain0099/probefit-eda/tree/9ca7953) 增加定位孔换号对照。用未登录的 Git 下载这个提交，按 README 跑 12 条命令，返回值与说明相符。Node.js 20.20.2、22.24.0、24.24.0、26.13.1 各通过 123 项测试和六组演示，生成的 ZIP 与浏览器下载的 [9ad6e72 发布文件](https://github.com/captain0099/probefit-eda/blob/9ad6e72/ProbeFit-trial.zip) 内容一致，SHA-256 为 `4081ea8e2a5a3cb68b73e9dd9af2e4dd7b890fa9e39657bd6f70c4ec0d32f545`。解压后，校验单中的 22 个文件逐项相符。

同日，0.9.0 增加双针联调和按问法逐项回看。用未登录的 Git 下载 [57db1ba](https://github.com/captain0099/probefit-eda/tree/57db1ba)，重跑 README 的 12 条检查命令和六组演示，核对 PC 端编辑器的 179 个焊盘。上述四个版本的 Node.js 各通过 135 项测试，生成的 ZIP 均与浏览器从 [6834f9f](https://github.com/captain0099/probefit-eda/blob/6834f9f/ProbeFit-trial.zip) 对应公开页下载的 ZIP 一致，SHA-256 为 `4ccd54be581d955a65fe6d43b653662761e1954cda9dfe9754e032754642311f`。解压后 26 个文件通过清单核对。在新下载的源码中实跑 [Qwen3 1.7B](models-090/qwen3-17.json)，八项检查的选项、输入和工程数据与首次记录一致。

在 375 像素宽的浏览器中打开这一版公开页面，逐个选择 8 道验收题，对照当时 8 个模型的原始记录。另逐一选择 32 个模拟提问，核对 7 款模型、2 版程序的 448 个答案。在双针详情中逐组查看 4.245 mm 下的 6 种搭配，换成 4.247 mm 后只显示最远组合。此处验证的是网页对存档和计算结果的显示，不计作新增推理或社区用户试用。

[4f5d53a](https://github.com/captain0099/probefit-eda/tree/4f5d53a) 新增回传核对。匿名下载后，上述四版 Node.js 各通过 144 项测试和六组演示，12 条 README 命令及四条回传示例退出码符合预期。浏览器使用本地两张 A、E 板、原生测试点 CSV 和刻意偏移的回传表，下载的差异报告与命令行逐项相符。[975fac8 离线包](https://github.com/captain0099/probefit-eda/blob/975fac8/ProbeFit-trial.zip) 的 SHA-256 为 `6f4e5c25f3d8e4ebd88693b1ded0c9b51847bb86d5b51db4a85696ceef8122dc`，解压后核对了 31 个文件。

以上均保留当时的验证范围。0.9.0 及更早版本把矩形焊盘圆角按 mil 换算，画布比对脚本也用了同一解释，未能查出这项错误。0.10.0 引入独立的[制板文件对照](../examples/mask-check/)，请勿继续使用早期版本核对圆角附近的针位。

在 [1d466df](https://github.com/captain0099/probefit-eda/tree/1d466df) 匿名下载的 0.10.0 中，上述四版 Node.js 各通过 163 项测试与六组 CLI 演示，另按 12 条 README 命令和六种制板输入复核。四版生成的文件和浏览器从 [db0afe3](https://github.com/captain0099/probefit-eda/blob/db0afe3/ProbeFit-trial.zip) 公开页下载的离线包均为 `6b1e2434fda310f19fc1cac7cbd485cca24c6f4f3eda494fa8b6c9a17bd8bfb4`，解压后 66 个文件符合校验单。重新运行 Qwen3 1.7B，八项判断与工程证据相同。

另在手机宽度的浏览器视口里完成三档开窗试验。用解压出的旧版 A、新版 E、旧板原生 CSV、原条件及内缩 3 mil 的制板文件重新导入，浏览器核对 15 根符合。用 E_Minus3 板图重算则是 16 根。两次下载的 JSON 与命令行结果逐项相同。旋转 90° 的 B 版也用原始数据导入核对了全部 32 处接触。测试使用模拟手机视口，未作为真实用户反馈。
