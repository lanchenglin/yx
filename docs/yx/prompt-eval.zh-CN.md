# P1-08：离线配对 baseline 与 v1

[compare.py](../../tools/yx/eval/compare.py) 回答的是：**同一份需求交给同一配置，首轮有多少拿到了指定静态浏览器用例的通过证据？首轮工具失败次数、耗时各是多少？** 它仅读计划、`run.json`、`attempt-0/prompt.txt`，向 stdout 写 JSON。不会连接 Daemon、启动浏览器、调用模型、执行项目代码或修改证据。

## 先复现一个不花额度的小例子

在仓库根目录，用 Python 3.9+，无需安装依赖或设置密钥：

```bash
python3 -I -B -m unittest discover -s tools/yx/eval -v
python3 -I -B -m unittest discover -s tools/yx/workflow -v  # 原 CLI 回归，仅回环 mock
```

[两对任务的用例](../../tools/yx/eval/test_compare.py)在临时目录合成 `mode=simulated` 的数据，并通过 CLI 读取。第一对 baseline 生成失败、后续修复通过，v1 首轮通过；第二对 baseline 首轮通过、v1 试玩失败。预期：每臂 **1/2**；工具失败总数 **3 / 4**；v1 平均多 **3.25 秒**。这些数用于校验分母、计数与方向，不是模型实测。

## 固定输入、版本与采集条件

1. **先列任务，再看结果**。固定公开 brief 和与之匹配的浏览器用例的原始字节、每个需求的重复次数和配对编号。每对每臂占一个独立的新工程目录；只在确定计划时安排交替/随机的先后次序。不能删失败、只挑有 ZIP 的目录、在多次重跑中择优，也不能拿另一需求的成功结果补位。
2. 固定 Daemon 部署、模板内容、provider ID、model ID、客户端提交与文件、工具/Agent 设置、浏览器/驱动版本、机器负载、超时与预算。`--daemon-revision` 是**操作人核实的部署源码提交**，不是客户端 HEAD、Docker digest 或自动探测值。镜像 digest、模板版本、模型路由、预算等未录入 `run.json` 的条件另存同期证据；未知就注明，不反写旧记录。
3. 在仓库外创建计划。下面以已有公开[需求](../../tools/yx/workflow/echo-gates.txt)和[用例](../../tools/yx/playtest/cases/echo-gates.json)为例；现有运行亦可用绝对目录，**不用重新生成**。重复试验在 `pairs` 添加独立行。`mode` 必须明确为 `daemon` 或 `simulated`，两类分表。

```bash
EVAL=tools/yx/eval/compare.py
WF=tools/yx/workflow/workflow.py
BRIEF=tools/yx/workflow/echo-gates.txt
CASE=tools/yx/playtest/cases/echo-gates.json
BATCH=$(mktemp -d)
cat > "$BATCH/plan.json" <<EOF
{"schema":1,"mode":"daemon","pairs":[
  {"id":"echo-01","briefSha256":"$(sha256sum "$BRIEF" | cut -d' ' -f1)",
   "caseSha256":"$(sha256sum "$CASE" | cut -d' ' -f1)",
   "baseline":"echo-01-baseline","v1":"echo-01-v1"}
]}
EOF
python3 -I -B "$EVAL" "$BATCH/plan.json"
```

即使此时两个目录都不存在，结果也应为计划 **1 对 / 2 槽**、不可比 **1 对**、`matched.pairs=0`、配对通过率 `null`，而不是“实测 0%”。计划路径相对 `plan.json` 的目录解析；工具不会扫描磁盘或自动补配。读取历史证据才补写的计划是**回顾性**的；它不能证明没有漏记失败或事先选定口径。

以下仅供**另行获准采集真实样本**的操作者参考，已有证据或离线回归无需执行。[工作流指南](generation.zh-CN.md)说明认证与生成边界。按计划一次只做一臂，保留失败，勿自动重试。两次 `generate` 均须分别授权。先定义 `BASE`、`PROVIDER`、`MODEL`、`DEPLOYED_REV`；若部署提交确实未知就去掉 `--daemon-revision`。非空模板在两臂都加相同的 `--example-id`，并选择对应的需求与用例。

```bash
ARM=baseline     # 第二个新工程改为 v1；不复用 --out
RUN="$BATCH/echo-01-$ARM"
python3 -I -B "$WF" generate --variant "$ARM" --prompt-file "$BRIEF" \
  --provider "$PROVIDER" --model "$MODEL" --daemon-revision "$DEPLOYED_REV" \
  --base "$BASE" --name 'Echo evaluation' --timeout 600 --out "$RUN" --allow-model-call
# 仅在本臂首轮导出后、任何 repair 之前：
python3 -I -B "$WF" browser --out "$RUN" --case "$CASE"
# 保留每个退出状态。采集完成或只能部分采集时，离线汇总：
python3 -I -B "$EVAL" "$BATCH/plan.json" > "$BATCH/report.json"
```

报告退出 0 表示**报告已生成**，不是质量门禁通过。坏计划退出 2；单个运行缺失、损坏、版本不同等保留在报告里，不中止整个批次。计划、报告含本地路径/部署信息或模型与项目 ID，应当私有保存。

## 读报告：先看分母，再看对照

- `plannedPairs / plannedSlots` 是登记规模。`registeredSlots` 逐臂列出所有登记槽的结果，`ineligible` 包括缺运行、错模式、提示词不符、复用项目等；`confirmedPerPlannedSlot` 是**已确认通过 / 已登记槽**，不是仅在已试玩、已成功提交到提供方或已完整配对的子集上估算的成功率。行级 `rows` 保留两臂、差异字段和未知原因，能看到只有一臂有证据的任务。
- `matched` 只汇总记录条件吻合的配对：同一计划 brief、每臂合法的提示词版本、provider/model、模板（空工程或 `exampleId`）、Daemon base、客户端两文件哈希、客户端与声明的部署提交；有 turn 的运行需有会话模型核验。比较的是**指定配置下整条工作流**，所以模型调用前的生成失败也不删除；查看 `stage`、`sessionModelVerified` 区分是否到达模型。`versionUnknown` **单列描述**：除缺失的客户端或部署提交外，其他已检查条件吻合；两个 `null` 不算匹配。明确矛盾/缺臂计入 `nonComparablePairs`。未采集的环境条件不因 `matched` 而得到证明。
- 每层的 `confirmedFirstPlayableRate` = **该臂规定用例的首轮确认通过数 / 该层所有配对数**。每个配对每臂恰占一槽。只读 `attempts[0]` 且 `number=0`，只认 `status=exported`、`browser.source=automated-browser`、`caseSha256` 与计划一致、`webSha256` 与本轮 `artifacts.web.sha256` 绑定的结果。`fail` 指该用例明确失败；`generation-failed` 不是浏览器失败；`not-tested`、`unfinished`、`inconclusive`、`unknown` 不计通过，也不从本层分母消失。错用例 `wrong-browser-case` 或未绑定本轮产物 `unbound-browser-result` 则将该对标为非可比，不进配对汇总，但仍在全量登记分母和逐行结果中。`review --target static/workbench` 是独立人工观察，不可替代此口径。修复只记 `laterAttempts`。
- `toolsFailed` 与 `elapsedSeconds` 分别给两边都有可用观测的 `knownPairs`、`unknownPairs`、各臂 `sum` 和平均配对差 `meanDeltaV1MinusBaseline`。工具数来自首轮 `tools.failed`，只在有 SSE 终态时当完整数；断流时 `toolsFailedObserved` 仅是已观察下界。耗时来自首轮 `elapsedSeconds`，从客户端准备输入到导出或失败，不含试玩、人工等待、修复；不是纯推理时延。失败也占样本，不拿缺失当零或用不同子集求差。无可比样本时指标为 `null`。
- `mode=daemon` 仅表示**生产协议模式**，不证明供应商真实计费或模型路由；`simulated` 的任何结果均不能作为线上数据。本工具读的是操作者保存的本地证据，不是防篡改审计，也不重新执行浏览器或解压 ZIP。运行/计划较少时仅报告计数、分母和观察值，不能据一次同模型的 A/B 声称提示词提升、统计显著、工作台/真机通过。

## 提示词版本与回退

版本源是 [workflow.py 的 `HINTS`](../../tools/yx/workflow/workflow.py)：`baseline` 是原始 brief 字节，`v1` 是同一 brief 后追加固定约束，不是替换 Agent 的系统提示词。报告契约 `reportSchema=1` 核验两臂的实际 `attempt-0/prompt.txt` 与本轮 `promptSha256`，从实际字节核对 brief；固定的 v1 后缀长 507 字节，SHA-256 为 `14c9ccc68469fa74a37bec42ab704ebf7342d273772d3a31b798745763829dc4`。只改标签或重算整段哈希通不过。以后更换后缀应另起版本/实验并更新回归，不把两个实现都标 v1 合并。**回退**：新任务显式用 `generate --variant baseline`（默认是 v1）；不覆盖已生成工程、旧运行或历史报告，不需要改服务或回滚提交。
