# PF-Link · 五版针床复核试板

只有 PCB。打开整个 `PF-Link` 目录里的 [PF-Link.eprj3](PF-Link.eprj3) 即可在嘉立创 EDA 专业版看到五份板图。每一版都有 50.8 × 36.068 mm 的矩形板框、4 个直径 110 mil 的定位孔 H1 至 H4、双排 2 × 8 接口的 16 个通孔焊盘和通往表面测试点的走线。示例网络名用于模拟治具连线。没有电源、固件或通电测试步骤。

## 先手算一个错网，再跑程序

A 版针床的 TP03 位于 (17.780, 29.972) mm，连到 3V3。C 版相对原点平移 (+5.080, −3.302) mm，所以同一根针在 C 版的坐标是 (22.860, 26.670) mm。检查 [C 版第 121 行](pcb/C_ECO.epcb2#L121)，那里仍写着 TP03，但网络已经是 GND。3V3 在[下一处 TP04](pcb/C_ECO.epcb2#L128)。如果把针移到 TP04 中心，换回 A 版又会碰到 GND，故这条建议只能用于新版。

在仓库根目录执行以下命令，用编辑器导出的 A 版针表作为输入。可对照[页面中的 TP03](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to C_ECO --csv examples/PF-Link/evidence/A_Base.csv --plan examples/plan.json --pin TP03
```

## 试验变量

下面均从 A 版出发，用[随附参数](../plan.json)。原生坐标按顶视图、Y 轴向上，1 mil = 0.0254 mm。针尖半径 0.20 mm，径向位置公差 0.10 mm，配准残差上限 0.05 mm，同面最小针距 1.27 mm，最大移针 6 mm。

| 板图 | TEST 数 | 已知改动 | 预期 |
| --- | ---: | --- | --- |
| [A_Base](pcb/A_Base.epcb2) | 16 | 初始针床，TP13 至 TP16 在底面 | 16 根针，原始坐标系 |
| [B_Frame](pcb/B_Frame.epcb2) | 16 | 整板逆时针 90°，再平移 (60.96, −25.40) mm | 16 根原位可用 |
| [C_ECO](pcb/C_ECO.epcb2) | 15 | 整板平移，TP03/04 交换网络，TP02 换面，TP07 直径缩至 18 mil，TP01/05/06/09 移动，末两根 GND_S 只剩一个目标 | 原位 7，移后共用 2，仅新版 4，无建议 3 |
| [D_Datum](pcb/D_Datum.epcb2) | 16 | 仅 H2 向右移动 18 mil | 最大残差约 0.311927 mm，停止复核 |
| [E_Overlap](pcb/E_Overlap.epcb2) | 16 | TP01 右移 36 mil。TP09 右移 38 mil 并转 15° | 原位 14，移后共用 2，可导出并回查全套共针表 |

E 版 TP01 是直径 64 mil 的圆，半径 0.8128 mm。两版中心相距 0.9144 mm。针移到中点时，每侧余量为 `0.8128 − 0.4572 − 0.20 − 0.10 = 0.0556 mm`。把公差增到 0.16 mm 后，中点余量变为 −0.0044 mm，已不存在共用位置。若公差保留 0.10 mm，允许移针最多 0.42 mm，虽然到不了中点，也能找到两版都可用的落点。

## 核对编辑器读回的数据

默认无需运行编辑器。以下命令将磁盘板图逐个对照[已保存的原生读回值](evidence/readback.json)，并比较编辑器两次导出的 CSV，忽略行顺序。读取的是设计数据，没有实物测量。

```sh
node tools/eda/compare.mjs
```

预期五行均为 `CSV=OK  DRC=0`，总计 179 个焊盘，含 79 个 TEST 点。这里的 DRC 是嘉立创 EDA 专业版 4.1.140 对这五份试板的规则检查。通过 DRC 仍可能换网或与旧治具不兼容。上表的 C、D 两版就是例子。

### 重新向本机编辑器取数

在 Windows 的 PowerShell 中进入仓库根目录。第一行按实际安装位置修改。启动专业版，确认 `doctor` 检查通过。下面先复制到新目录，后续只打开这份副本。若客户端限制项目路径，先把 `$dir` 改为允许范围内的全新目录。

```powershell
$eda = "$env:LOCALAPPDATA\Programs\lceda-pro\lceda-pro.exe"
& $eda doctor | Out-String
& $eda mode query | Out-String
New-Item -ItemType Directory -Force -Path 'out' | Out-Null
$dir = Join-Path $PWD ("out/PF-Link-" + [guid]::NewGuid().ToString("N"))
Copy-Item -LiteralPath 'examples/PF-Link' -Destination $dir -Recurse
$open = & $eda open --path "$dir/PF-Link.eprj3" --headless true | Out-String | ConvertFrom-Json
if (!$open.ok -or !$open.value.sessionId) { throw "打开副本失败" }
$sid = $open.value.sessionId
try {
  $file = (Resolve-Path 'tools/eda/read-link.js').Path
  $result = & $eda invoke --session $sid --code-file $file --timeout 180000 | Out-String
  if (!($result | ConvertFrom-Json).ok) { throw "读回失败" }
  $native = Join-Path $dir 'readback-new.json'
  [IO.File]::WriteAllText($native, $result, [Text.UTF8Encoding]::new($false))
  node tools/eda/compare.mjs $native $dir
  if ($LASTEXITCODE) { throw "核对失败" }
} finally {
  & $eda session close --session $sid --destroy | Out-String
}
```

[read-link.js](../../tools/eda/read-link.js) 逐版激活文档，读取焊盘，调用 `pcb_ManufactureData.getTestPointFile` 和 `pcb_Drc.checkDetailed`。[compare.mjs](../../tools/eda/compare.mjs) 检查板名、焊盘 ID、编号、网络、面、类型、中心、外形、角度、尺寸、钻孔及 DRC。中心误差阈值是 0.00254 mm，用于发现单位或解析错误。它与针床公差的意义不同。

## 来源与复用

- [create-link.js](../../tools/eda/create-link.js) 是生成用的官方 CLI 异步脚本体，尺寸以 mil 表示。它会写入并保存 PCB，只用于专门创建的半离线空工程 `PF-Link-Lab-…`。正常试用无需运行。
- [package-lab.mjs](../../tools/eda/package-lab.mjs) 为这组自制试板移除用户和编辑器偏好数据，核对发布前后的几何、网络、走线和板框。初次生成记录见 [native.json](evidence/native.json)。发布副本在另一会话中重开后，再次检查了 DRC 和测试点导出。
- 这里采用独立焊盘，适合把改动量与算法结果逐项对照。带器件、封装及底层翻面的额外核验另见[四层板交叉核对](../../docs/reference.md)。
