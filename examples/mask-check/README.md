# 针表没变，开窗变了

[看 62 秒普通话演示](https://captain0099.github.io/probefit-eda/#opening)　·　[在浏览器里重算](https://captain0099.github.io/probefit-eda/ProbeFit.html#mask)　·　[下载中文字幕](https://captain0099.github.io/probefit-eda/ProbeFit-mask.zh-CN.srt)

E 版的 TP01 从头到尾都在 (336, 1180) mil，网络始终是 UART_TX，直径 64 mil。取三份独立的工程副本，只改这颗焊盘的顶层阻焊扩展。嘉立创 EDA 专业版 4.1.140 的 DRC 都是零项，原生测试点 CSV 文本与[基准](../PF-Link/evidence/E_Overlap.csv)完全相同，三份 FlyingProbeTesting.json 也逐字节相同。把针落在旧方案的坐标时，结果却有差别。

| 新版输入 | TP01 每边扩展 | 导出开窗直径 | 共针 X 仍为 8.0772 mm 时，新版阻焊余量 |
| --- | ---: | ---: | ---: |
| [原 E 版](../PF-Link/pcb/E_Overlap.epcb2) · [开窗](E_Overlap/Gerber_TopSolderMaskLayer.GTS) | +2 mil | 1.7272 mm | +0.1064 mm |
| [只改这一处](E_Minus3.epcb2) · [开窗](E_Minus3/Gerber_TopSolderMaskLayer.GTS) | −3 mil | 1.4732 mm | −0.0206 mm |
| [再缩 2 mil](E_Minus5.epcb2) · [开窗](E_Minus5/Gerber_TopSolderMaskLayer.GTS) | −5 mil | 1.3716 mm | −0.0714 mm |

## 在命令行核对

在源码根目录运行，不需要编辑器或联网。第一条使用正确的 A、E 资料，输出 16/16，最小余量 0.0556 mm。第二条保留原设计和针表，把实际开窗换成每侧内缩 3 mil，退出 3，只报 TP01。第三条用改过的板图重新求解，16/16，最小余量 0.0175 mm。第四条读内缩 5 mil 的板图，只有 15/16 可以共用，退出 2，无法对整表做制板核对。

```sh
node tools/check-cam.mjs examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --cam-a examples/mask-check/A_Base --cam-b examples/mask-check/E_Overlap
node tools/check-cam.mjs examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --cam-a examples/mask-check/A_Base --cam-b examples/mask-check/E_Minus3
node tools/check-cam.mjs examples/PF-Link/pcb/A_Base.epcb2 examples/mask-check/E_Minus3.epcb2 --plan examples/plan.json --cam-a examples/mask-check/A_Base --cam-b examples/mask-check/E_Minus3
node tools/check-cam.mjs examples/PF-Link/pcb/A_Base.epcb2 examples/mask-check/E_Minus5.epcb2 --plan examples/plan.json --cam-a examples/mask-check/A_Base --cam-b examples/mask-check/E_Minus5
```

换成自己的文件时，`--csv` 指向原始针表。省略时从旧板选点建表。`--cam-a` 和 `--cam-b` 指向两份已解压的导出目录，各自应含同一批的四张图层和飞针表。使用 `--json` 看逐针数据，或 `--out 核对.json` 写入新文件。结果含板图、制板文件和原始针表的校验值，可能涉及设计细节，注意保密。

再试一个方向。把第一条命令中的两个 E_Overlap 均改为 B_Frame。B 版整体旋转 90° 并平移，TP01 的 Y 变成 −17.78 mm。在[顶铜](B_Frame/Gerber_TopLayer.GTL)中搜索 `X3098800Y-1778000`。16 根针都应匹配，最小余量 0.462 mm。

## 这项检查能说明什么

[复算器](../../src/artwork.mjs)先用两版设计和原任务重新生成完整针表，读取已序列化的坐标和半径。在旧板直接核对，在新版先做刚体变换，并在半径和位置公差之外加上最大配准残差。它不会根据图层重新找一个较近的点来代替原指定落点。

每处都要求飞针表在同面、同一中心有唯一对应项，核对编号、TP 类型、网络、孔、形状、尺寸和角度。铜层与阻焊层各需一处独立的焊盘闪绘。按实际孔径还原边界，分别算到边缘的有符号距离，再减去所需半径。正数表示仍有余量，负数表示越界。另检查所需圆盘是否碰到其他同面铜焊盘。即使余量为正，整圈轮廓与设计不符也会报差异。中心与轮廓比对允许 0.00001 mm 导出舍入误差，不把它加到接触余量上。

[图层读取器](../../src/gerber.mjs)只识别已验证的嘉立创专业版 4.1.140 一键导出子集。输入须为独立、单面、无孔、有编号和显式阻焊扩展的 TEST 焊盘。铜面采用圆、矩形、旋转矩形、胶囊或圆角矩形的正向闪绘。仅认样本中的三种准确宏定义，不运行宏表达式。直线走线不能扩大允许落针范围。铺铜、任意区域、负片切换、其他宏、额外变换、重复同心闪绘或不完整文件都会停止。每个文件最多 1 MiB、每层最多 8192 个焊盘、飞针表最多 16000 行。

这是对指定焊盘与开窗的局部交叉核对。它不检查钻带、阻焊桥、开短路、完整板框、拼板、周边器件高度和实际工差，也无法证明几份文件确实来自同一批导出。不能替代完整的 CAM 审核或治具实测。[测试](../../test/artwork.test.mjs)包含错网、错面、微小负余量、过时的宽开窗、未使用孔径和未知绘图命令。

## 手工复算

在上表的 GTS 中找 `G01X853440Y2997200D03*`，沿用上方选中的 D 码，再查相应的 `%ADD`。本组导出为绝对毫米坐标，整数部分四位、小数五位，省略前导零。按[嘉立创导出接口](https://prodocs.lceda.cn/cn/api/reference/pro-api.pcb_manufacturedata.getgerberfile.html)默认的一键制板格式读取。此处 GTS、GBS 图形表示开窗，参见 [Ucamco Gerber 规范 2024.05 `5.6.4](https://www.ucamco.com/files/downloads/file_en/456/gerber-layer-format-specification-revision-2024-05_en.pdf)。这里不按文件后缀推断其他厂商或任意极性的含义。

[旧板 A](../PF-Link/pcb/A_Base.epcb2) 针位中心为 7.6200 mm，新版焊盘中心为 8.5344 mm，两者的 Y 均为 29.972 mm。针尖半径 0.2 mm，公差 0.1 mm，本例配准残差为零。原共针点离两中心各 0.4572 mm。铜面和阻焊开窗分开算，余量取小的一项。铜面余量始终是 0.8128 − 0.4572 − 0.3 = 0.0556 mm。第一行开窗更大，也不能因此多算铜。

- 每侧内缩 3 mil 后，新版要求 X 至少为 8.0978 mm，旧版要求 X 至多为 8.1328 mm。取中点 8.1153 mm，向右挪 0.0381 mm 后，最小余量为 0.0175 mm。
- 每侧内缩 5 mil 后，新版下界变为 8.1486 mm，超过旧版上界 0.0158 mm。沿 Y 偏移只会进一步收窄区间。此处没有公共落点，不能生成完整双版针表。

## 圆角字段的两种说明

文件格式帮助 `TPadDef` 把 `RECT.radius` 标成 mil。专业版 4.1.140 [画布 API 的说明](https://prodocs.lceda.cn/cn/api/reference/pro-api.tpcb_primitivepadshape.html)却是按短边计算。用第四个 [E_Corners 副本](E_Corners.epcb2) 改七个焊盘，再导出[顶层铜](E_Corners/Gerber_TopLayer.GTL)。表内的孔径编号仅适用于仓库中这次导出。必须查实际调用的 D03，不能只找最接近的孔径定义。

| 焊盘 | 宽 × 高，mil | 文件与画布的圆角值 | 实际使用的孔径 | 读出的半径，mm |
| --- | ---: | ---: | --- | ---: |
| TP02 | 86 × 50 | 12 | D14 RoundRect | 0.0762 |
| TP03 | 86 × 62 | 12 | D15 RoundRect | 0.09449 |
| TP04 | 86 × 50 | 50 | D16 RoundRect | 0.3175 |
| TP05 | 84 × 60 | 100 | D17 Oval，旋转 30° | 0.762 |
| TP06 | 86 × 50 | 0 | D19 R | 0 |
| TP07 | 224 × 220 | 12 | D20 RoundRect | 0.33528 |
| TP08 | 64 × 64 | 100 | D12 C | 0.8128 |

七组都符合 `短边 × 圆角值 ÷ 200`。TP02 和 TP07 的圆角值都是 12，实际半径分别为 3 和 13.2 mil。把它们都当作 12 mil 会在一处低估可用区域，在另一处高估。0.10.0 修正了解析器、选中焊盘前的校验和两组独立核对脚本。圆角矩形孔另有字段含义，未套用本规则。用于回归的[代码](../../test/eda.test.mjs)包含短边换向、端点和非法输入。

## 复现实验

样本只保留两张铜层、两张阻焊层与飞针表，不具备加工所需的完整资料。每份 [readback.json](readback.json) 条目记下输入板图、测试点 CSV 文本、私有中间 ZIP 与五个公开成员的 SHA-256。`shapeRows` 按编号、形状、宽、高、圆角值、X、Y、角度排列，长度用 mil，角度用度。重新导出的时间戳和未用孔径可能变化，须对照实际闪绘的尺寸和位置。

按[自制板说明](../PF-Link/)准备四个互不关联的 PF-Link 工程副本。第一份保持原样。其余三份分别用这里的 E_Minus3、E_Minus5 和 E_Corners 文件替换各自副本的 `pcb/E_Overlap.epcb2`，保留该文件名。三者沿用 E 的文档标识，不能在同一个工程并排装入。不要覆盖正在使用的工程。

在源码根目录运行 PowerShell 7.4 或更新版本。先看 `doctor` 的客户端状态。把四个新副本路径填入下方变量。脚本只对这些测试项目调用编辑器，使用新目录保存输出。每次结束后只关闭刚创建的独立会话。

```powershell
$eda = "$env:LOCALAPPDATA\Programs\lceda-pro\lceda-pro.exe"
& $eda doctor | Out-String
$root = 'D:/EDA/independent-copies'
$logs = New-Item -ItemType Directory -Path 'out/cam-run'
foreach ($label in 'original','minus3','minus5','corners') {
  $dir = Join-Path $root $label
  $check = & $eda format validate --file "$dir/pcb/E_Overlap.epcb2" | Out-String | ConvertFrom-Json
  if (!$check.ok -or !$check.value.ok) { throw '板图校验失败' }
  $open = & $eda open --path "$dir/PF-Link.eprj3" --headless true | Out-String | ConvertFrom-Json
  if (!$open.ok -or !$open.value.sessionId) { throw '打开副本失败' }
  $sid = $open.value.sessionId
  try {
    $script = (Resolve-Path 'tools/eda/read-cam.js').Path
    $raw = & $eda invoke --session $sid --timeout 120000 --code-file $script | Out-String
    if (!($raw | ConvertFrom-Json -Depth 48).ok) { throw '导出失败' }
    [IO.File]::WriteAllText((Join-Path $logs.FullName "$label.json"), $raw)
  } finally {
    & $eda session close --session $sid --destroy | Out-String
  }
}
& ./tools/eda/package-cam.ps1 -Original out/cam-run/original.json -Minus3 out/cam-run/minus3.json -Minus5 out/cam-run/minus5.json -Corners out/cam-run/corners.json -Destination out/cam-review
```

[读取脚本](../../tools/eda/read-cam.js)核对工程、板名、文档标识、数量和 TP01 后再调用画布 API。[取样脚本](../../tools/eda/package-cam.ps1)仅处理上述自制样本，按本仓库的预期输入路径记录哈希。复现实验时仍须自行保证副本与原文件对应。原始输出含整包板图，留在本机，不随结果上传。
