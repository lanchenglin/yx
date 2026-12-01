# 生成任务的运营指标（离线，无玩家埋点）

[report.py](../../tools/yx/ops/report.py) 只读取运维人员明确列出的工作流 `run.json`。开始实验时登记该时段的**全部提交任务**；不要只枚举已导出 ZIP 的目录。输入不是完整队列就只能解释为这个样本的结果，不能外推到整个平台。默认拒绝混入模拟运行；全是合成数据时显式加 `--simulation`。不读取账号、提示词、对话、广告 ID 或玩家行为，也不联网或触发模型。

```bash
python3 -IB tools/yx/ops/report.py "$RUN_A/run.json" "$RUN_B/run.json"
python3 -IB tools/yx/ops/test_report.py -v
```

| 指标 | 采样点、分子 / 分母 |
| --- | --- |
| `exportSuccess` | 最后一次尝试拥有已选模型的正常终态、实际工具完成记录及 Web/工程包哈希的任务数 / 全部输入任务数。未结束/失败也进入分母，同时单列状态。 |
| `firstPlayable` | **第一次尝试**导出的 Web 包通过绑定该 ZIP 的自动浏览器用例数 / 全部输入任务数。未测、无产物、失败和不确定不计通过；修复后通过不回填。测试用例由操作者预先定义，难度不同的样本不宜相互比较。 |
| `settledCostsByCurrency` | 同一币种已核对任务的实际账单金额总和 / **该币种已核对的任务数**。仅接受放在 run.json 旁边的 `billing-report.json`，其来源、任务、版本哈希和状态须满足[账单核对](billing.zh-CN.md)契约。未核实的数据进入 `tasksWithUnknownCost`，不是免费，不把各币种相加。 |
| `devicePassAmongTested` | 操作者在同一任务对应的**独立抖音构建**上给出真机通过的任务数 / 有真机记录的任务数；未测另计，分母为 0 时返回 `null`。Web 自动试玩不计作真机。 |

可选 `device-check.json` 放在 run.json 旁边，仅接受以下键：`source: "operator-device-review"`、`runSha256`（run.json 原始文件）、`webSha256`（该任务最终 Web 构建）、`devicePackageSha256`（与该工程对应且不同于 Web ZIP 的原生包/确定性包清单摘要）、`result: "pass" | "fail"`。由具备设备及构建材料的操作者独立确认二者来源后填写，保留原始实机记录；报表校验字段绑定，不能代为鉴定或伪造审查凭证。未测试请不要创建文件。

本轮两个 Astra 验收工程的[只含聚合值的实测报表](evidence/echo-gates-astra/ops.json)：导出 2/2、首次静态可玩 2/2；2 项均无已核对货币费用、均未真机测试。两份项目都是同一个需求，不能解释为所有游戏成功率为 100%。
