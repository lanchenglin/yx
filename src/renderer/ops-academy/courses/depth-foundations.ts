import type { Question } from "../types.js";

export const foundationDepth: Record<string, Question[]> = {
  "linux/disk-inodes": [
    {
      id: "spool-net-inodes",
      kind: "output",
      stem: "值班表来自同一 ext4 卷，期间没有重挂载。只凭这两行，可以量化的是哪项变化？",
      evidence:
        "时间    挂载点           IFree   Avail (KiB)\n12:00   /srv/desk/spool  18000   920000\n12:05   /srv/desk/spool  12000   919520",
      choices: [
        [
          "队列程序一共创建了 6000 个文件",
          "两次快照只给净变化，期间可能既有分配又有释放；表中也没有按进程统计。",
        ],
        [
          "该卷的空闲 inode 净少了 6000 个",
          "18000 减去 12000 是 6000。这个差值属于整个卷，不能据此点名是哪个目录在增长。",
        ],
        [
          "每个新增文件恰好写了 80 字节",
          "两列都是卷级净变化；即便换算单位再相除，也不是逐文件的写入量。",
        ],
        [
          "这个卷再过 10 分钟就会没有 inode",
          "按这五分钟的平均速度可以做条件估算，但两次采样不能证明以后仍以同样速度消耗。",
        ],
      ],
      answer: 1,
    },
    {
      id: "spool-inode-branches",
      kind: "command",
      stem: "已知 inode 紧张。练习卷 /srv/desk/spool 很小且可读，下面另挂了一个归档卷。要按直接子目录汇总本卷占用的 inode 数，不列单个文件，哪条最合适？",
      choices: [
        [
          "du -xh --max-depth=1 /srv/desk/spool",
          "-x 和深度都合适，但 -h 格式化的是磁盘空间；文件占字节最多的目录未必占 inode 最多。",
        ],
        [
          "df -i /srv/desk/spool",
          "能确认卷的 inode 余量，却不把已用 inode 分到各个子目录。",
        ],
        [
          "du --inodes --max-depth=1 /srv/desk/spool",
          "单位和报告深度合适，但没有限制文件系统，会把归档挂载中的条目也算进去。",
        ],
        [
          "du -x --inodes --max-depth=1 /srv/desk/spool",
          "--inodes 改为数 inode，-x 不跨文件系统；深度 1 显示一级子目录的小计和顶层合计，子树更深处仍计入小计。",
        ],
      ],
      answer: 3,
    },
    {
      id: "spool-shared-inode",
      kind: "output",
      stem: "同一 ext4 卷上的这两个名字是普通文件的硬链接。交接单只统计它们实际占用的数据空间，不计目录本身；为什么不能直接把两次输出相加？",
      evidence:
        "路径                inode\nspool/held/item     4711\nspool/sent/item     4711\n$ du -h spool/held/item\n24M     spool/held/item\n$ du -h spool/sent/item\n24M     spool/sent/item",
      choices: [
        [
          "两次独立统计都算到了同一份数据，去重后约 24 MiB",
          "同卷且 inode 相同，两个名字引用同一文件。两次单独运行的 du 不会共享已统计过的文件清单。",
        ],
        [
          "约 48 MiB，因为硬链接各自保存一份文件数据",
          "硬链接新增名字，并不复制所指文件的数据块。",
        ],
        [
          "约 12 MiB，因为每个硬链接只分摊一半文件空间",
          "du 报告文件占用，不按链接数平摊；不能再将单次报告除以二。",
        ],
        [
          "必须看哪个目录更早创建，只有旧目录的文件才占空间",
          "两个目录项都引用同一个 inode，没有一个享有“原件”身份；去重不依赖创建顺序。",
        ],
      ],
      answer: 0,
    },
    {
      id: "spool-apparent-bytes",
      kind: "output",
      stem: "这是普通 ext4 上一个已知的稀疏文件，采样间未变动。有人把第二个数字当成卷已消耗的空间。应怎样标注两列？",
      evidence:
        "$ du -B1 spool/index\n4096       spool/index\n$ du -B1 --apparent-size spool/index\n1073741824 spool/index",
      choices: [
        [
          "还可以写 4096 字节；整个卷容量是 1 GiB",
          "两次 du 都针对一个文件，没有查询卷的可用量或总量。",
        ],
        [
          "文件长度是 4096 字节；数据块已占 1 GiB",
          "这把默认磁盘占用与 --apparent-size 所选的逻辑长度对调了。",
        ],
        [
          "磁盘占用为 4096 字节；逻辑长度为 1 GiB",
          "两次都以字节报告。稀疏文件的空洞计入逻辑长度，不要求为整个范围分配数据块。",
        ],
        [
          "只是 -B1 改变了单位，换成同一单位两个数就会相等",
          "两次已经使用相同单位；差别在于测量占用还是逻辑长度。",
        ],
      ],
      answer: 2,
    },
    {
      id: "spool-rounded-percent",
      kind: "case",
      stem: "告警标题只保留了整数百分比。要区分“已全部用完”和“非常接近用完”，这行原始采样支持哪条记录？",
      evidence:
        "$ df -i /srv/desk/spool\nFilesystem  Inodes   IUsed  IFree IUse% Mounted on\n/dev/vdb1   200000  199998      2  100% /srv/desk/spool",
      choices: [
        [
          "按 100% 登记 IFree=0，忽略计数字段",
          "整数百分比丢失精度；总数减已用数仍为 2，与 IFree 相符。",
        ],
        [
          "采样时还报有 2 个空闲 inode，但余量已很小",
          "IFree 是所需的直接计数。不要把取整后的 100% 当成精确零，也不要把这个瞬时余量当成写入保证。",
        ],
        [
          "这 2 个是当前账号保证还能创建的文件数",
          "IFree 是文件系统计数，不是给该账号预留的配额；别的进程也可能分配它们。",
        ],
        [
          "只剩 2 个数据块，应把这行填在可用字节栏",
          "这是 df -i 的输出，这一列的单位是 inode 个数，不是块或字节。",
        ],
      ],
      answer: 1,
    },
  ],
  "linux/process-snapshot": [
    {
      id: "clock-interval-cpu",
      kind: "output",
      stem: "同一单线程进程的两次 ps 采样相隔 20 秒。要估计这 20 秒内它平均用了多少个核的 CPU 时间，应该怎么算？",
      evidence:
        "时刻      PID   TIME      %CPU\n08:10:00  4242  00:01:00  10.0\n08:10:20  4242  00:01:10  11.3",
      choices: [
        [
          "约 0.113 个核，直接取第二行的 %CPU",
          "ps 的 %CPU 基于进程生存期，不是只为这 20 秒计算的窗口利用率。",
        ],
        [
          "约 3.5 个核，用第二行的 70 秒除以 20 秒",
          "70 秒含窗口开始前已累计的 60 秒，分子与分母的时间范围不一致。",
        ],
        [
          "约 0.013 个核，用两个 %CPU 的差",
          "两个生存期平均值的百分点差不是区间 CPU 时间占比。",
        ],
        [
          "约 0.5 个核，用 TIME 增量 10 秒除以经过的 20 秒",
          "同一进程在该窗口累计约 10 个 CPU 秒；除以墙钟间隔得到平均用核数，不是某个瞬间的状态。",
        ],
      ],
      answer: 3,
    },
    {
      id: "clock-pid-reuse",
      kind: "case",
      stem: "同一主机、PID 命名空间和时区，时钟未调整。要不要把这两行接成一条进程 CPU 累计曲线？",
      evidence:
        "采样时刻  PID   COMM        LSTART                    TIME\n09:00     4242  desk-clock  Mon May 18 08:40:02 2026  00:00:37\n09:10     4242  desk-clock  Mon May 18 09:06:11 2026  00:00:03",
      choices: [
        [
          "不要；同名同 PID，但第二个实例的启动时刻晚于第一次采样",
          "后一个进程在 09:06 才启动，不可能是 09:00 那个活实例；应另起基线，而不是相减。",
        ],
        [
          "应该；减出来的负数表示该进程归还了 CPU 时间",
          "累计 CPU 时间不会因任务空闲而退回，负差值提醒先核实对象身份。",
        ],
        [
          "应该；COMM 相同足以证明是同一实例",
          "命令名可以由多次启动的进程共用，不能盖过明确不同的启动时间。",
        ],
        [
          "不要；第二行的 LSTART 表示最近一次被调度上 CPU 的时刻",
          "分开记录的结论对，但理由不对：LSTART 是进程启动时间，不是上一次调度时间。",
        ],
      ],
      answer: 0,
    },
    {
      id: "clock-thread-rows",
      kind: "output",
      stem: "交接同事按行数登记了三个服务进程。根据这份未截断的 ps 线程视图，应该怎么改？",
      evidence:
        "$ ps -L -p 4242 -o pid,lwp,nlwp,stat\n  PID   LWP NLWP STAT\n 4242  4242    3 Sl\n 4242  4251    3 Rl\n 4242  4252    3 Sl",
      choices: [
        [
          "三个进程，每个进程各有三个线程",
          "PID 列并没有三个不同的进程号；NLWP 是对同一进程重复显示的线程数。",
        ],
        [
          "一个父进程和两个子进程，LWP 就是各自的父 PID",
          "LWP 标识线程；这份表没有 PPID 列，不能据此建立父子进程关系。",
        ],
        [
          "一个进程、三个线程，采样时其中一个线程为 R",
          "-L 按线程列行；共同的 PID 对应一个进程，三个不同的 LWP 对应三个线程。R 表示运行中或可运行。",
        ],
        [
          "三个线程正在同时占用三个核，因为 NLWP 为 3",
          "线程数不是正在使用的核数，而且其中两行的状态是 S。",
        ],
      ],
      answer: 2,
    },
    {
      id: "clock-resident-field",
      kind: "command",
      stem: "报表里只有 desk-clock 的 VSZ。只想补一个能与虚拟地址空间大小区分的数：同一 PID 当前常驻物理内存的估计量（KiB），不要收集参数。选哪条？",
      choices: [
        ["ps -p 4242 -o pid,vsz", "仍然是虚拟内存大小，无法补出当前驻留量。"],
        [
          "ps -p 4242 -o pid,rss",
          "RSS 以 KiB 表示进程的常驻、未换出内存估计量。它可以含共享页，不是进程独占的字节数。",
        ],
        [
          "ps -p 4242 -o pid,pmem",
          "这里得到的是占物理内存的百分比，并非要求的 KiB 计数。",
        ],
        [
          "ps -p 4242 -o pid,maj_flt",
          "主缺页计数是事件次数，不是采样时仍驻留的内存大小。",
        ],
      ],
      answer: 1,
    },
  ],
  "network/dns-answer": [
    {
      id: "desk-cname-negative-target",
      kind: "output",
      stem: "本次合成区内有一个别名。结合 QUESTION、CNAME 和最终响应码，权威服务器否定的是哪个名字？",
      evidence:
        "status: NXDOMAIN; flags: qr aa; ANSWER: 1\nQUESTION: old.desk.test. IN A\nANSWER: old.desk.test. 60 IN CNAME shelf.desk.test.\nAUTHORITY: desk.test. 60 IN SOA ns.desk.test. hostmaster.desk.test. 8 60 60 300 60",
      choices: [
        [
          "old.desk.test. 不存在，所以答案中的 CNAME 无效",
          "答案已经给出了 old 这个名字上的别名记录；不能跳过别名链直接把 NXDOMAIN 归给 old。",
        ],
        [
          "shelf.desk.test. 存在，但没有 A 记录",
          "若只是目标缺少所问类型，应区分 NOERROR 的 NODATA；这里是 NXDOMAIN。",
        ],
        [
          "shelf.desk.test. 不存在；old.desk.test. 本身有 CNAME",
          "从问题名沿 CNAME 到目标名；此处 NXDOMAIN 落在链末，并不抹去前面的别名答案。",
        ],
        [
          "两个名字都有 A 记录，因为 ANSWER 为 1",
          "ANSWER 数的是回答区记录条数。这里唯一一条的类型是 CNAME，没有给出 IPv4 地址。",
        ],
      ],
      answer: 2,
    },
    {
      id: "desk-delegation-not-nodata",
      kind: "output",
      stem: "desk.test. 将 lab.desk.test. 委派给子区。本机父区服务器不递归。这份空回答应该归为哪一类？",
      evidence:
        "QUESTION: lamp.lab.desk.test. IN A\nstatus: NOERROR; flags: qr; ANSWER: 0; AUTHORITY: 1\nAUTHORITY: lab.desk.test. 300 IN NS ns.lab.desk.test.",
      choices: [
        [
          "转介：父区指出负责子区的名称服务器，尚未回答主机的 A 记录",
          "权威区段里的是委派点的 NS，且没有 aa 或否定用的 SOA；这不是对子区主机记录有无的定论。",
        ],
        [
          "权威 NODATA：父区确认 lamp 没有 IPv4 地址",
          "NOERROR 和零答案还不够；题中是对子区的转介，没有该主机所属区给出的否定答复。",
        ],
        [
          "权威 NXDOMAIN：lab.desk.test. 整个子区不存在",
          "响应码不是 NXDOMAIN，父区还给出了这个子区的委派记录。",
        ],
        [
          "已返回 lamp 的地址，只需把 ns.lab.desk.test. 填入 IPv4 栏",
          "NS 的值是名称服务器的名字，不是 lamp 的 A 记录，也不是 IPv4 地址。",
        ],
      ],
      answer: 0,
    },
    {
      id: "desk-negative-clock",
      kind: "output",
      stem: "纸上模拟普通缓存：按响应给出的否定 TTL 缓存，不提前淘汰、不续期、到期不使用旧数据。哪组解释与这两次记录一致？",
      evidence:
        "10:00:00 收到权威 NODATA：board.desk.test. IN AAAA\n          AUTHORITY: desk.test. 60 IN SOA ns.desk.test. hostmaster.desk.test. 9 30 15 300 60\n10:00:45 再查缓存中同名同类型的条目",
      choices: [
        [
          "余 60 秒；每次查询都会从头计算 TTL",
          "命中未到期条目不是从权威服务器刷新数据，寿命不会因一次读取而延长。",
        ],
        [
          "余 255 秒；用 SOA 中的 300 减去 45",
          "300 是 SOA 的 EXPIRE 字段，不是这次否定答复的缓存寿命。",
        ],
        [
          "余 15 秒；这段时间同名 A 记录也应视为不存在",
          "时间算对了，但 NODATA 是对特定记录类型的否定，不能替同名 A 查询作答。",
        ],
        [
          "余 15 秒；这个条目只回答此名的 AAAA 是否缺失",
          "权威答复给出的否定 TTL 是 60 秒，已过去 45 秒；NODATA 的缓存键还要区分类型和类。",
        ],
      ],
      answer: 3,
    },
    {
      id: "desk-answer-provenance",
      kind: "case",
      stem: "同名 A 的两张 dig 截图答案不同，问题区都已核对无误。要先排除“拿了另一个 DNS 监听端口的答复”，只须从已保存的完整输出补回哪一行？",
      evidence:
        "台账：本机权威 DNS 为 127.0.0.1:5300\n09:15  board.desk.test. A → 127.0.0.1\n09:16  board.desk.test. A → 127.0.0.2",
      choices: [
        [
          "两份输出中的 Query time",
          "耗时可以不同或相同，都不能标识哪一个地址和端口回答了查询。",
        ],
        [
          "两份输出中的 SERVER 地址及 #端口",
          "先比实际答复来源是否都为 127.0.0.1#5300；只有来源对齐后，答案变化才适合在同一监听点内解释。",
        ],
        [
          "两份输出中的 DNS 消息 id",
          "id 可用于配对查询与应答，但它不是服务器身份，相同端口的两次查询也可用不同 id。",
        ],
        [
          "两份回答中 A 记录的 TTL",
          "TTL 描述缓存寿命，不描述这份应答来自哪个监听端口。",
        ],
      ],
      answer: 1,
    },
  ],
  "network/http-tls": [
    {
      id: "board-head-size",
      kind: "case",
      stem: "验收要求“GET /report 的正文含今日批号”。两条都是保留校验的回环请求。若不再发请求，最少要从哪份归档里补什么？",
      evidence:
        "09:00  GET  /report → 200，正文存于当次回放\n09:01  HEAD /report → 200，Content-Length: 814",
      choices: [
        [
          "补 09:01 的空正文，登记报告为空",
          "HEAD 本来就不传响应正文，不能据此判断 GET 的内容为空。",
        ],
        [
          "只补 HEAD 的 Content-Length，814 就是今日批号",
          "这是长度字段，不编码正文中的业务批号。",
        ],
        [
          "补证书名称，只要匹配就能验收报告内容",
          "名称校验识别服务身份，不检查应用返回的报告新旧。",
        ],
        [
          "从 09:00 的 GET 回放中只摘出批号，与今日预期比对",
          "验收针对正文，只有这次存档的 GET 留下了正文；结论也只适用于该次响应，不必收集整份报告。",
        ],
      ],
      answer: 3,
    },
    {
      id: "board-expiry-boundary",
      kind: "output",
      stem: "同一客户端时钟已校准，两次直连使用相同 URL、CA、固定回环地址和同一张服务证书。哪项解释能同时符合两次采样？",
      evidence:
        "证书：名称 board.desk.test；notAfter 2026-05-18 12:00:00 UTC\n11:59:50 UTC  GET /ready → HTTP/1.1 200 OK\n12:00:10 UTC  GET /ready → curl: (60) SSL certificate problem: certificate has expired",
      choices: [
        [
          "后一次超过证书有效期，没有得到可登记的 HTTP 状态",
          "同一张证书的时间边界在两次采样之间；第一次的 200 不能移作第二次的响应。",
        ],
        [
          "后一次应记 HTTP 60，因为 curl 打印了 (60)",
          "括号内是 curl 错误码，报错发生在证书校验阶段，不是 HTTP 状态行。",
        ],
        [
          "应先查 /ready 的方法是否从 GET 改成了 HEAD",
          "两次方法都写明为 GET；HTTP 路径和方法不能解释这条证书有效期错误。",
        ],
        [
          "只要 CA 未变，第二次就不可能是证书问题",
          "受信任的证书链仍要通过有效期检查；信任签发者不会延长服务证书的寿命。",
        ],
      ],
      answer: 0,
    },
    {
      id: "board-redirect-scope",
      kind: "output",
      stem: "值班员称“报告已经迁移并可正常阅读”。根据这份完整的单次回放，交接单最多可以写到哪一步？",
      evidence:
        "回放：证书校验通过，GET /report，没有跟随跳转\nHTTP/1.1 302 Found\nLocation: /reports/current\nContent-Length: 0",
      choices: [
        [
          "新路径返回了 200，只是响应体被丢弃",
          "没有第二次请求；唯一读到的状态是旧路径的 302，不是新路径的状态。",
        ],
        [
          "新路径的报告是空文件，因为 Content-Length 为 0",
          "这个长度属于眼前的重定向响应，不属于目标路径的报告。",
        ],
        [
          "旧路径的 HTTPS 请求得到重定向；新路径的状态与正文均未验证",
          "Location 指出下一位置，不等于客户端已经取回它。要验收内容，应分别核对目标路径的 GET 回放。",
        ],
        [
          "服务名与证书不匹配，所以客户端没有收到任何 HTTP 响应",
          "回放明确记录校验通过，且已有 HTTP 状态行；这不是证书报错。",
        ],
      ],
      answer: 2,
    },
  ],
  "troubleshooting/oom-evidence": [
    {
      id: "oom-container-owner",
      kind: "output",
      stem: "告警规则按 Pod 名汇总，标题写“api 在 14:03 OOM”。同一 UID 的原始状态如下。哪句话可以直接入单？",
      evidence:
        "Pod ledger-4（两个普通容器），14:04 采样\nname     restartCount  state    lastState.terminated (reason, finishedAt)\napi      0             Running  —\nexport   1             Running  OOMKilled, 14:03:18",
      choices: [
        [
          "两个容器共享一个 Pod 名，所以它们都在 14:03 被 OOM 终止",
          "Pod 标签是告警的汇总键，终止原因却记录在具体容器名下。",
        ],
        [
          "OOMKilled 属于 export 的上一次实例，不是 api 的终止记录",
          "reason 和 finishedAt 同在 export 这一行。若要说明 api 受了何种业务影响，还缺它自己的请求证据。",
        ],
        [
          "两行都是 Running，可把 14:03 的 OOM 告警当成误报",
          "Running 描述采样时的当前状态，不会取消上一实例的终止记录。",
        ],
        [
          "api 的 restartCount=0，说明导出中断时 api 的每个请求都成功",
          "容器未重启和请求是否成功是两件事；同 Pod 内其他组件故障也可能影响业务。",
        ],
      ],
      answer: 1,
    },
    {
      id: "oom-overwritten-last",
      kind: "case",
      stem: "同一 Pod UID、同一容器名，状态采样连续且计数未重置。要判断 15:04 那次退出是否为 OOM，应该优先找哪段已归档的状态？",
      evidence:
        "15:00  restartCount=2，lastState.terminated.finishedAt=14:40\n期间仅两次退出：15:04、15:08；均随后重启\n15:10  restartCount=4，lastState.terminated={finishedAt:15:08, reason:Error}",
      choices: [
        [
          "取 15:10 的 reason=Error，同时填作两次退出的原因",
          "lastState 描述最近一次终止，不是这段时间所有退出的共同原因。",
        ],
        [
          "取 15:00 的 reason，因为这是离 15:04 最近的已列样本",
          "该样本早于故障，记录的 finishedAt 还是 14:40。",
        ],
        [
          "取 15:10 的 restartCount 减去 15:00 的值，当作 OOM 次数",
          "差值 2 是重启数，不是按 OOM 原因分类的计数。",
        ],
        [
          "找 15:04 重启后、15:08 退出前的该容器状态，核对 finishedAt 和 reason",
          "在这个窗口中，最近一次终止才对应 15:04。若无这种归档或其他当时的终止证据，就把原因留作未知。",
        ],
      ],
      answer: 3,
    },
    {
      id: "oom-request-vs-limit",
      kind: "output",
      stem: "有人在容器用量曲线上把 request 画成“必杀线”。按实例当时生效的规格和这两点读数，哪种标注准确？",
      evidence:
        "api：requests.memory=128Mi；limits.memory=512Mi\n16:00  用量 110 MiB，Running\n16:01  用量 190 MiB，Running；期间没有重启",
      choices: [
        [
          "第二点超过 request，但低于给出的 limit；这不是一次 OOM 终止证据",
          "request 用于调度等资源决策，不是容器触及便被杀的硬上限。两点之间的峰值也不能从端点读数还原。",
        ],
        [
          "第二点越过 128 MiB，应该补记一次 OOMKilled",
          "超过内存请求量本身不会生成该终止原因，记录也没有相应退出。",
        ],
        [
          "有效上限应标 640 MiB，即 request 加上 limit",
          "这两个字段用途不同，不是两块可相加的容量。",
        ],
        [
          "实际只允许使用 384 MiB，即 limit 减去已预留的 request",
          "请求量不是要从上限中扣除的保留区；实例给出的限制值为 512Mi。",
        ],
      ],
      answer: 0,
    },
    {
      id: "oom-evicted-object",
      kind: "case",
      stem: "事故单要分开填写“旧 Pod 为何离场”和“旧容器的终止原因”。旧 Pod 的留档只有以下部分，应怎样填才不混淆两者？",
      evidence:
        "Pod UID=paper-a  phase=Failed  reason=Evicted\nmessage: The node was low on resource: memory.\n旧容器的 terminated 字段未随这份工单保存；替代 Pod UID=paper-b 当前 Running。",
      choices: [
        [
          "Pod 与容器两栏都填 OOMKilled，因为消息里有 memory",
          "内存压力驱逐是 Pod 层的处置记录，不自动提供容器 terminated.reason。",
        ],
        [
          "两栏都填 Running，因为替代 Pod 已恢复",
          "新 UID 的当前状态不能改写旧对象的离场或终止原因。",
        ],
        [
          "旧 Pod 填节点内存压力驱逐；容器原因暂缺，若需要再查旧 UID 的容器终止留档",
          "Evicted 和消息足以描述 Pod 离场事件，但不能当成旧容器触及自身内存限额的证据。",
        ],
        [
          "旧 Pod 填正常完成；容器填应用自行退出",
          "phase=Failed 和 Evicted 不支持正常完成，材料中也没有应用主动退出的记录。",
        ],
      ],
      answer: 2,
    },
  ],
  "troubleshooting/gateway-status": [
    {
      id: "gateway-tied-paths",
      kind: "output",
      stem: "网关按标准 Ingress 路径语义处理，Host 已匹配，规则都已生效，无改写。两条请求应先去哪两个后端找对应日志？",
      evidence:
        "path=/            Prefix → home\npath=/notes       Prefix → shelf\npath=/notes       Exact  → index\n请求 A：GET /notes\n请求 B：GET /notes/day",
      choices: [
        [
          "A 和 B 都去 home，因为 / 能匹配二者",
          "根前缀确实匹配，但不是最长的匹配路径。",
        ],
        [
          "A 去 shelf，B 去 index",
          "这把精确匹配范围弄反了：/notes/day 不等于 /notes。",
        ],
        [
          "A 和 B 都去 shelf，因为前缀规则列在精确规则前",
          "在同长度路径均匹配时 Exact 优先，不能用列印顺序替代优先级。",
        ],
        [
          "A 去 index，B 去 shelf",
          "A 的最长匹配有两个，同长时取 Exact；B 不匹配 Exact，但匹配按路径段比较的 /notes 前缀。",
        ],
      ],
      answer: 3,
    },
    {
      id: "gateway-wildcard-depth",
      kind: "case",
      stem: "同一入口只配置了下面这条业务规则，另有默认后端。两个请求路径相同但状态不同；在检查发布版本之前，哪项最值得先标出来？",
      evidence:
        "host=*.desk.test   path=/notes (Exact) → shelf\n08:01  Host: blue.desk.test       GET /notes → 200\n08:02  Host: api.blue.desk.test   GET /notes → 404",
      choices: [
        [
          "第二个 Host 多一层，不匹配该通配规则；优先核对默认处理记录",
          "Ingress 的通配符只覆盖一个 DNS 标签。第二条不能因后缀相同就归给 shelf，最终响应来源还要看记录。",
        ],
        [
          "两个 Host 都匹配，因此第二条就是 shelf 的新版回归",
          "通配符不能跨多个标签；而且这里没有把第二次请求关联到具体版本。",
        ],
        [
          "两个 Host 都不匹配，因为请求头中没有字面上的星号",
          "星号是规则中的单标签通配符，blue.desk.test 正好满足此条件。",
        ],
        [
          "第二条不匹配是因为 Exact 不支持多级域名",
          "Exact 在这里限定的是 URL 路径而不是域名；两个 /notes 都满足路径条件。",
        ],
      ],
      answer: 0,
    },
    {
      id: "gateway-retry-columns",
      kind: "output",
      stem: "NGINX 同一请求只有一个上游组，允许重试；以下各上游列表按尝试先后顺序记录。给用户的结果和两次尝试分别是什么？",
      evidence:
        "request_id=p17  status=200\nupstream_addr=192.0.2.8:8080, 192.0.2.9:8080\nupstream_status=502, 200",
      choices: [
        [
          "用户先收到 502 又收到 200，应登记两条独立访问",
          "这是同一 request_id 的一条访问记录；上游尝试数不是客户端访问数。",
        ],
        [
          "用户收到 200；.8 的尝试记 502，.9 的尝试记 200",
          "按相同位置配对上游地址和状态；status 才是本次对客户端的最终状态。单凭 502 还不能确认 .8 的应用亲自返回了它。",
        ],
        [
          "用户收到 502；.9 的后台重试结果不影响这条记录",
          "客户端状态字段明确为 200，不能拿第一个 upstream_status 覆盖它。",
        ],
        [
          "用户收到 200；.8 的尝试记 200，.9 的尝试记 502",
          "最终状态读对了，但两个上游列表都按相同方向排列，不应倒序配对。",
        ],
      ],
      answer: 1,
    },
    {
      id: "gateway-correlated-404",
      kind: "case",
      stem: "工单只问“请求 n41 的 404 是否由选中的应用返回”。入口与应用使用相同的唯一请求号，无重试、缓存或错误页改写。已存的三条应用摘要中，哪条能回答？",
      evidence:
        "入口：11:02:10 id=n41 GET /notes/7 → 404，已选后端 shelf-b\n甲：11:02:10 shelf-a id=n40 GET /notes/7 → 404\n乙：11:02:10 shelf-b id=n42 GET /notes/7 → 200\n丙：11:02:10 shelf-b id=n41 GET /notes/7 → 404",
      choices: [
        [
          "甲，时间、路径与状态码都相同",
          "并发请求能在同一秒命中同一路径；甲的后端和请求号都不是入口选中的那一次。",
        ],
        [
          "乙，同一个后端在同一秒返回过 200，所以入口把 200 改成 404",
          "乙对应 n42，不是故障请求。另一条请求成功不能说明 n41 的响应被改写。",
        ],
        [
          "丙，后端与请求号都一致，且应用记录了该次 404",
          "丙把 n41 在 shelf-b 的处理结果与入口最终结果接上了；在题设条件下不必再扩大日志范围。",
        ],
        [
          "三条都不需要，只要入口选择了 shelf-b 就能证明它返回了 404",
          "选中后端不等于已从该应用收到 HTTP 响应；需要对应该次处理的证据。",
        ],
      ],
      answer: 2,
    },
    {
      id: "gateway-address-history",
      kind: "case",
      stem: "想按发布版本归类一条 502。网关存了当时选择的地址，盘点表却只有较晚的 IP 归属。哪份最小的只读留档能补上版本归属？",
      evidence:
        "17:20:08   请求 q8，所选上游 192.0.2.22:8080，最终 502\n17:24:00   盘点：192.0.2.22 当前属 shelf-new（版本 r8）\n滚动替换期间 Pod IP 可被重新分配，两个时钟已对齐。",
      choices: [
        [
          "覆盖 17:20:08 的该 IP 分配记录，含当时的 Pod UID 和版本",
          "需要确认请求发生时这个地址属于哪个实例，再按版本归类；即使归属确认，也不能单凭地址断言 502 的成因。",
        ],
        [
          "17:24 的 shelf-new 就绪状态，Ready 就把 502 记给 r8",
          "后来的就绪状态既不证明早先地址归属，也不解释历史请求结果。",
        ],
        [
          "整天按 /notes 路径汇总的 502 总数",
          "总数描述影响量，但丢失请求时刻和地址，不能确定这个上游对应哪个版本。",
        ],
        [
          "17:20 的期望副本数，达到期望就把请求记给新版",
          "副本数不含 IP 与实例的对应关系；滚动期间达到期望也可能新旧版本并存。",
        ],
      ],
      answer: 0,
    },
  ],
};
