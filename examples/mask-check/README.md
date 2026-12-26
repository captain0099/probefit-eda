# 针表没变，开窗变了

E 版的 TP01 从头到尾都在 (336, 1180) mil，网络始终是 UART_TX，直径 64 mil。取三份独立的工程副本，只改这颗焊盘的顶层阻焊扩展。嘉立创 EDA 专业版 4.1.140 的 DRC 都是零项，原生测试点 CSV 文本与[基准](../PF-Link/evidence/E_Overlap.csv)完全相同，三份 FlyingProbeTesting.json 也逐字节相同。把针落在旧方案的坐标时，结果却有差别。

| 新版输入 | TP01 每边扩展 | 导出开窗直径 | 共针 X 仍为 8.0772 mm 时，新版阻焊余量 |
| --- | ---: | ---: | ---: |
| [原 E 版](../PF-Link/pcb/E_Overlap.epcb2) · [开窗](E_Overlap/Gerber_TopSolderMaskLayer.GTS) | +2 mil | 1.7272 mm | +0.1064 mm |
| [只改这一处](E_Minus3.epcb2) · [开窗](E_Minus3/Gerber_TopSolderMaskLayer.GTS) | −3 mil | 1.4732 mm | −0.0206 mm |
| [再缩 2 mil](E_Minus5.epcb2) · [开窗](E_Minus5/Gerber_TopSolderMaskLayer.GTS) | −5 mil | 1.3716 mm | −0.0714 mm |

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
