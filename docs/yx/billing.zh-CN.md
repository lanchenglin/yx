# P1-10：一项任务的离线账单对账

**要回答的问题是：同一专用工程的一次生成及其所有修复，在提供方已结算的请求明细中，合计多少钱、什么币种？** [对账 CLI](../../tools/yx/usage/reconcile.py) 只读五个指定的本地 JSON，不连工作台或提供方，不读凭据，不改 `run.json`，也不新增持久化统计。它核验所给证据的一致性，不鉴定账单真伪，不证明整张月度发票或其他服务的费用。没有真实、完整、可独立归因的输入，就没有已核实的任务金额。

## 准备五份证据

| 输入                  | 如何取得、如何映射                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--run`               | 使用同一[工作流](generation.zh-CN.md#3-线上协议与产物契约)最终的 schema 1 `run.json`：`projectId`、`conversationId`、`model.{provider,id}`、`mode`、所有 `attempts`。一次生成 `number=0` 加最多两次修复。保留失败尝试；每轮需有 `turnId`、已核实的会话模型、起止时间和已知终态。不要用 ZIP 数、成功轮数或 `tools.completed` 推算请求数。                                                                                                        |
| `--before`、`--after` | 由有权的操作者在**同一数据卷**、第一次生成前及最后一次尝试结束且统计稳定后各保存一次 [`GET /usage`](acceptance.zh-CN.md#按项目估算用量不臆造费用)。生成才会创建工程，所以 before 可以没有该工程。保留 `rows` 中该项目**全部日期和模型**的原始计数，删除无关项目及名称。每行需有 `projectId,provider,model,input,output,cacheRead,cacheWrite,turns`。四类 token 差值按模型跨日相加；`turns` 只与尝试数核对。该接口没有 request ID 或逐请求金额。 |
| `--map`               | 任务侧的**独立请求清单**。在专用、无其他活动的计费范围内，由操作者提供经授权的逐请求回执/追踪关联或等效材料：哪个项目、会话的哪个 turn 发起了哪个提供方请求（含同轮多次调用和重试）。按下面格式手工投影。`run.json` 本身不提供这个关联；若无法从独立材料得到共同标识，不能从账单复制一份当清单，也不能按顺序或时间最接近来补。                                                                                                                  |
| `--bill`              | 由账单所有者通过已有的**只读导出/账务人员**提供该专用计费范围的完整已结算明细，以及同范围、同口径、独立于明细求和的**请求数与金额控制合计**（例如对账单摘要）。不要求任何品牌 API 或管理 token。取得后在本机把 CSV/JSON/表单等投影为下方 JSON；只保留白名单字段。不要让工具扫描历史账号日志。                                                                                                                                                   |

专用范围可以是已隔离的测试子账户、项目或专用计费标签。窗口内不混入别人的请求，等待延迟入账、重试和取消终态稳定。将该范围取一个非敏感别名 `scopeId`，两个来源使用同一别名。时间用于**交叉检查，不是归因键**。人工核对快照的采集时刻、时钟及导出时区；`/usage` 的本地日历日期不等于 UTC 请求时间。不能事后为了匹配而裁剪明细或排除失败轮。

### 脱敏格式（Python 3.9+）

以下只演示**一个请求**的字段，所有 ID、金额均为虚构。一次 run/一份 map 对应一个任务，不为每个 turn 另建任务。JSON 是 UTF-8，每文件最多 16 MiB，不允许重复字段。`--map`：

```json
{
  "projectId": "p",
  "conversationId": "c",
  "scopeId": "dedicated-demo",
  "dedicated": true,
  "complete": true,
  "requests": [{ "requestId": "req-a", "turnId": "t0" }]
}
```

`--bill`：

```json
{
  "source": "fixture",
  "scopeId": "dedicated-demo",
  "complete": true,
  "windowStart": "2026-11-03T12:00:00Z",
  "windowEnd": "2026-11-03T12:02:00Z",
  "control": { "requestCount": 1, "currency": "USD", "amount": "0.10" },
  "rows": [
    {
      "requestId": "req-a",
      "at": "2026-11-03T12:00:11Z",
      "provider": "custom-demo",
      "model": "m",
      "currency": "USD",
      "amount": "0.10",
      "tokens": { "input": 4, "output": 1, "cacheRead": 2, "cacheWrite": 0 }
    }
  ]
}
```

- **身份**：对两边确系同一请求的稳定 ID 做同一套一对一别名替换（ASCII 字母、数字、`_`、`-`，最长 128）；不要把工具 ID、turn ID、账单行号、未经证实的 response ID 当作 request ID。工程/会话/turn 别名也须跨文件一致。将账单的服务、部署/模型名根据已知配置映射到 `run.model.provider` 的工作台 ID 和 `run.model.id`，不能只按显示名猜。无法归因的行应保留（例如 `requestId: null`），不能删行后设 `complete: true`。
- **窗口**：起止使用带时区的 ISO 时间戳，导出范围为 `[windowStart, windowEnd)`，覆盖所有 attempt。`at` 是请求发生时间而非记账/导出时间；还须落在所映射 attempt 的起止秒内（工作流精度为秒）。没有可核时刻、缺页、仍在入账或不是独占，不能声明完整/专用。
- **金额**：仅支持一种明确货币和每请求一行的最终请求收费；`currency` 是三个大写字母，`amount` 是**主货币单位**的非负定点十进制字符串（最多 16 位整数、12 位小数）。明确为零才填 `"0"`。不能拿 token、倍率、余额、积分或价格表的推算值填入。`control` 来自提供方同范围摘要，**不是本工具的行数或行和回填**。折扣等已净入各行才可按净额比较；负数退款、独立税费、固定费用、分项重复行、拼接币种或无法精确换算时，不支持就不要宣称已对账。
- **token**：直接映射提供方上报的四类非负整数，`input` 不含另列的缓存读写。若源字段是含缓存的总输入，须依据提供方计数定义拆分，不能重复计入。缺某类不是 0；无分项且不能可靠换算，留 `null`/缺项，token 核验不通过。token 相等不证明金额相等，金额相等也不能掩盖漏请求或错分缓存。
- **来源**：仅真实结算输出标 `source: "provider-bill"`；演示标 `fixture`。仅账单已结算且完整时设账单 `complete: true`，独立清单完整且任务专用才设 map 的两个布尔值为 `true`。没有独立控制值就留空，不捏造。工具无法从 JSON 自证这些来源声明。原始导出、别名对照表、私有 run 都保留在仓库外私有目录；不传 key、内部 URL、账号名、聊天内容、请求头或原始请求体。`run` 和快照可只投影所需字段，无需交付会话/ZIP。

## 运行与判读

在仓库根目录，令 `D` 指向已准备好的脱敏输入目录：

```bash
python3 -IB tools/yx/usage/reconcile.py --run "$D/run.json" \
  --before "$D/before.json" --after "$D/after.json" --map "$D/map.json" --bill "$D/bill.json"
```

- **退出 0 / `reconciled`**：提供的 `daemon` 任务中，每个 turn 至少有一个可核请求；任务映射和账单的请求 ID 一一对应、无重复；范围、时间、模型相符。明细条数及定点金额与控制合计相等；本地 turn 差值与轮数相等、四类 token 与账单汇总逐项相等，且至少有已报告 token。`taskBilledAmount` 才是这组证据支持的任务金额。没有逐请求本地 token 时，只能核到项目/模型合计，不能声称逐请求 token 或价格正确。
- **退出 0 / `fixture-match`**：仅样例的同样检查通过，`taskBilledAmount: null`，不是实际收费。给模拟 run 配上 `provider-bill` 不会通过。
- **退出 1 / `not-reconciled`**：有缺失/额外/重复请求、未归因、未覆盖的轮次、计数或金额不符、币种不一等。`issues[].index` 是对应数组中从 0 起的行/尝试下标（`missing-bill-request` 指 map 行）。`billLineSum` 是明细机械求和，不能当任务收费；金额未知或混币种时为 `null`。`billTokens`、`usageTokens` 与金额分开。即使部分吻合，`taskBilledAmount` 仍为 `null`。
- **退出 2**：缺文件、格式/版本不支持、快照计数回退等输入错误，未完成核对。无账单、只有项目用量、只有月度总价、无专用范围/映射、可能有未收妥回执或后台命名/媒体请求时，都不能以估算代替。报告含输入文件的 SHA-256，标识用的是哪一版；它不是提供方签名。

需要预算估算时仍用原入口 `python3 -I tools/yx/usage/cost.py --before "$D/before.json" --after "$D/after.json" --project p`，有独立价格版本才加 `--prices`。估算的币种/版本、缺价返回 `null` 等见[原契约](acceptance.zh-CN.md#按项目估算用量不臆造费用)。**估算不参与账单成功判定**；收费规则、折扣及舍入不同，估算与账单不必相等。

## 可复现的正反例（不调用模型）

从仓库根目录运行，仅使用[测试中的合成数据](../../tools/yx/usage/test_reconcile.py)。两轮属于同一个任务，初次尝试有两条请求，修复有一条。反例只替换一个请求 ID，保持行数、金额、四类 token 和控制合计全部不变。

```bash
D=$(mktemp -d)
python3 -IB - "$D" <<'PY'
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path('tools/yx/usage').resolve()))  # 可信仓库，不从数据目录 import
from test_reconcile import example
inputs = example()
for name, obj in inputs.items():
    (Path(sys.argv[1]) / (name + '.json')).write_text(json.dumps(obj), encoding='utf-8')
inputs['bill']['rows'][0]['requestId'] = 'b'
(Path(sys.argv[1]) / 'bad.json').write_text(json.dumps(inputs['bill']), encoding='utf-8')
PY
check_bill() {
  python3 -IB tools/yx/usage/reconcile.py --run "$D/run.json" --before "$D/before.json" \
    --after "$D/after.json" --map "$D/map.json" --bill "$1"
}
check_bill "$D/bill.json"  # 0：fixture-match，2 turns / 3 requests，合成行和 USD 0.30
check_bill "$D/bad.json"   # 1：duplicate-bill-request 和 missing-bill-request，不能归账
python3 -IB -m unittest discover -s tools/yx/usage -p 'test_*.py' -v
```
