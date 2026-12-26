# 15 根全部能测，原任务却有 16 根

[打开回传核对](https://captain0099.github.io/probefit-eda/ProbeFit.html#delivery)　·　[计算代码](../../src/delivery.mjs)　·　[命令行](../../tools/check-delivery.mjs)　·　[自动化测试](../../test/delivery.test.mjs)

假设交出去的双版针表有 16 根，收到的文件少了 TP03。把收到的文件当作一项新任务导入，程序只会核对那 15 根。它们确实全都合格。可是原来要求测的 3V3 少了一个接触点。

因此回传核对需要保留**原任务**。先按两版 PCB、原始针位和相同设置重算完整的双版共针表，再按针号逐行比较回传文件。只有收到的针号、网络、探测面、半径、原焊盘和坐标全部相符，且两个指定焊盘的接触条件都满足，才报一致。

## 试这五张表

这些都是按 A_Base 和 E_Overlap 的共针表刻意修改的测试样本，没有使用客户文件或工厂实测数据。第 1 张和第 2 张都缺 TP03，只有第 1 张的总行数变少了。

| 选择 | 文件 | 预期 | 命令退出码 |
| --- | --- | --- | ---: |
| 漏一根 | [missing.csv](missing.csv) | 收到 15 根。缺 TP03，另 15 根一致 | 3 |
| 改针号 | [replaced.csv](replaced.csv) | 收到 16 根。缺 TP03，多 TP30 | 3 |
| 取两位 | [rounded.csv](rounded.csv) | TP01 的 X 从 8.0772 改到 8.08 mm。两版均接触，坐标须复核 | 3 |
| 移过头 | [offset.csv](offset.csv) | TP01 的 X 改为 8.14 mm。旧板余量 −0.0072 mm，新版 +0.1184 mm | 3 |
| 倒序 | [ordered-backwards.csv](ordered-backwards.csv) | 行顺序倒转，按针号匹配仍有 16 根一致 | 0 |

[<img alt="回传表核对实录，TP01 的 X 改为 8.14，旧板余量为负，新版仍满足条件" src="offset.png" width="425">](https://captain0099.github.io/probefit-eda/ProbeFit.html#delivery)

点针号可查看双版共针表和回传表的字段差异。打开「核对输入与判据」能查原表来源、板图、位置公差和文件校验值。点击「模拟表 CSV」可下载当前样本。「核对记录 JSON」包含工程信息，请按原工程的保密要求保存。

## 自己核对一张回传表

在工具中打开最初的两版 PCB 和配置。如原任务按旧版中心建表，就保留此选项。如使用了实测针表，请载入那份**最初的** CSV。确认完整共针表通过两版回读后，在「导出结果」中点「核对回传针表」再选回传 CSV。若刚点过「用这份针表重算」，请先恢复原针表。

回传件使用导出的七列格式 `id,net,x_mm,y_mm,side,radius_mm,pad`。每列都要填。坐标按旧治具坐标系，单位 mm，顶视图，Y 向上。底面也一样。X、Y 使用十进制，最多六位小数，可补尾零。可调整行序和列序，不接受重复针号。嘉立创原生测点表可用于原任务，不能直接当成双版针表回传。

### 在源码根目录复算

```sh
node cli.mjs check examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --csv examples/delivery/missing.csv --gate unchanged
node tools/check-delivery.mjs examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --received examples/delivery/missing.csv
node tools/check-delivery.mjs examples/PF-Link/pcb/A_Base.epcb2 examples/PF-Link/pcb/E_Overlap.epcb2 --plan examples/plan.json --csv examples/PF-Link/evidence/A_Base.csv --received examples/delivery/offset.csv --json
node tools/check-delivery.mjs examples/PF-Link --from A_Base --to E_Overlap --plan examples/plan.json --received examples/delivery/ordered-backwards.csv
```

1. 第一条演示最容易混淆的操作。传入的 15 根都不动，复用 15/15，退出 0。它回答的是“这 15 根能否原位使用”。
2. 第二条以 A 版 16 个 TEST 点为准，单独指定 `--received`，会报告缺 TP03 并退出 3。
3. 第三条显式指定 A 版原生测点表作为原针表，收到的偏移表只有 TP01 不符合，退出 3。改用 `--out delivery.json` 可写入新文件，已存在的文件不会覆盖。用工程目录选板时还会记录工程索引名，直接选 .epcb2 时该项为空。
4. 最后一条倒序仍匹配，退出 0。输入不规范、两次指定同一文件、原任务无法形成完整共针表或写文件失败，工具退出 2。内部异常退出 1。

### 手算偏移量的后果

TP01 的旧板和新版中心 X 分别为 7.62 和 8.5344 mm。Y 都是 29.972 mm。圆焊盘半径 0.8128 mm，扣去针尖半径 0.20 mm 和位置公差 0.10 mm，针心到指定中心最多偏 0.5128 mm。本例基准无残差。

- 建议位置 8.0772 mm 到两侧都是 0.4572 mm，两版余量均为 0.0556 mm。
- 8.08 mm 到两侧分别为 0.46 和 0.4544 mm，余量为 0.0528 和 0.0584 mm。虽都为正，坐标已经改动了 0.0028 mm，需要复核。
- 8.14 mm 到两侧分别为 0.52 和 0.3944 mm。旧板中心距离超出允许值 0.0072 mm，新版仍余 0.1184 mm。只查新版会漏掉这个问题。

## 如何读结果

- `MATCH` 是相符。`CHANGED` 表示只有坐标不同，仍满足两版接触、行程、步距和同面针距。两种结果的退出码不同。
- `MISSING` 和 `EXTRA` 分别表示缺针和多针。额外针也纳入同面针距检查。`BLOCKED` 表示身份字段不符，或至少一项几何条件不满足。核对时不移动针、不替换目标。身份字段不一致时暂停该针的接触判定。
- `rows[].delta` 相对发出的双版共针表。`rows[].travel` 相对最初的原针表。步距和最大行程按后者检查。新版落点用原任务的刚体变换换算，并把最大基准残差计入接触要求。
- 若原任务本身就漏了针，或误用回传文件的另一份副本当原任务，此检查无法知道真实订单有多少根针。请保留最初的板图、配置、针表、工具版本和签发的共针表。若输入或工具版本已变，请先核对重算基准。结果不证明文件由谁签发，也不能验证实际接线、针压、开窗或装配。
