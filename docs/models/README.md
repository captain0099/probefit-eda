# 本地模型实测 · 0.10.0

[0.10.0 验收程序](../../tools/question-trial.mjs)　·　[固定验收题](../../examples/questions.json)　·　[运行命令和验收规则](../questions.md)　·　[逐题回看](https://captain0099.github.io/probefit-eda/#models)　·　[0.9.0 原始记录](../models-090/)　·　[0.8.0 原始记录](../models-080/)　·　[0.7.0 原始记录](../models-070/)

这轮修正了 [RECT 圆角换算](../../examples/mask-check/)。模型只负责判断使用者想查什么，选项确定后，程序仍会在两块板上计算并核对结果。程序变了，旧成绩全部另存，每个模型在新版本重新推理。当前验收程序和输入的合并校验值是 `db40991da4a1229165f35735aa3f1fb19dd1869c65f8bd0ebb1898029af69065`。

所有模型跑同一套 PCB、程序、七条中文提示词、输出语法和推理参数。Q01 到 Q07 各调用模型一次。第八项是先行拦截，定位基准出错，不应启动模型。**8/8** 代表七次分类及对应工程结果均正确，一次异常被拦住。只计算下表中本版全部通过的开发方，同一开发方的多个参数量、量化和版本合并计数。

| 模型开发方 | 模型及版本 | GGUF 发布方 | 本组结果 | 未通过的题目 | 逐题记录 |
| --- | --- | --- | ---: | --- | --- |
| DeepSeek | [DeepSeek-R1-Distill-Qwen-1.5B](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B) | [unsloth](https://huggingface.co/unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/blob/3cb4d15544a2a5e07439592b9a0965b6445fbd34/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf) | 8/8 | 无 | [JSON](dsr1-distill15.json) |
| InternLM | [InternLM2.5-1.8B-Chat](https://huggingface.co/internlm/internlm2_5-1_8b-chat) | [internlm](https://huggingface.co/internlm/internlm2_5-1_8b-chat-gguf/blob/916410ad25d03d5dee11b451fe2b6e0353913b64/internlm2_5-1_8b-chat-q4_k_m.gguf) | 8/8 | 无 | [JSON](intern25-18.json) |
| OpenBMB | [MiniCPM4-0.5B-QAT-Int4](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF) | [openbmb](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF/blob/4d70679dbea99c0dfa7bef0c6fa1bffc25997246/MiniCPM4-0.5B-QAT-Int4_gptq_aware_q4_0.gguf) | 8/8 | 无 | [JSON](minicpm4-05.json) |
| Mistral AI | [Ministral-3-3B-Instruct-2512](https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512) | [unsloth](https://huggingface.co/unsloth/Ministral-3-3B-Instruct-2512-GGUF/blob/7564922f37fa5bbb62b87f09a55c12f1f91d7a6a/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf) | 8/8 | 无 | [JSON](ministral3-3.json) |
| Qwen | [Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) | [unsloth](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/blob/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf) | 8/8 | 无 | [JSON](qwen3-17.json) |
| Hugging Face | [SmolLM3-3B](https://huggingface.co/HuggingFaceTB/SmolLM3-3B) | [ggml-org](https://huggingface.co/ggml-org/SmolLM3-3B-GGUF/blob/4965cb60b150737b68a0408c36aeefb65078f894/SmolLM3-Q4_K_M.gguf) | 8/8 | 无 | [JSON](smol3-3.json) |
| IBM | [Granite-4.0-1B](https://huggingface.co/ibm-granite/granite-4.0-1b) | [ibm-granite](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF/blob/638f3dd95f5183fadecdc7b57064b5f7eb6f8b87/granite-4.0-1b-Q4_K_M.gguf) | 7/8 | Q04 | [JSON](granite4-1.json) |
| Qwen | [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) | [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf) | 7/8 | Q02 | [JSON](qwen25-05.json) |
| 百度 | [ERNIE-4.5-0.3B-PT](https://huggingface.co/baidu/ERNIE-4.5-0.3B-PT) | [unsloth](https://huggingface.co/unsloth/ERNIE-4.5-0.3B-PT-GGUF/blob/32b9743ef4cb56af53d71a6ab4b822d191ccb4fc/ERNIE-4.5-0.3B-PT-Q4_K_M.gguf) | 6/8 | Q02、Q04 | [JSON](ernie45-03.json) |
| Ai2 | [OLMo-2-0425-1B-Instruct](https://huggingface.co/allenai/OLMo-2-0425-1B-Instruct) | [allenai](https://huggingface.co/allenai/OLMo-2-0425-1B-Instruct-GGUF/blob/62f8c199538474c3e33ed5d7e0580abd66686a27/OLMo-2-0425-1B-Instruct-Q4_K_M.gguf) | 6/8 | Q02、Q04 | [JSON](olmo2-1.json) |

“GGUF 发布方”链接指向所用权重的固定版本。量化发布方不再单独计数，蒸馏和基座来源按模型卡说明。开发方归属与计分以赛事审核为准。各 JSON 的 `workloadSha256` 必须相同，记录另含程序、输入、模型与推理工具的校验值。

## 同一块板，换个条件

- Q03 只看改针后的新版，算出 13 根。Q04 用相同的两张板，要求混测，只能共用 9 根。每题的预期在首次测试前已经[写入仓库](https://github.com/captain0099/probefit-eda/blob/1f82a70/examples/questions.json)。模型只输出需求类别，针数由程序计算。
- [Qwen2.5 0.5B](qwen25-05.json) 的 Q02 选了只测新版。这题新版和混测都是 16 根，按条件判定仍须记错。[百度 ERNIE 0.3B](ernie45-03.json) 在 Q02 和 Q04 都没有选中混测。脚本放行请用 `check --gate` 明确指定条件。
- [Granite 4.0 1B](granite4-1.json) 在 [0.8.0](../models-080/granite4-1.json) 曾全部通过，本次把 Q04 理解成了原位保留。本版不沿用旧成绩。
- Ai2 的 OLMo 2 是七款对照完成后追加的模型。[另测的 0.8.0](../phrasing/olmo2-1.json) 为 7/8，本次为 [6/8](olmo2-1.json)，两次都没有全部通过。
- 本版保留 [64 句示范](../../src/intent-memory.mjs)，检索时加入常见的工装、位置、换版和动作词汇。实际送给模型的是 8 条原句和问题。检索分数不会替代模型分类。用于调整检索方式的[24 句说法](../phrasing/)与额外的[32 个口语情境](../../examples/operator-scenarios.json)单独统计，不计入厂商通过数。

## 复核一份记录

1. 在本仓库根目录运行 `node tools/model-table.mjs`。无需模型或联网。它会比较全部记录的输入、推理选项、提示词哈希和模型文件是否重复，再用试板回算每题的条件和计数。也可用 `node tools/verify-trials.mjs docs/models/minicpm4-05.json` 单独检查一份记录。记录一致不等于重新做了推理。
2. 需要实测时，从表里对应的发布页取得该文件。下载前先核对其授权和使用范围。权重不随项目分发。本次使用 [llama.cpp b13721](https://github.com/ggml-org/llama.cpp/releases/tag/b13721) 发布的 `llama-b13721-bin-win-cpu-x64.zip`，压缩包 SHA-256 为 `70a96c31253011ed1950834ecb530e59a69054539a57d09ac87f83ca1ceea9a4`。各记录另存推理程序和权重各自的校验值。
3. 在源码根目录打开 PowerShell，按本机实际位置设置 `$runner` 和 `$model`。以下示范复测 OpenBMB 的 MiniCPM4 0.5B。`tools/question-trial.mjs` 要求输出文件不存在，其他模型只需更换文件和记录名。

```powershell
$runner = 'D:/llama/llama-completion.exe'
$model = 'D:/weights/MiniCPM4-0.5B-QAT-Int4_gptq_aware_q4_0.gguf'
$log = Get-Content -Raw -Encoding UTF8 -LiteralPath 'docs/models/minicpm4-05.json' | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $model).Hash -ne $log.model.sha256) { throw '模型文件不一致' }
if ((Get-FileHash -LiteralPath $runner).Hash -ne $log.runner.sha256) { throw '推理程序不一致' }
node tools/question-trial.mjs --runner $runner --model $model --out minicpm.local.json
node tools/verify-trials.mjs minicpm.local.json
```

本次测试采用 Windows x64、CPU 四线程，温度 0。实际问法、推理引擎、量化、浮点实现或模型版本变化都可能改变输出。模型只用来解释想检查的条件，不能代替实测。
