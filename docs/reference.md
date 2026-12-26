# 四层板交叉核对

能读自制的测试板，能否读有封装、翻面、过孔和大量历史记录的工程？我们另选嘉立创公开的[四层工牌工程](https://github.com/easyeda/using-easyeda-cli-to-design-pcb-with-ai/tree/84560a02a06ae3804fc7fb548f816f890463e947/board/rev3-4layer)，在 2026-12-26 用嘉立创 EDA 专业版 4.1.140 对照。工程文件从上游获取，仓库不再分发。对照数据来自画布 API `pcb_PrimitivePad.getAll()`，被测数据来自独立解析磁盘上的 `pcb/PCB1.epcb2`。

| 输入 | 器件 | 焊盘 | 单面底层焊盘 | 最大中心差 mm | 缺失或多余 ID | 网络 / 层 / 编号 / 角度 / 外形类别 / 尺寸超差 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 上游原版 | 295 | 719 | 0 | 0.001308 | 0 | 各 0 |
| 另存的翻面实验副本 | 295 | 719 | 125 | 0.001573 | 0 | 各 0 |

另核对两份输入的孔形与尺寸。每份有 4 个圆孔、4 个槽孔和 711 个无孔焊盘。槽孔按文件的 `height` 对照 API 孔径、`width` 对照槽长。两份输入中超出 0.002 mm 比对阈值的孔尺寸项均为 0。两处显式选作配准点的 J1 槽孔带有很小的非零局部偏移。本实验用的是焊盘中心，未启用同心圆孔条件，也未断言这些槽孔适合装夹。

两版均读取到 74 个非空焊盘网络、2475 条 LINE 和 380 个 VIA。这些统计按原语计数。对照脚本逐一核对焊盘，不对线和过孔做独立精度验收。角度按当前支持的中心对称外形取模 180°，位置欧氏差和宽高各允许 0.002 mm。该阈值用于两种数值表示的回归检查，不能用作治具公差。

原版的底层器件 U6 没有焊盘，单测原版会漏掉翻面问题。为此在另一份可丢弃的副本中，调用画布 `pcb_PrimitiveComponent.modify`，把 C2、U1、U2、U3、U4、U5 改为底层，旋转角分别设为 0°、37°、0°、90°、−90°、45°。保存后重新读取。第一次试算把局部 X 取反，个别焊盘差到 19 mm。改为先将局部 Y 取反再旋转，才得到表中结果。回归用例见 `test/eda.test.mjs`。翻面这里只为检查坐标，改完未重布线，不作电路样板。

## 复现原版对照

1. 克隆上面的仓库并切到 `84560a02a06ae3804fc7fb548f816f890463e947`，把 `board/rev3-4layer` 整个目录复制到本机 EDA 允许访问的位置。只在副本上操作。
2. 启动专业版客户端。PowerShell 在 ProbeFit 仓库根目录运行下列命令，按实际位置修改前两行。检查 `doctor` 连接和版本后再打开副本。输出写入本地忽略目录，含设计数据，不要公开。

```powershell
$eda = "$env:LOCALAPPDATA\Programs\lceda-pro\lceda-pro.exe"
$dir = "D:\EDA\reference-copy"
& $eda doctor | Out-String
$open = & $eda open --path "$dir\prompt-badge-4layer.eprj3" --headless true | Out-String | ConvertFrom-Json
if (!$open.ok -or !$open.value.sessionId) { throw "打开副本失败" }
$sid = $open.value.sessionId
try {
  $file = (Resolve-Path 'tools/eda/read-reference.js').Path
  $result = & $eda invoke --session $sid --code-file $file --timeout 180000 | Out-String
  if (!($result | ConvertFrom-Json).ok) { throw "读回失败" }
  New-Item -ItemType Directory -Force -Path 'out' | Out-Null
  $native = "out/reference-$sid.json"
  [IO.File]::WriteAllText((Join-Path $PWD $native), $result, [Text.UTF8Encoding]::new($false))
  node tools/eda/compare-reference.mjs "$dir/pcb/PCB1.epcb2" $native
} finally {
  & $eda session close --session $sid --destroy | Out-String
}
```

3. 如果复现翻面实验，先在另一份副本上按上表调整并保存，关闭副本再执行同样的读回。脚本只读焊盘，不会代替用户修改工程。

## 514 个位置的裸板试算

上游板没有 TEST 标记。为检验明确选点、跨版本对照和坐标精度，在**尚未贴装、允许接触指定铜面的假设下**，取 256 颗 LED 的 512 个焊盘及 C2 的两片焊盘，共 50 个网络。四个连接器焊盘中心仅作坐标参考。假设针尖半径 0.10 mm、同面针距下限 0.60 mm。这是几何试算，不代表这些位置是推荐测试点，不能用它给装好 LED 的工牌布针。

| 旧针中心来源 | 新版 | 径向公差 mm | 最小旧板余量 mm | 514 个位置的结果 |
| --- | --- | ---: | ---: | --- |
| 文件几何中心 | 同一原版 | 0.050 | 0.025006 | 514 原位。导出后再读也是 514 |
| 画布 API 读回中心 | 同一原版 | 0.050 | 0.023990 | 514 原位 |
| 画布 API 读回中心 | 翻面实验副本 | 0.050 | 0.023990 | 512 原位，C2.1 和 C2.2 均提示换面 |
| 文件几何中心 | 同一原版 | 0.075 | 0.000006 | 514 原位，已非常接近边界 |
| 画布 API 读回中心 | 同一原版 | 0.075 | −0.001010 | 2 原位，512 人工复核 |
| 文件几何中心 | 同一原版 | 0.076 | −0.000994 | 2 原位，512 人工复核 |

**为何 0.075 mm 那两行不同？** LED 焊盘短边在文件中是 0.350012 mm。按几何中心下针，单侧只余 `0.350012 / 2 − 0.10 − 0.075 = 0.000006 mm`。编辑器读回的中心与文件计算值本来就有微小差异，这个量级足以改变临界判定。第二种坐标来自画布 API，不是实物量具。不能把 0.000006 mm 当成制造余量，也不能把这次的最大解析差当成通用工艺公差。

[七组断言及读回摘要](reference-trial.json) · [本地脚本](../tools/eda/reference-trial.mjs)。先用上面指定版本的未修改原工程，替换第一行路径后，执行以下命令。文件都在本机生成，选择尚未使用的输出目录。

```powershell
$pcb = "D:\EDA\reference-copy\pcb\PCB1.epcb2"
node tools/eda/reference-trial.mjs $pcb out/reference-514
```

上面的命令不依赖客户端，运行表内的文件中心、导出回读、临界和超限四组。若已按上文生成 `$native` 并备好翻面副本，再执行完整对照。

```powershell
$flip = "D:\EDA\flipped-copy\pcb\PCB1.epcb2"
node tools/eda/reference-trial.mjs $pcb out/reference-514-full --native $native --flip $flip
```

打开 `07-flip/report.html` 选「仅异常」，本次只剩 C2.2、C2.1。两处均可在「核对来源与计算依据」对照旧板顶面与新版底面的同网参考，参考位置不作为建议落点。本次也在浏览器中分别选入同名的两张 `PCB1.epcb2`、参数和画布中心 CSV。导出的 514 行、参数、输入校验值和配准结果与命令行逐项相符。把公差设为 0.075 mm 后，页面标出 512 根临界针，原本换面的 2 根仍不满足双版条件。每组都使用 `--gate dual`，未通过时不会写共针表。`06-native-thin` 记录本机实际结果，不要求跨客户端版本复现同一纳米级误差。若只准备了原版 API 数据，省略 `--flip` 即可。请勿上传生成的工程衍生报告。

## 这项核对能证明什么

这张板没有标为 TEST 的焊盘，无法用它宣称验证了 719 根可用探针。原版在本次客户端上，严格格式检查报 5 个错误和 14 个警告，包含 preferenceConfig 和 display 等字段，宽松检查通过。原理图同步后复查，仍遇到一项 Import Changes Netlist Error。本页只报告可对照的几何与属性。五张独立测试板的 DRC、原生 CSV 和双版复核另见 [PF-Link](../examples/PF-Link/)。
