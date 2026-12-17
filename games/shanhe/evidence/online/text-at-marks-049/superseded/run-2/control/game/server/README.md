# 本机双人权威服务器

读者：开发与验收人员。Node22内置HTTP，无新增npm依赖。不是互联网生产服务、平台账号或公网部署。

## 边界

- 只接受localhost/127.0.0.1/::1 Host，同源Origin；不开通配CORS。
- 保留Node原生HTTP解析错误处理：超时408、请求头过大431、错误请求400，连接安全关闭；不把浏览器空闲预连接超时全部改成400。原有15秒请求/10秒头部超时、16KiB请求头上限不放宽，错误响应不含堆栈或原始包。
- 匿名本机会话使用随机bearer凭据，房间码不是凭据。凭据只在本机浏览器存储和服务端私有数据目录，不能提交到Git或放进截图/回执。
- 服务器从新战役验证每次行动；只有42点统一才能创建服务器档案。没有上传最终资源、档案或完成标记的接口。
- 向每个玩家只发送BattleView，不发对手完整兵力、库存、隐藏节点状态或私有战报。025增加本场己方远征的`unlockedUnits`能力列表，用于补兵科技提示；不包含敌方科技或完整建筑。此字段是向后兼容的可选展示信息，旧快照缺失时新客户端禁用补兵并提示同步；权威招募仍按服务器建筑数据校验。
- 战场由服务器1秒tick推进。玩家菜单和后台不暂停全局。
- 掉线5秒后开始累计宽限，60秒总额度，不因反复重连刷新；一方超时判负、双方离线超时平局。
- 服务器重启保留战役、档案、配置与身份，但中断进行中的对局，不恢复客户端上报战场、不授予任意方胜利。已完成对局另存安全终局摘要（赢家与原因），重启后仍可读取；旧存档缺少该摘要时不推测赢家。
- 所有成功指令持久化后才回执。战役状态和统一档案同次文件原子替换；不完整存储拒绝启动而不覆盖。

## 启动

先准备独立数据目录（不存在时新建），导出只读web-mobile目录。不要把源码根、服务端数据或构建日志当webRoot。

```bash
node --experimental-strip-types server/main.mjs \
  --host 127.0.0.1 --port 43146 \
  --data /tmp/shanhe-online-data/state.json \
  --web-root /absolute/export/build/web-mobile
```

本机WSL无Node，使用已有Docker镜像，代码与Web只读，只有独立数据目录可写：

```bash
docker run --rm --name shanhe-online-dev \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$PWD/games/shanhe,dst=/game,readonly" \
  --mount "type=bind,src=/absolute/web-export,dst=/web,readonly" \
  --mount "type=bind,src=/absolute/private-data,dst=/data" \
  -p 127.0.0.1:43146:43146 -w /game \
  node:22.19.0-bookworm-slim node server/main.mjs \
  --host 0.0.0.0 --port 43146 --data /data/state.json --web-root /web
```

容器内0.0.0.0仅供Docker端口映射；宿主必须127.0.0.1。公开部署、反向代理/域名、身份服务接入需另行设计与授权；不要删除Host限制来临时开放公网。

打开 `http://127.0.0.1:43146/?mode=online`。第二玩家使用独立浏览器配置/隐私窗口，不同标签同一存储会复用同一身份。联机模式从服务器独立成长，不接收本地练习资源。

## 协议

- `POST /api/session {}` → `{token, playerId}`。
- `DELETE /api/session`（bearer，无请求体）→ `{ok: true}`：浏览器把刚建却没用上的身份还给服务器，服务器只收回从未执行过指令的身份（revision为0），其余回答409；已不存在的凭据401。同一浏览器的两个标签页同时首次打开时，可能各建一个身份（标签页读到另一个标签页写入的存储会晚几毫秒，晚于它等到的跨标签锁），后读到的那个标签页改用先存下的身份，并把自己建的还回来，不再白占64个名额中的一个。
- `GET /api/state`：bearer认证 → PlayerView。已完成战斗的RoomView可含`result: {winner: 'a' | 'b' | 'draw', reason: string}`；重启后`battle`为null，但已有`result`保留。未完成战斗的中断和旧记录不虚构`result`。
- `POST /api/action`：`{actionId, expectedRevision, command}` → `{ok,message,state,receiptRevision?}`。
- `command`包括campaign/build/recruit/day/pacify/policy/rewind/new、attack、loadout、create-room、join-room、ready、leave-room、battle/order。
- 每次actionId只对应一个确切负载；相同重试返回同回执和当前状态，不重复扣费；相同ID不同负载拒绝。
- revision计已持久化的指令结果：成功和语义拒绝均递增一次，缓存重试不再递增；认证、schema、版本冲突、限流及持久化失败等未提交请求不递增。battle.tick独立，防止每秒tick使用户发令不断冲突。
- 正常规则失败也缓存回执；最近256条之外的旧回执即使已淘汰，旧expectedRevision仍会拒绝重放，失败指令不会因条件满足而突然执行。旧存档结构兼容，升级前记录的回执仍按原revision返回。
- 客户端发送前把待确认指令写入当前标签sessionStorage（不含token）。同标签刷新后恢复原actionId/expectedRevision/负载，但等待用户手动重试；确认后清理。写入/清理失败、未知版本或身份不符时保留原记录，不静默覆盖；关闭标签、清除数据或跨设备不保证恢复。
- 本机默认600动作/分钟/玩家，64会话、32房间、每房2人、每玩家24档案；没有无限自动回收玩家档案。

## 测试

```bash
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=128m \
  --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=bind,src=$PWD/games/shanhe,dst=/game,readonly" -w /game \
  node:22.19.0-bookworm-slim node --test test/server.test.mjs test/battle.test.mjs test/network-client.test.mjs
```

服务端测试需要隔离可写/tmp以创建临时存储与监听本容器回环；`--network none`不妨碍同容器localhost。不要为了测试去读写运行中服务的数据文件。

测试重放两个通过HTTP正常行动完成42点的玩家；时间推进与故障注入仅通过测试构造器，不存在HTTP加资源、改钟、通关后门。浏览器用例见 `test/online-smoke.py`，真实输入两边成长、建房、加入和对战，和HTTP测试分开记录。

## 已知部署限制

JSON整库持久化适合小规模本机验证，不是生产数据库。身份匿名、无找回、无跨设备账号；没有外网TLS、DDoS边界、监控、备份计划与长期容量运营。上线前必须单独实现并验收，不能把本机双人跑通当成可公开发布。
