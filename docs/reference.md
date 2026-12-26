# 四层板交叉核对

能读自制的测试板，能否读有封装、翻面、过孔和大量历史记录的工程？我们另选嘉立创公开的[四层工牌工程](https://github.com/easyeda/using-easyeda-cli-to-design-pcb-with-ai/tree/84560a02a06ae3804fc7fb548f816f890463e947/board/rev3-4layer)，在 2026-12-26 用嘉立创 EDA 专业版 4.1.140 对照。工程文件从上游获取，仓库不再分发。对照数据来自画布 API `pcb_PrimitivePad.getAll()`，被测数据来自独立解析磁盘上的 `pcb/PCB1.epcb2`。

| 输入 | 器件 | 焊盘 | 单面底层焊盘 | 最大中心差 mm | 缺失或多余 ID | 网络 / 层 / 编号 / 角度 / 外形类别 / 尺寸超差 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 上游原版 | 295 | 719 | 0 | 0.001308 | 0 | 各 0 |
| 另存的翻面实验副本 | 295 | 719 | 125 | 0.001573 | 0 | 各 0 |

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

## 这项核对能证明什么

这张板没有标为 TEST 的焊盘，无法用它宣称验证了 719 根可用探针。原版在本次客户端上，严格格式检查报 5 个错误和 14 个警告，包含 preferenceConfig 和 display 等字段，宽松检查通过。原理图同步后复查，仍遇到一项 Import Changes Netlist Error。本页只报告可对照的几何与属性。五张独立测试板的 DRC、原生 CSV 和双版复核另见 [PF-Link](../examples/PF-Link/)。
