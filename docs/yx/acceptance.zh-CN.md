# 本地验收：自定义提供方、浏览器试玩与用量

这些命令用于**可信单用户工作台和新建测试工程**。不需要为某个网关品牌编写适配器。不要将带开发凭据的工作台交给不互信用户；只在数据卷上保存宿主凭据，不把 `.env`、Pi 目录、会话或原始请求日志纳入 Git。

## 配置模型

在设置界面手动建立 OpenAI Chat Completions 自定义提供方，或使用下方脚本。`WORKBENCH` 是你的本机入口，例如 `http://127.0.0.1:端口/api`；独立的 Daemon 则去掉 `/api`。CLI 不读取其他账号或管理令牌，它只读取**当前进程**的 `ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`（或 `ANTHROPIC_API_KEY`），将地址末尾规范为一个 `/v1`。它只把配置交给数字回环地址上的本地工作台，拒绝代理转发或 HTTP 跳转。请先确认该端口属于自己启动的工作台。

```bash
export YX_WORKBENCH_PASSWORD="$(docker compose exec -T gateway cat /run/yx-access/password)"
PROVIDER=$(python3 -I tools/yx/configure-provider.py --base "$WORKBENCH" --model gpt-6.2-astra --add-model)
```

输出仅包含自定义提供方 ID。同名且配置兼容时复用；`--add-model` 只追加缺失的模型，不改变工作台全局默认值，不覆盖原有模型，也**不会轮换已保存的 key**。需要更新密钥请用设置界面。此脚本配置的上下文/输出上限为本地策略（128000/4096），不是对提供方标价或能力的推断。若直接连接开启鉴权的 Daemon，还需从运行环境提供 `OHMYGAME_DAEMON_TOKEN`；通过 Compose 网关只设置 `YX_WORKBENCH_PASSWORD`，不同时设置 Daemon token。

## 从导出目录做独立试玩

[浏览器驱动](../../tools/yx/playtest/check.mjs)需要 Node 22.19+ 与支持 sandbox 的 Chrome（可设 `CHROME_BIN`）。输入为**仅包含游戏可公开静态文件**的导出目录，不要传工作区、源码仓库或家目录。工具临时启动只读回环静态服务，用全新配置的 Chrome、390×844 触摸视口打开页面，通过真实触摸事件而非直接调用游戏函数完成测试；返回非零表示失败。无需桌面 Electron、不复用用户浏览器、不向页面提供宿主 API。此测试目标为已知本地样板，不构成运行不可信互联网游戏的系统级沙箱。

```bash
node tools/yx/playtest/check.mjs /path/to/exported-game tools/yx/playtest/cases/echo-gates.json
```

用例必须与**生成前**的需求一致，不能在产物失败后放宽断言。`echo-gates.json` 检查三门顺序、分数、胜负及重开；`lantern-dew.json` 用于另一份单按钮点灯需求，检查分数从 0 到 3 及重置。自定义用例仅接受 `tap`、`text` 与元素 ID，不执行任意测试脚本。浏览器异常或 `console.error` 会导致失败。若布局、玩法或美术仍需人判断，自动步骤通过也不要写成真机或人工验收通过。

## 按项目估算用量，不臆造费用

在**没有其他并行对话**的专用测试项目前后，各从工作台的 `GET /usage` 保存一份本地 JSON（经过网关时为 `/api/usage`）。[估算工具](../../tools/yx/usage/cost.py)按 project/provider/model 计算差值，分别保留输入、输出、缓存读写，合并跨日记录。不要拿两个不同数据卷、重置过的统计或共享项目的快照算单个任务。

```bash
python3 -I tools/yx/usage/cost.py --before before.json --after after.json --project "$PROJECT_ID"
# 有可信的价格版本才加 --prices local-price-table.json
```

价格表格式如下，数值单位是**每百万对应类别的 token**，示意数字不是模型标价。`provider` 必须是工作台的实际 ID 而非显示名称；同一模型在不同提供方使用不同记录。

```json
{"currency":"USD","version":"example-only","ratesPerMillion":{"custom-example":{"example-model":{"input":"1.5","output":"4","cacheRead":"0.2","cacheWrite":"2"}}}}
```

计数减少视为输入错误；未上报 token 或已用类别没有价格时，总估算为 `null`，不是 0。即使有完整价格，也只是这段会话用量的估算，不包含所有后台命名、媒体请求、固定费用或服务商计费规则；实际金额以提供方账单为准。
