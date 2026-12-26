# 从复核报告回到嘉立创 EDA

以下是嘉立创 EDA 专业版 4.1.140 的[原生画布读回值](selected.json)和 `getCurrentRenderedAreaImage` 原图。每张图都在独立副本里执行 `locate --mark` 后取得。上方标尺用 mil。内圆表示针尖外缘，外圆包含径向公差，新板外圆还计入基准最大残差。圆圈和中心点是临时指示标记。

**旧针不动会触到什么？** 选 [TP03](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)，打开「核对来源与计算依据」。新版原位仍叫 TP03，网络却换成了 GND。右图的 TP04 是仅供新版使用的 3V3 目标。

| A 原针 · `source` | C 原位 · `hit` | C 建议 · `target` |
| --- | --- | --- |
| ![A TP03 3V3](eco-source.png) | ![C TP03 GND](eco-hit.png) | ![C TP04 3V3](eco-target.png) |
| TP03 · 3V3 | TP03 · GND | TP04 · 3V3 |
| (700, 1180) mil | (900, 1050) mil | (1100, 1050) mil |

**移针后，两版都能落在铜面里吗？** 选 [TP01](https://captain0099.github.io/probefit-eda/ProbeFit.html#dual/TP01)。A、E 的原点和角度一致。两张图都标到了 (318, 1180) mil，即 (8.0772, 29.9720) mm。对照上方的标尺，针心在 A 版焊盘中心右侧 18 mil，在 E 版中心左侧 18 mil。两边都剩 0.0556 mm。

| A 回查建议点 · `shared` | E 建议点 · `target` |
| --- | --- |
| ![同一针心在 A 版中心右侧](overlap-a.png) | ![同一针心在 E 版中心左侧](overlap-e.png) |
| 焊盘中心 X 为 300 mil | 焊盘中心 X 为 336 mil |

## 在可见窗口中重做

在 Windows PowerShell 进入仓库根目录。需要 Node.js 20+、嘉立创 EDA 专业版（本次实测 4.1.140）和支持 `invoke --args` 的 CLI。先启动客户端，按实际位置修改第一行，核对 `doctor` 的连接及版本。另存一份测试工程以免打扰日常工作。

```powershell
$eda = "$env:LOCALAPPDATA\Programs\lceda-pro\lceda-pro.exe"
& $eda doctor | Out-String
& $eda mode query | Out-String
New-Item -ItemType Directory -Force -Path 'out' | Out-Null
$run = Join-Path $PWD ("out/locate-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $run | Out-Null
$dir = Join-Path $run 'PF-Link'
Copy-Item -LiteralPath 'examples/PF-Link' -Destination $dir -Recurse
node cli.mjs check $dir --from A_Base --to C_ECO --plan examples/plan.json --out "$run/eco"
if ($LASTEXITCODE) { throw "C 版报告生成失败" }
node cli.mjs check $dir --from A_Base --to E_Overlap --plan examples/plan.json --out "$run/dual"
if ($LASTEXITCODE) { throw "E 版报告生成失败" }
$open = & $eda open --path "$dir/PF-Link.eprj3" --no-headless | Out-String | ConvertFrom-Json
if (!$open.ok -or !$open.value.sessionId) { throw "打开副本失败" }
$sid = $open.value.sessionId
```

逐行运行，观察每次选中的 PCB 标签、焊盘和网络。等待上一步结束后再切换画布。

```powershell
node cli.mjs locate "$run/eco/report.json" --pin TP03 --which source --editor $eda --session $sid --mark
node cli.mjs locate "$run/eco/report.json" --pin TP03 --which hit    --editor $eda --session $sid --mark
node cli.mjs locate "$run/eco/report.json" --pin TP03 --which target --editor $eda --session $sid --mark
node cli.mjs locate "$run/dual/report.json" --pin TP01 --which shared --editor $eda --session $sid --mark
node cli.mjs locate "$run/dual/report.json" --pin TP01 --which target --editor $eda --session $sid --mark
```

检查完毕、确认这份临时副本没有需要保存的工作后，关闭刚才创建的副本会话。

```powershell
& $eda session close --session $sid --destroy | Out-String
```

## 操作边界

- `locate` 只在指定的副本会话中工作。会打开并激活相应板图，更新选中项和视口。加上 `--mark` 会先清除该标签页**所有临时指示标记**，再绘制本次圆圈。省略该参数只定位焊盘，不处理已有临时标记。在同一窗口混用时，注意旧标记可能仍在。不要在他人使用中的工程执行。
- 可使用离线工具导出的「完整结果」JSON。分属不同工程时，`source` 和 `shared` 用旧版会话，`hit` 和 `target` 用新版会话。`hit` 仅查已知轮廓下的针心。若针心覆盖多个焊盘，再加 `--pad 焊盘键`。只有原位可用或移后共用的针才接受 `shared`。
- CLI 验证 PCB UUID、原生图元 ID、焊盘编号、网络、探测面、类型、位置、角度和形状，核对唯一选择和视口。几何比对允许 0.002 mm 表示差，角度按中心对称轮廓处理。这里只针对指定焊盘，不能检测一切改版，例如邻近焊盘或阻焊规则单独改变。修改过工程时，请重新复核。仅凭一份报告也不能证明加工可行性。
- 使用本机可信的编辑器路径和自己创建的会话。程序固定调用 [focus-pad.js](../../tools/eda/focus-pad.js)，报告中的少量焊盘数据通过 `--args` 传入本机进程，可能出现在本机命令参数或客户端日志里。不要分享真实项目的报告、截图、命令记录或会话 ID。
- 在此次无界面回归中，五份 `.epcb2` 在打开副本前与关闭后 SHA-256 一致。客户端重新序列化了副本的 `.eprj3` 索引，解析后逐项深比较一致。程序未调用设计修改或保存接口。另将报告副本中的网络和中心坐标分别改错，得到 `PAD_IDENTITY_CHANGED` 和 `PAD_GEOMETRY_CHANGED`，两次都在清空选中项以前停止。也验证了 E 版底面 TP13。
