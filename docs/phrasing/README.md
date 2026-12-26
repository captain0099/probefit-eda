# 同一个要求，换个说法还听得懂吗？

## 本轮对照

同一个人问“只验新版”，下一句却补了“探针位置不许动”。[S01](../../examples/operator-scenarios.json) 应该数原位可用的针。新版七个模型中只有两个选对了。S06 更短，只有一句“能不能继续用？”。它没说能不能调针，也没说要测哪个版本。两个版本的七个模型都没选“其他”来请求澄清。

[24 句开发样本](../../examples/phrasing.json)用来比较检索方式。另写的 [32 个口语情境](../../examples/operator-scenarios.json)在调整词汇检索前[单独提交](https://github.com/captain0099/probefit-eda/commit/7c1e34e)，在程序固定后才运行这组对照。两组都是我们编写的中文问题。开发时能看到题目和标签，因此不能当作盲测、真实用户反馈或一般准确率。每个问题对每个模型只算一次。这里不读取 PCB，也不计入[八项工程验收](../models/)的开发方数量。

| 同一模型文件 | 开发 0.8 | 开发 0.9 | 口语 0.8 | 口语 0.9 | 口语 0.9 的误判 |
| --- | ---: | ---: | ---: | ---: | --- |
| DeepSeek-R1-Distill-Qwen-1.5B | [23/24](dsr1-distill15-v080.json) | [24/24](dsr1-distill15-v090.json) | [20/32](dsr1-distill15-operator-v080.json) | [28/32](dsr1-distill15-operator-v090.json) | S01、S06、S09、S15 |
| ERNIE-4.5-0.3B-PT | [19/24](ernie45-03-v080.json) | [23/24](ernie45-03-v090.json) | [20/32](ernie45-03-operator-v080.json) | [25/32](ernie45-03-operator-v090.json) | S06、S07、S08、S09、S15、S20、S25 |
| Granite-4.0-1B | [24/24](granite4-1-v080.json) | [24/24](granite4-1-v090.json) | [23/32](granite4-1-operator-v080.json) | [28/32](granite4-1-operator-v090.json) | S01、S06、S07、S09 |
| InternLM2.5-1.8B-Chat | [22/24](intern25-18-v080.json) | [23/24](intern25-18-v090.json) | [22/32](intern25-18-operator-v080.json) | [27/32](intern25-18-operator-v090.json) | S01、S05、S06、S09、S15 |
| MiniCPM4-0.5B-QAT-Int4 | [21/24](minicpm4-05-v080.json) | [22/24](minicpm4-05-v090.json) | [21/32](minicpm4-05-operator-v080.json) | [24/32](minicpm4-05-operator-v090.json) | S01、S05、S06、S07、S09、S12、S15、S25 |
| Qwen2.5-0.5B-Instruct | [21/24](qwen25-05-v080.json) | [23/24](qwen25-05-v090.json) | [14/32](qwen25-05-operator-v080.json) | [23/32](qwen25-05-operator-v090.json) | S04、S05、S06、S07、S08、S09、S15、S20、S25 |
| Qwen3-1.7B | [24/24](qwen3-17-v080.json) | [24/24](qwen3-17-v090.json) | [21/32](qwen3-17-operator-v080.json) | [26/32](qwen3-17-operator-v090.json) | S01、S06、S07、S08、S09、S27 |
| 合计 | 154/168 | 163/168 | 141/224 | 181/224 | 同一问法分别交给七个模型 |

32 个口语情境共有 224 对回答。134 对前后都对，36 对前后都错，47 对由错变对，还有 7 对由对变错。例如 S15 问“针尖离阻焊边都剩多少余量，怎么量？”，应先澄清测量需求，四款模型在新版反而误选了复核条件。S09 问存放的旧针床会不会生锈，七款模型在两版都误判。工程脚本请用 `check --gate` 明确条件。

## 怎样重跑

运行 `node tools/compare-phrasing.mjs` 可核对记录中的权重、推理程序、题组、提示词的校验值，按每次的答案重算上表，并列出哪些题出现了退步或没有模型答对。命令不运行推理。原始的 0.8.0 提示词校验值来自旧版记录，0.9.0 的提示词从本版代码生成。

如需在本机推理，按[问答说明](../questions.md)设置 `$runner` 和 `$model`。下载 [0.8.0 的 0eb024c](https://github.com/captain0099/probefit-eda/tree/0eb024c) 和 [0.9.0 的 1bba0f2](https://github.com/captain0099/probefit-eda/tree/1bba0f2)，在两份源码的根目录分别运行下列命令。比较时使用同一份 GGUF 和推理程序。输出文件须尚不存在。

```powershell
node tools/check-phrasing.mjs --runner $runner --model $model --out development.local.json
node tools/check-phrasing.mjs --runner $runner --model $model --out operator.local.json --suite operator
```

`answers` 的每个字母对应一题，开发样本按 L01 到 L24，口语情境按 S01 到 S32。A 表示不调整，B 表示两种都测，C 表示只测新版，D 表示其他。`?` 表示运行错误，计为失败。0.9.0 在 0.8.0 使用的 64 句中文示范中检索，计算相似度时增加了同义词和常用工装术语。每个模型看到 8 条示范原句和当前问题。

## 更早的对照 · 0.7.0 与 0.8.0

[这 24 句](../../examples/phrasing.json)只检查问法，每个意图 6 句。这里没读板，不计入[八项工程验收](../models/)。这是开发中用于比较提示词的样本，结果也用于选方案，不能据此推算真实用户提问的准确率。

| 同一份模型权重 | 0.7.0 固定 20 句 | 0.8.0 检索 8 句 | 后一轮误判 |
| --- | ---: | ---: | --- |
| ERNIE-4.5-0.3B-PT | [21 / 24](ernie45-03-v070.json) | [19 / 24](ernie45-03-v080.json) | L09、L10、L15、L16、L21 |
| Qwen2.5-0.5B-Instruct | [11 / 24](qwen25-05-v070.json) | [21 / 24](qwen25-05-v080.json) | L06、L09、L16 |
| MiniCPM4-0.5B-QAT-Int4 | [14 / 24](minicpm4-05-v070.json) | [21 / 24](minicpm4-05-v080.json) | L01、L09、L21 |

0.7.0 每次给出相同的四类说明和 20 句示范。0.8.0 借助[短语检索](https://github.com/captain0099/probefit-eda/blob/0eb024c/src/intent-memory.mjs)，从 64 句中取与当前问题相近的 8 句。选择示范时只看字词重合度，最后的意图仍由模型给出。模型不接收工程信息、测试编号或预期答案。

## 从一次退步看限制

L09 问“调完之后，版本 v1 和 v2 共用一个测试架能否通过？”。这题要核对两版共用。换成检索后，三款小模型都理解错了。仅看总分还会漏掉另一个变化，ERNIE 在 L10 的“能不能找个离我近的工厂？”上，原来选择“其他”，现在选择“不调整”。工程师仍要确认屏幕上写出的验收条件。

## 复算

1. 使用[本机运行说明](../questions.md)中的 CPU 推理程序，按[实测表](../models/)取得对应文件。两个版本都需使用同一权重与推理程序，可在记录中核对各自的 SHA-256。
2. 先在 [0eb024c](https://github.com/captain0099/probefit-eda/tree/0eb024c) 的源码根目录执行下列命令，再在单独的 [6b489ca](https://github.com/captain0099/probefit-eda/tree/6b489ca) 源码目录执行一次。该提交包含 0.7.0 的提示词、相同的 24 句话和测试工具。`$runner`、`$model` 填本机文件的绝对路径，两份输出各写在所在目录。比较 `answers`、`missed` 和模型文件校验值。

```powershell
node tools/check-phrasing.mjs --runner $runner --model $model --out words.local.json
```

记录中的 `answers` 按 L01 到 L24 顺序逐个保存选项。A 为不调整，B 为两种都测，C 为只测新版，D 为其他。问号表示异常，无分。记录中的 `promptsSha256` 是按题号依次生成的提示词数组经 `JSON.stringify` 后的 SHA-256。两版输入示范不同，此值应不同。不同电脑可能有推理差异。
