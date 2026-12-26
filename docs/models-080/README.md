# 本地模型实测存档 · 0.8.0

下表保留 0.8.0 的实测记录，独立于[当前程序](../models/)。以下复算命令均在 [0eb024c 版源代码](https://github.com/captain0099/probefit-eda/tree/0eb024c)根目录执行。旧版的核验脚本会拒绝不同版本的记录。

[0.8.0 程序 446337b](https://github.com/captain0099/probefit-eda/tree/446337b)　·　[固定验收题](../../examples/questions.json)　·　[运行命令和验收规则](../questions.md)　·　[当时的逐题数据](https://github.com/captain0099/probefit-eda/tree/0eb024c/docs/models)　·　[0.7.0 原始记录](../models-070/)

所有模型跑同一套 PCB、程序、七条中文提示词、输出语法和推理参数。Q01 到 Q07 各调用模型一次。第八项是先行拦截，定位基准出错，不应启动模型。**8/8** 代表七次分类及对应工程结果均正确，一次异常被拦住。只计算下表中本版全部通过的开发方，同一开发方的多个参数量、量化和版本合并计数。

| 模型开发方 | 模型及版本 | GGUF 发布方 | 本组结果 | 未通过的题目 | 逐题记录 |
| --- | --- | --- | ---: | --- | --- |
| IBM | [Granite-4.0-1B](https://huggingface.co/ibm-granite/granite-4.0-1b) | [ibm-granite](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF/blob/638f3dd95f5183fadecdc7b57064b5f7eb6f8b87/granite-4.0-1b-Q4_K_M.gguf) | 8/8 | 无 | [JSON](granite4-1.json) |
| OpenBMB | [MiniCPM4-0.5B-QAT-Int4](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF) | [openbmb](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF/blob/4d70679dbea99c0dfa7bef0c6fa1bffc25997246/MiniCPM4-0.5B-QAT-Int4_gptq_aware_q4_0.gguf) | 8/8 | 无 | [JSON](minicpm4-05.json) |
| DeepSeek | [DeepSeek-R1-Distill-Qwen-1.5B](https://huggingface.co/deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B) | [unsloth](https://huggingface.co/unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/blob/3cb4d15544a2a5e07439592b9a0965b6445fbd34/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf) | 7/8 | Q01 | [JSON](dsr1-distill15.json) |
| InternLM | [InternLM2.5-1.8B-Chat](https://huggingface.co/internlm/internlm2_5-1_8b-chat) | [internlm](https://huggingface.co/internlm/internlm2_5-1_8b-chat-gguf/blob/916410ad25d03d5dee11b451fe2b6e0353913b64/internlm2_5-1_8b-chat-q4_k_m.gguf) | 7/8 | Q05 | [JSON](intern25-18.json) |
| Qwen | [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) | [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf) | 7/8 | Q03 | [JSON](qwen25-05.json) |
| Qwen | [Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) | [unsloth](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/blob/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf) | 7/8 | Q01 | [JSON](qwen3-17.json) |
| 百度 | [ERNIE-4.5-0.3B-PT](https://huggingface.co/baidu/ERNIE-4.5-0.3B-PT) | [unsloth](https://huggingface.co/unsloth/ERNIE-4.5-0.3B-PT-GGUF/blob/32b9743ef4cb56af53d71a6ab4b822d191ccb4fc/ERNIE-4.5-0.3B-PT-Q4_K_M.gguf) | 6/8 | Q06、Q07 | [JSON](ernie45-03.json) |

“GGUF 发布方”链接指向所用权重的固定版本。量化发布方不再单独计数，蒸馏和基座来源按模型卡说明。开发方归属与计分以赛事审核为准。各 JSON 的 `workloadSha256` 必须相同，记录另含程序、输入、模型与推理工具的校验值。

## 先看一对结果

- [MiniCPM4 0.5B](minicpm4-05.json) 和 [Granite 4.0 1B](granite4-1.json) 通过本组八项。Q03 只要求新版覆盖，算出 13 根。Q04 用相同的两张板，要求混测，只能共用 9 根。模型输出的是要求，针数由程序计算。
- [Qwen2.5 0.5B](qwen25-05.json) 在 Q03 把允许改针理解成不调整，选中的结果变成 7 根。即使两种口径都未满足，也判为该题失败。使用问答时请逐项阅读三行结果，需要脚本判断时用 `check --gate` 明确指定条件。
- [DeepSeek-R1-Distill-Qwen-1.5B](dsr1-distill15.json) 和 [Qwen3 1.7B](qwen3-17.json) 在 Q01 都选了混测。这个案例三种口径恰好都有 16 根可用。只对比针数会漏掉这个错误。
- [上一版](../models-070/)固定提供 20 个示范。本版按问题措辞从 [64 句示范](https://github.com/captain0099/probefit-eda/blob/0eb024c/src/intent-memory.mjs)中选 8 句，仍由本地模型做最后分类。旧结果单独保留。[24 种其他问法的对照](../phrasing/)另行报告，没有计入厂商通过数。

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
