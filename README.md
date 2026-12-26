# ProbeFit · 针位复核

**改版后，旧针床的每一根针会碰到什么？**

[▶ 看 2 分 28 秒演示](https://captain0099.github.io/probefit-eda/)　·　[打开离线工具](https://captain0099.github.io/probefit-eda/ProbeFit.html)　·　[按任务试用](https://captain0099.github.io/probefit-eda/#try)　·　[查看原型源码](https://github.com/captain0099/probefit-eda/tree/prototype)

同一个位置，旧板接 3V3，新板接 GND。先打开 [TP03 的错网示例](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)，再去看 [TP01 的共用落点](https://captain0099.github.io/probefit-eda/ProbeFit.html#dual/TP01)。浏览器在本机完成计算，不用上传设计。

[![旧板 TP03 在新版的原位置接到了 GND，右侧显示移到 TP04 的依据](https://raw.githubusercontent.com/captain0099/probefit-eda/prototype/docs/TP03.png)](https://captain0099.github.io/probefit-eda/ProbeFit.html#eco/TP03)

#嘉立创EDA AI生态热身赛

> 立项申请已提交。审核期间的样板、数值实验和可运行原型在 [prototype 分支](https://github.com/captain0099/probefit-eda/tree/prototype)。[立项目标](https://github.com/captain0099/probefit-eda/blob/prototype/docs/proposal.md)和[四层板核对记录](https://github.com/captain0099/probefit-eda/blob/prototype/docs/reference.md)均可查阅。

## 在本机复现原型

安装 Node.js 20 或更高版本和 Git，执行下面的命令。运行时不需要安装第三方包。

```sh
git clone --branch prototype https://github.com/captain0099/probefit-eda.git
cd probefit-eda
node tools/build.mjs
node tools/demo.mjs
node --test
```

打开 `out/ProbeFit.html`，在「综合改版」里点 TP03。原针预期 3V3，新版同一位置已经是 GND。再选「双版共针」，把位置公差从 0.10 mm 调到 0.16 mm。TP01 将从移后共用变成仅适用新版。选「基准异常」，复核会因 H2 等定位残差超限而停止。

原型面向使用嘉立创 EDA 专业版的硬件和测试工程师，把旧治具的针位映射到新版 PCB，区分原位可用、接触余量不足、原位换网和证据不足。只读输入，在本机处理设计数据。

## 立项范围

- 读取 `.eprj3` 文件夹工程内的 PCB 源文件。以旧板测试焊盘建立针表，或导入治具实测 CSV。
- 用同名定位基准估计二维刚体变换，核对定位残差。不允许静默镜像、缩放或跳过失配的基准。
- 按探测面、网络、可接触区域、针尖半径和位置公差逐针判定。对失配点做一对一的移针建议。
- 提供命令行、可交互离线叠图、CSV、JSON 和自建测试板。用官方 CLI 核对工程，保留复现步骤。

详见[原型验收表](https://github.com/captain0099/probefit-eda/blob/prototype/docs/acceptance.md)。欢迎提交[脱敏试用反馈](https://github.com/captain0099/probefit-eda/issues/new?template=trial.md)。

本工具做设计预检。实物开窗、表面处理、板翘、接触压力、工装间隙及电气连通仍需实测。
