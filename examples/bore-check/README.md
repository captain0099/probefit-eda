# 四个孔心都对上了，H2 的孔径却变小了

[直接看两版孔径](https://captain0099.github.io/probefit-eda/ProbeFit.html#bore)　·　[编辑器读回](readback.json)　·　[逐项断言](../../test/holes.test.mjs)

这是在 PF-Link 的 **B_Frame 副本**上做的单变量实验。新版仍然是整板转 90°，保留源 PCB 的 UUID 和标题。另存的文件名为 `B_H2_100.epcb2`。请分别读原版和副本，避免把同一 UUID 的两个版本装进同一项目。

| 项目 | [B_Frame 原版第 98 行](../PF-Link/pcb/B_Frame.epcb2#L98) | [另存的副本第 98 行](B_H2_100.epcb2#L98) |
| --- | --- | --- |
| H2 中心，mil | (2288, 888) | (2288, 888) |
| 焊盘外形 | 圆形，直径 110 mil | 圆形，直径 110 mil |
| 非金属化圆孔 | 110 mil，2.794 mm | 100 mil，2.54 mm |
| H2 到焊盘中心的偏移 | (0, 0) | (0, 0) |
| 编辑器 DRC | 0 | 0 |

用嘉立创 EDA 专业版 4.1.140 的 `pcb_PrimitivePad.modify` 在隔离副本把 H2 的 `hole` 改为 `["ROUND",100]`，保存后读回。导出时去除客户端标识和显示偏好。公开的两份 PCB 只在文件头与第 98 行有差异。另建一份工程，装入这份脱敏文件，用[读回脚本](../../tools/eda/read-bore.js)再次取得 H2 属性和 DRC 结果，与首次读回一致。

## 本地复核

进入仓库根目录，先跑正常的整板旋转，再换成这个副本。

```sh
node cli.mjs check examples/PF-Link --from A_Base --to B_Frame --plan examples/plan.json --gate unchanged
node cli.mjs check examples/PF-Link/pcb/A_Base.epcb2 examples/bore-check/B_H2_100.epcb2 --plan examples/plan.json --gate unchanged
node --test test/holes.test.mjs
```

第一条返回 0，16 根原位。第二条显示 `DATUM_HOLE`，返回 2。孔径减小 0.254 mm，程序停止复核。第三条对照真实读回值并检查孔壁、偏心孔、槽孔、特殊层和封装过孔的处理。两组四个基准的最大残差都小于 0.000001 mm。按原点坐标检查不会发现这次改动。

网页在「基准与选点」中勾选「逐对核对定位圆孔」，对应 `requireRoundHoles: true`。此时各对必须都是多层焊盘上的同心圆孔，标称孔径与孔壁金属化状态分别一致。若工程用光学标记或自选焊盘中心定位，可按照真实定位方法选择中心模式，仍会提示孔形差异。

孔径相同只说明设计标称值一致。定位销直径、成品孔公差、孔壁处理和装夹状况需由工程师核对。未加工或实测治具。