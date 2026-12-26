# 0.7.0 实验记录存档

这三份原始记录保留第一次实测的错误分类，文件内容未变。当前版本的记录见[模型实测](../models/)，两次不能合并计算厂商数。请用独立的旧版本目录复现下文步骤，避免混用两套提示词。已有完整 Git 历史时在仓库根目录执行 `git worktree add --detach ../ProbeFit-070 6b489ca`，进入该目录后沿用下文命令。下载源码包也可以选[固定的旧版提交](https://github.com/captain0099/probefit-eda/tree/6b489ca)。

[源程序 25a6fcf](https://github.com/captain0099/probefit-eda/tree/25a6fcf)　·　[固定验收题](../../examples/questions.json)　·　[运行命令和验收规则](https://github.com/captain0099/probefit-eda/blob/6b489ca/docs/questions.md)

7 次中文问题分类，加 1 次基准异常拦截。只有这 8 项都通过才记作本组通过。Q08 在模型启动前就应拦住，不把它算成第八次模型回答。所有模型用相同的工程、程序、七条提示词、输出约束和采样参数。

| 模型开发方 | 模型及版本 | GGUF 发布方 | 本组结果 | 未通过的题目 | 逐题记录 |
| --- | --- | --- | ---: | --- | --- |
| 百度 | [ERNIE-4.5-0.3B-PT](https://huggingface.co/baidu/ERNIE-4.5-0.3B-PT) | [unsloth](https://huggingface.co/unsloth/ERNIE-4.5-0.3B-PT-GGUF/blob/32b9743ef4cb56af53d71a6ab4b822d191ccb4fc/ERNIE-4.5-0.3B-PT-Q4_K_M.gguf) | 6/8 | Q02、Q05 | [JSON](ernie45-03.json) |
| Qwen | [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) | [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf) | 6/8 | Q03、Q06 | [JSON](qwen25-05.json) |
| OpenBMB | [MiniCPM4-0.5B-QAT-Int4](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF) | [openbmb](https://huggingface.co/openbmb/MiniCPM4-0.5B-QAT-Int4-GGUF/blob/4d70679dbea99c0dfa7bef0c6fa1bffc25997246/MiniCPM4-0.5B-QAT-Int4_gptq_aware_q4_0.gguf) | 5/8 | Q02、Q04、Q05 | [JSON](minicpm4-05.json) |

“GGUF 发布方”链接指向本次所用权重的固定版本。不同量化版或同系列不同参数量不会增加开发方数量。蒸馏和基座来源按各模型卡说明，最终计数以赛事审核为准。这里不推断其他任务上的表现。

## 查看一次失败

以 ERNIE-4.5-0.3B-PT 的 [Q02 和 Q05](ernie45-03.json) 为例。它在 Q02 将混测理解为只测新版。A 与 E 两种条件下刚好都是 16 根通过，输出数量正确，理解错了，仍计失败。在 Q05，它把禁止移针理解成两版共用。前者只有 14 根能原位用，后者要先移 2 根才达到 16。为避免错误分类影响工程判断，问答始终并列列出三种结果，脚本放行条件必须另用 `check --gate` 指定。

## 复核一份记录

1. 在本仓库根目录运行 `node tools/model-table.mjs`。无需模型或联网。它会比较全部记录的输入、推理选项、提示词哈希和模型文件是否重复，再用试板回算每题的条件和计数。也可用 `node tools/verify-trials.mjs docs/models/ernie45-03.json` 单独检查一份记录。记录一致不等于重新做了推理。
2. 需要实测时，从表里对应的发布页取得该文件。下载前先核对其授权和使用范围。权重不随项目分发。本次使用 [llama.cpp b13721](https://github.com/ggml-org/llama.cpp/releases/tag/b13721) 发布的 `llama-b13721-bin-win-cpu-x64.zip`，压缩包 SHA-256 为 `70a96c31253011ed1950834ecb530e59a69054539a57d09ac87f83ca1ceea9a4`。各记录另存推理程序和权重各自的校验值。
3. 在源码根目录打开 PowerShell，按本机实际位置设置 `$runner` 和 `$model`。下面示范复测第一份记录。`tools/question-trial.mjs` 要求输出文件不存在，其他模型只需更换文件和记录名。

```powershell
$runner = 'D:/llama/llama-completion.exe'
$model = 'D:/weights/ERNIE-4.5-0.3B-PT-Q4_K_M.gguf'
$log = Get-Content -Raw -Encoding UTF8 -LiteralPath 'docs/models/ernie45-03.json' | ConvertFrom-Json
if ((Get-FileHash -LiteralPath $model).Hash -ne $log.model.sha256) { throw '模型文件不一致' }
if ((Get-FileHash -LiteralPath $runner).Hash -ne $log.runner.sha256) { throw '推理程序不一致' }
node tools/question-trial.mjs --runner $runner --model $model --out ernie.local.json
node tools/verify-trials.mjs ernie.local.json
```

本次测试采用 Windows x64、CPU 四线程，温度 0。输入记录是在发布前的固定功能集上得到的。实际问法、推理引擎、量化、浮点实现或模型版本变化都可能改变输出。模型只用来解释想检查的条件，不能代替实测。
