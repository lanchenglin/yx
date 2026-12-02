# 运维学堂 · 课程手册

共 11 门大关、99 个小关、413 道单选题。每道都有四个选项及逐项解释。

本页从当前题库生成，可直接当成学习笔记。不需要登录学堂，也不用接触生产环境；小关题量随知识点深度变化，「练三题」不限制完整小关。章节末的链接用于核对文档和版本差异。

## 1. Linux：读懂一台主机

在纸上接手一台练习机：从找文件到核对服务日志，每次只回答现有证据能证明的事。路径、账号、服务和输出均为合成示例，不需要在真实主机执行。以 Bash、GNU coreutils、GNU grep 和 procps-ng 为准；日志关另需 systemd。默认以普通用户读取自己有权查看的信息。

### 1.1 找到交接单所在的目录

给定工作目录和一个符号链接，写出相对路径的起点，区分逻辑路径与物理路径，并选出能列出隐藏项的命令。

- 以 / 开头的是绝对路径；普通相对路径从进程的当前工作目录开始，不从正在阅读的文件所在目录开始。
- 符号链接可以给同一目录另一种拼法。pwd -P 显示解开路径中符号链接后的工作目录；ls 默认不列出名字以点开头的条目。

**练什么（3 题）：**
- 交接单名为 .handoff。要列出当前目录第一层的名字，包括隐藏项，但不显示 . 和 .. 两个特殊条目。未设置别名，选哪条？
- 两次 pwd 之间没有切换目录，/srv/desk/current 是目录符号链接。这两行输出该怎样记在交接单上？
- 终端工作目录是 /srv/desk；你刚读完 /srv/desk/docs/guide.txt，终端未切换目录。接着在终端读取 notes/day.txt，会从哪个绝对路径查找？假定相关目录均非链接。

参考：[Linux 手册：路径如何解析](https://man7.org/linux/man-pages/man7/path_resolution.7.html) · [GNU coreutils：pwd 的逻辑与物理模式](https://www.gnu.org/software/coreutils/manual/html_node/pwd-invocation.html) · [GNU coreutils：ls 如何选择目录项](https://www.gnu.org/software/coreutils/manual/html_node/Which-files-are-listed.html)

### 1.2 从交接记录中提取服务名

在固定的三字段记录中先筛行、再取列；能预测管道输出，并区分“没有匹配”和命令报错。

- grep 筛整行，cut 从每行中取字段，| 把左边的标准输出交给右边的标准输入。本关文件为普通文本，字段用冒号隔开，无引号、转义或内嵌冒号。
- grep 中 ^ 锚定行首；无匹配和读文件失败不是同一件事。Bash 默认报告管道最右端命令的状态，不能凭它倒推 grep 是否匹配。

**练什么（3 题）：**
- shift.txt 每行依次为“级别:服务名:说明”。只输出级别恰为 WARN 的服务名，说明中也可能出现 WARN。选哪条？
- 下方是新一批记录。执行给出的管道，标准输出是什么？选项中的“空行”指一个没有字符的输出行。
- 交接人怀疑“没输出就是命令坏了”。他把 grep 单独运行，下一条命令立即查看其状态。如何解释这次结果？

参考：[GNU grep：行首与行尾锚点](https://www.gnu.org/software/grep/manual/html_node/Anchoring.html) · [GNU coreutils：cut 字段与分隔符](https://www.gnu.org/software/coreutils/manual/html_node/cut-invocation.html) · [GNU grep：退出状态](https://www.gnu.org/software/grep/manual/html_node/Exit-Status.html) · [GNU Bash：管道及其退出状态](https://www.gnu.org/software/bash/manual/html_node/Pipelines.html)

### 1.3 判断值班账号能否读取文件

从当前进程的组身份和 ls 模式位中选出实际适用的一组权限，区分目录的列名权限与按名查找权限。

- id 不带账号参数时看的是当前进程身份。文件的所有者、所属组、其他人三组模式位按身份选一组使用，不是把三组相加。
- 目录 r 允许列名字，目录 x 允许按已知名字查找。以下假定普通账号、无 ACL、额外能力或强制访问控制，祖先目录可通过；真实机器不能单凭九个模式位排除其他限制。

**练什么（3 题）：**
- 要把当前终端实际具有的组（包括附加组）全部按组名抄入交接单。假定组 ID 均有名称，应选哪条？
- 该文件在可查找的目录中。按本关假设，当前会话读写此文件时使用哪组权限？
- reader 不是所有者，是 desk 组成员，知道完整文件名。目录交接如下；已确认 log.txt 是普通文件、不是链接。哪项预测正确？

参考：[GNU coreutils：id 读取进程身份](https://www.gnu.org/software/coreutils/manual/html_node/id-invocation.html) · [GNU coreutils：权限位的结构](https://www.gnu.org/software/coreutils/manual/html_node/Mode-Structure.html) · [Linux 手册：目录查找与权限检查](https://man7.org/linux/man-pages/man7/path_resolution.7.html)

### 1.4 核对值班进程的一张快照

针对已知 PID 选择 ps 的输出字段，区分父进程、经过时间与 CPU 时间，并说明一次睡眠状态采样的局限。

- procps-ng 的 ps -p 按 PID 选择，-o 指定列。PID 是进程编号，PPID 是父进程编号；已退出进程的 PID 以后可以被重用。
- ETIME 是自启动以来经过的时间，TIME 是累计 CPU 时间。ps 只读当前可见的进程快照；容器的 PID 命名空间与 /proc 权限都可能影响所见。

**练什么（7 题）：**
- 交接单已给出自己启动的练习进程 PID 4242。只取该进程的 PID、父 PID、状态与命令名，不收集完整参数。选哪条？
- 当班记录需要同时填写“已运行多久”和“用过多少 CPU 时间”。这两个量分别是多少？
- 练习时钟大部分时间等下一次计时事件。一次采样如下，哪句话适合写入交接记录？
- 同一单线程进程的两次 ps 采样相隔 20 秒。要估计这 20 秒内它平均用了多少个核的 CPU 时间，应该怎么算？
- 同一主机、PID 命名空间和时区，时钟未调整。要不要把这两行接成一条进程 CPU 累计曲线？
- 交接同事按行数登记了三个服务进程。根据这份未截断的 ps 线程视图，应该怎么改？
- 报表里只有 desk-clock 的 VSZ。只想补一个能与虚拟地址空间大小区分的数：同一 PID 当前常驻物理内存的估计量（KiB），不要收集参数。选哪条？

参考：[procps-ng 手册：ps 的选择条件、状态码与字段](https://man7.org/linux/man-pages/man1/ps.1.html)

### 1.5 分清空间不足与 inode 不足

按路径锁定对应文件系统，比较可用块与可用 inode，并说明 df 和 du 为什么不能相互替代。

- df 路径 查询容纳该路径的文件系统，不是只统计该目录。df -h 看数据空间，df -i 看 inode：在 ext4 上，新建一个普通文件既需要 inode，也可能需要数据块。
- du -sh 汇总指定目录树中可访问条目的磁盘用量。它不报告文件系统的可用量；权限、挂载边界和已删除但仍打开的文件都可能影响与 df 的比较。

**练什么（8 题）：**
- 练习应用的工作目录是 /srv/desk/spool，可能是单独挂载。要直接看容纳它的文件系统还有多少个可用 inode，应读哪条命令的输出？
- 普通用户在这个 ext4 文件系统新建空文件时收到 No space left on device。对照两次采样，哪种耗尽有直接证据？
- 换一台练习机：df 报告 /srv/desk 所在文件系统已用 8G；du -sh /srv/desk/today 报告 120M，没有读错提示。队友说数字应该相等。哪项解释最稳妥？
- 值班表来自同一 ext4 卷，期间没有重挂载。只凭这两行，可以量化的是哪项变化？
- 已知 inode 紧张。练习卷 /srv/desk/spool 很小且可读，下面另挂了一个归档卷。要按直接子目录汇总本卷占用的 inode 数，不列单个文件，哪条最合适？
- 同一 ext4 卷上的这两个名字是普通文件的硬链接。交接单只统计它们实际占用的数据空间，不计目录本身；为什么不能直接把两次输出相加？
- 这是普通 ext4 上一个已知的稀疏文件，采样间未变动。有人把第二个数字当成卷已消耗的空间。应怎样标注两列？
- 告警标题只保留了整数百分比。要区分“已全部用完”和“非常接近用完”，这行原始采样支持哪条记录？

参考：[GNU coreutils：df 的目标文件系统与 inode 模式](https://www.gnu.org/software/coreutils/manual/html_node/df-invocation.html) · [GNU coreutils：du 汇总文件空间用量](https://www.gnu.org/software/coreutils/manual/html_node/du-invocation.html)

### 1.6 把服务状态与本次启动的日志对齐

对已知 systemd 系统单元区分当前状态、限定范围的历史记录和业务健康；为空结果写出不越界的结论。

- systemctl is-active 查管理器此刻看到的活动状态，不等于业务探活。journalctl -u 按单元筛选，-b 限本次系统启动，-n 限最后若干条。
- 本关使用采用 systemd 的发行版和系统服务，不是用户单元。普通账号能看到的日志取决于授权；日志也可能只存在内存中或已轮换。

**练什么（3 题）：**
- 交接单只要本次系统启动内、与 desk-clock.service 有关、当前账号可见的最后 20 条日志，不进入翻页器。选哪条？
- 对同一个合成单元得到下面的状态。哪项交接记录没有把这两种状态混为一谈？
- 新值班员只有普通账号。她执行下列只读查询，准备写一句结论。哪句能由当前结果支持？

参考：[systemd：systemctl 的 is-active 与 is-enabled](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html) · [systemd：journalctl 的启动、单元、条数和权限范围](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html)

## 2. 网络：沿着一次本机请求查证

值班单只涉及一台隔离的 Linux 练习机。接口、域名、端口、证书和回显都是纸面样例，不连接真实服务。假定使用 iproute2、ISC BIND 9 的 dig 和支持 TLS 的 curl；不同发行版可能要另装这些工具。除非特别注明，观察者是普通用户，命令与服务处在同一网络命名空间。

### 2.1 核对网卡上实际配置的地址

按已知接口与地址族读取地址，能从前缀长度算出所属网段，并指出接口状态不能替代应用检查。

- ip link 看接口本身，ip address 看配置在接口上的地址；-4、-6 分别限定 IPv4、IPv6。一张接口可以有多个地址，也可以没有某个地址族的地址。
- IPv4 前缀 /n 表示前 n 位是网络位。接口标志 UP 表示管理上已启用，不是“某个网页可用”；scope host 的回环地址只在本机范围内使用。

**练什么（3 题）：**
- 交接表要求核对已知虚拟接口 desk0 的 IPv4 地址和前缀长度，不要混入其他接口或 IPv6 地址。选哪条只读命令？
- 卡片上要分开填写“接口地址”和“所属 IPv4 网段”。按这段合成输出，应填哪一对？
- 队友只附了回环接口的两行，想直接给本机看板标记“健康”。哪句话可以留下？

参考：[iproute2：ip-address 的地址族、前缀与作用域](https://man7.org/linux/man-pages/man8/ip-address.8.html) · [iproute2：ip-link 的接口状态与 show](https://man7.org/linux/man-pages/man8/ip-link.8.html) · [iproute2：ip 的地址族与输出选项](https://man7.org/linux/man-pages/man8/ip.8.html)

### 2.2 问内核一个地址该往哪里走

针对已知本机地址读取一次路由决策，区分本地投递、直连前缀和默认路由，不把路由结果误作连通测试。

- ip route show 列出表项，ip route get 让内核对给定目的地址做一次查路，不发送测试包。local 类型的目的地址由本机接收。
- 在同一路由表内，匹配目的地址的更长前缀优先于较短前缀；default 即 /0。多路由表、策略规则或不同命名空间会改变实际选择，不能只看一张表就下全局结论。

**练什么（3 题）：**
- 本机接口配置了 192.0.2.46。要问“本命名空间的内核此刻如何投递发给这个确切地址的包”，且不发包。哪条直接给出这次查路决策？
- 看到 dev lo 而不是配置该地址的 desk0，是否抄错了？按输出选解释。
- 只做纸面选路，不对目标发包。假定规则已选下列主表、无其他匹配项或本地地址例外。对于网段内的 192.0.2.50，要抄哪一条及其理由？

参考：[iproute2：ip-route 的表、路由类型与 get](https://man7.org/linux/man-pages/man8/ip-route.8.html)

### 2.3 区分 DNS 空答案和名字不存在

向题设的本机权威 DNS 明确指定端口、名字和记录类型，并用状态码、答案数与权威区段解释一次空答案。

- 本关只读一份合成本地权威区台账：DNS 服务在 127.0.0.1:5300，仅提供 desk.test. 区，不递归、不转发。dig 的 @ 地址指服务器，-p 指端口，末尾的点表示绝对域名。
- A 查 IPv4，AAAA 查 IPv6。+short 隐去响应头。看完整权威答复：NXDOMAIN 表示名字不存在；若无别名，NOERROR、零答案并带区的 SOA，表示该名字没有所问类型的记录。超时则根本没收到答复。

**练什么（7 题）：**
- 已知本机权威 DNS 的地址和端口。要查询 board.desk.test. 的 IPv4 记录，保留默认的完整响应头和各区段。下面命令均忽略个人 dig 配置，选哪条？
- 本机关联区不设别名。同一时间查 A 得到 127.0.0.1，查 AAAA 得到以下节选。哪种记录最准确？
- 同一时刻，本机程序使用 glibc 的主机名解析。简化配置如下，程序得到 127.0.0.2，但显式问本机权威 DNS 得 127.0.0.1。不改配置，怎样解释？
- 本次合成区内有一个别名。结合 QUESTION、CNAME 和最终响应码，权威服务器否定的是哪个名字？
- desk.test. 将 lab.desk.test. 委派给子区。本机父区服务器不递归。这份空回答应该归为哪一类？
- 纸上模拟普通缓存：按响应给出的否定 TTL 缓存，不提前淘汰、不续期、到期不使用旧数据。哪组解释与这两次记录一致？
- 同名 A 的两张 dig 截图答案不同，问题区都已核对无误。要先排除“拿了另一个 DNS 监听端口的答复”，只须从已保存的完整输出补回哪一行？

参考：[ISC BIND 9：dig 查询参数与输出选项](https://bind9.readthedocs.io/en/stable/manpages.html#dig-dns-lookup-utility) · [IETF RFC 2308 §2.2：如何辨认 NODATA](https://datatracker.ietf.org/doc/html/rfc2308#section-2.2) · [Linux 手册：glibc 的 hosts 名称服务顺序](https://man7.org/linux/man-pages/man5/nsswitch.conf.5.html)

### 2.4 确认看板监听在哪个本地地址

只查看台账所列的本机 TCP 端口，区分本地与对端列，并说明普通用户缺少进程信息时仍能判断什么。

- ss 读取本命名空间的套接字表，不会向端口发请求。-l 只看监听，-t 选 TCP，-n 用数字端口，-4 或 -6 限定地址族。
- LISTEN 表中 Local Address:Port 才是绑定端；Peer 列的通配符不代表对外监听。-p 尝试补充进程信息，普通账号对别的进程可能看不全。

**练什么（3 题）：**
- 台账只有本机 IPv4 TCP 端口 8443。要专看这个本地端口的监听套接字、按数字显示，不探测其他目标。选哪条？
- 台账需要抄“这一行绑定的位置”，没有要求推断其他套接字。应抄哪条结论？
- 普通值班账号使用 -p。截取的行如下，进程列为空。此时交接记录应怎样写？

参考：[iproute2：ss 的监听选项与 sport 过滤](https://man7.org/linux/man-pages/man8/ss.8.html) · [Linux 手册：IPv4 的通配与回环地址](https://man7.org/linux/man-pages/man7/ip.7.html) · [Linux 手册：读取进程文件描述符的权限限制](https://man7.org/linux/man-pages/man5/proc_pid_fd.5.html)

### 2.5 区分证书校验与 HTTP 方法响应

在给定的回环 HTTPS 服务上保留 URL 名称与证书校验，区分名称不匹配、HTTP 方法不支持和资源不存在。

- 本关只有已知合成服务 board.desk.test:8443，地址固定为 127.0.0.1。题设提供只读练习 CA 文件；curl -q 放在首位以忽略个人配置，--noproxy 保证请求不经代理。
- TLS 先验证信任链和 URL 中的名称，成功后才交换 HTTP 请求/响应。curl -I 发的是 HEAD，不是获取正文的 GET；HTTP 状态行不等于响应正文。

**练什么（6 题）：**
- 模板保留原 URL，只缺“本次解析用 127.0.0.1，不向 DNS 查询”这个参数。哪一项能单独补足它，同时继续按 board.desk.test 校验证书？
- 沿用固定回环地址、正确 CA 和原 URL 名的模板，-I 返回以下响应。若要填交接单，哪句话最准确？
- 另一份练习快照已确认 CA 链和有效期正确，证书的名称列表只含 board.desk.test。有人把 URL 改成回环 IP 才遇到下列报错。应优先更正什么？
- 验收要求“GET /report 的正文含今日批号”。两条都是保留校验的回环请求。若不再发请求，最少要从哪份归档里补什么？
- 同一客户端时钟已校准，两次直连使用相同 URL、CA、固定回环地址和同一张服务证书。哪项解释能同时符合两次采样？
- 值班员称“报告已经迁移并可正常阅读”。根据这份完整的单次回放，交接单最多可以写到哪一步？

参考：[curl：--resolve 指定主机与端口的地址](https://curl.se/docs/manpage.html#--resolve) · [curl：--head 与 HTTP HEAD](https://curl.se/docs/manpage.html#--head) · [curl：证书的名称、信任链与自定义 CA](https://curl.se/docs/sslcerts.html) · [IETF RFC 9110 §15.5.6：405 与 Allow](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.6)

### 2.6 把分层证据写成一条交接结论

对齐时间、目标、地址族与请求方法，找出证据链上尚未验证的一层，并为 503 记录已知事实而不猜根因。

- 交接时把“解析成什么地址、向哪一族的哪个端口连接、是否通过 TLS、哪种方法访问哪个路径、收到什么状态”分开记录。一层有证据，不能替另一层作答。
- 本关沿用同一台合成机器上的权威 DNS 和回环看板；不同题是独立快照。使用 --resolve 的请求固定地址，特意不经过 DNS，不能拿它验证名字解析。

**练什么（3 题）：**
- 同一分钟的交接单显示：客户端此次只选 ::1:8443，没有回退到 IPv4。队友只贴了下方监听证据。若仅补最直接缺的套接字证据，选哪项？
- 交接单已有下列一次成功请求。现在只缺“练习机的权威 DNS 在 127.0.0.1:5300 给该名什么 IPv4 答案”的证据，不改任何配置。补哪条？
- 台账要求 GET /ready 返回 200 才算就绪。两条均为同一分钟、直连同一回环进程、使用正确服务名并通过证书校验的请求。交接单该写哪一句？

参考：[iproute2：ss 的地址族与监听过滤](https://man7.org/linux/man-pages/man8/ss.8.html) · [ISC BIND 9：dig 指定 DNS 与查询类型](https://bind9.readthedocs.io/en/stable/manpages.html#dig-dns-lookup-utility) · [curl：--resolve 的作用范围](https://curl.se/docs/manpage.html#--resolve) · [IETF RFC 9110 §15.6.4：503 的协议含义](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.6.4)

## 3. Docker：读懂一台主机上的应用

交接一台隔离的 Linux 练习机：Docker CLI 已指向本机引擎，你获准只读查看本机的练习容器、镜像、卷、网络及脱敏日志。最后一关另有已选定的 Compose v2 项目。以下都是纸上诊断，输出均为模拟节选，不连接引擎。

### 3.1 分清退出的容器和留下的镜像

用 ps 回答“实例是什么状态”，用 images 回答“本机有什么镜像”，不把标签数当作实例数。

- 容器是从镜像创建的实例。docker ps 默认只列运行中的容器；加 --all 才把已经退出的实例也纳入范围。
- 镜像的仓库名和标签是引用。同一个 IMAGE ID 可以有多个标签；镜像列表不记录容器是否正在运行。

**练什么（3 题）：**
- 值班记录只要本机当前状态为 exited 的容器，既不要运行中的实例，也不要镜像。哪条命令直接给出这个集合？
- 这两行能支持哪条交接记录？
- 同事说“镜像还在，报表任务肯定还在跑”。按这次盘点，哪条回复最准确？

参考：[Docker：容器列表及状态过滤](https://docs.docker.com/reference/cli/docker/container/ls/) · [Docker：本地镜像、仓库与标签](https://docs.docker.com/reference/cli/docker/image/ls/)

### 3.2 从容器详情还原运行配置

定位容器的镜像引用、挂载目标和已发布端口，读出每个值属于容器侧还是主机侧。

- inspect 返回结构化详情。用 --format 只取工单需要的字段，例如 .Config.Image；不需要抄录整份配置。
- 挂载的 Destination 是容器内路径；端口映射的键是容器端口/协议，HostIp 和 HostPort 才是主机侧绑定。

**练什么（3 题）：**
- 只取容器 ledger-api 创建时配置的镜像引用（例如 ledger-api:v2），不要镜像 ID、状态或端口。选哪条？
- 从 ledger-api 的这项挂载记录，能确定什么？
- 工单只问“这条 TCP 发布配置两端分别是什么”，不要求探测连通性。怎样填？

参考：[Docker：inspect 的字段与格式模板](https://docs.docker.com/reference/cli/docker/inspect/) · [Docker：用 Mounts 核对卷挂载](https://docs.docker.com/engine/storage/volumes/) · [Docker：端口发布与地址绑定](https://docs.docker.com/engine/network/port-publishing/)

### 3.3 截取交接所需的容器日志

区分一次性尾部快照和持续跟随，避免把少量应用日志当作完整健康证明。

- 本关 ledger-api 正在运行，应用把脱敏日志写到标准输出和标准错误，当前日志驱动支持 docker logs。--tail 的单位是行，不是秒。
- --follow（-f）会继续等新输出。它和 --tail 可以组合：后者控制开始时带多少历史行。

**练什么（6 题）：**
- 只取 ledger-api 现有日志的最后至多 20 行，读完立即返回。哪条命令符合？
- 交接时，哪条结论恰好落在这份证据的范围内？
- 同事已读过历史日志，接下来只想从订阅时起观察 ledger-api 的新输出，不先补任何旧行。选哪条？
- 昨天的告警窗口为 5 月 6 日 16:10 至 16:12（UTC+08:00）。两班人要在不同时刻重读同一窗口，打印 Docker 时间戳，不截尾、不跟随。哪条符合？
- 按 09:00 至 09:01 UTC 筛日志，为什么结果里会出现 event_at 早于 09:00 的这一行？
- 交接写着“这段时间只有一次拒收”。请核实窗口内所有已保留的拒收日志行，不扩大时段。下一步选哪项？

参考：[Docker：logs 的 tail、follow 和时间参数](https://docs.docker.com/reference/cli/docker/container/logs/)

### 3.4 区分当下用量和配置上限

给指定容器取一次资源样本，用正确的单位解释内存用量，不用单点快照推断历史峰值。

- stats 默认持续刷新；--no-stream 只取一份样本。MEM USAGE / LIMIT 分别是显示的用量和可用上限，右值本身不能证明容器显式配置过限制。
- 内存硬上限是配置，不等于已经分配的内存。CPU 百分比、内存占比、网络和块设备 I/O 也是不同的量。

**练什么（3 题）：**
- ledger-api 正在运行。只为它采集一份含 CPU 和内存用量的样本，不保持刷新。选哪条？
- 哪条记录正确解释这一次采样？
- 同事把 inspect 的数值记为“进程实际占了 256 MiB”。根据这两条记录，应该怎样更正？

参考：[Docker：stats 输出列与单次采样](https://docs.docker.com/reference/cli/docker/container/stats/) · [Docker：容器运行时资源约束](https://docs.docker.com/engine/containers/resource_constraints/) · [Docker：用 inspect 取指定字段](https://docs.docker.com/reference/cli/docker/inspect/)

### 3.5 核对两个容器共享了什么

分别从命名卷、网络成员和容器挂载取证，区分共享存储与共享网络。

- volume inspect 显示卷本身的驱动和挂载点。要知道哪个容器把卷挂在哪里，读该容器的 Mounts，而不是把主机挂载点当作容器内路径。
- 用户自定义 bridge 网络支持同网容器按名称解析。网络成员关系不能代替应用连通性检查，也不代表两个容器共享磁盘。

**练什么（3 题）：**
- 已知卷名 ledger-data，交接表只缺“卷驱动”。哪条命令只返回这个卷的驱动名？
- 工单只允许依据当前快照。哪条判断成立？
- 交接说“API 和 worker 同网，所以看到的报表文件相同”。两者都是本机 Linux 容器；下列哪份额外证据能确认它们把同一个命名卷的根挂到了报表目录？

参考：[Docker：查看指定卷](https://docs.docker.com/reference/cli/docker/volume/inspect/) · [Docker：查看指定网络](https://docs.docker.com/reference/cli/docker/network/inspect/) · [Docker：用户自定义 bridge 网络](https://docs.docker.com/engine/network/drivers/bridge/) · [Docker：卷和容器挂载的关系](https://docs.docker.com/engine/storage/volumes/)

### 3.6 按 Compose 服务交接实例与日志

把 Compose v2 项目的服务定义、当前实例和分服务日志对上号。

- 本关位于受权的 ledger 项目目录，Compose v2 已选中正确的项目和文件，无额外 profile。服务名来自配置；同一服务可以有零个或多个容器。
- compose ps 的 SERVICE 是定义名，NAME 是实例名。compose logs 接受服务名，--tail 的行数按该服务的每个容器计算。

**练什么（3 题）：**
- 交接需要配置中定义的所有服务名，每行一个；某服务尚无容器也要列出。哪条命令合适？
- 仅根据这次项目状态，哪条交接说明是准确的？
- api 服务有两个运行实例，worker 也在产生日志。只要每个 api 实例最后至多 5 行，取完即返回。如何读？

参考：[Docker Compose：config --services](https://docs.docker.com/reference/cli/docker/compose/config/) · [Docker Compose：ps 的实例与服务列](https://docs.docker.com/reference/cli/docker/compose/ps/) · [Docker Compose：按服务取日志](https://docs.docker.com/reference/cli/docker/compose/logs/)

### 3.7 导出容器已退出，校样文件也消失了吗？

从一次性导出任务的记录中，区分进程退出、容器可写层大小、命名卷是否存在和文件是否交付。

- 这是隔离开发机的模拟交接。proof-export 已退出，容器对象仍在；工单只允许读引擎元数据，不启动任务，也不打开卷里的文件。
- 先用容器 Mounts 找到输出目录对应的卷，再按卷名核对卷对象。命名卷的生命周期独立于容器进程；容器退出不会使卷跟着消失。
- SizeRw 只计容器可写层，不计挂载卷。确认某个文件交付，需要对应批次的交付回执或受权的文件核验记录，不能用退出码或卷的存在代替。

**练什么（6 题）：**
- 校样批次 P24 的挂载记录已经找到。现在只差一项：在同一引擎中按确切的卷名查这个卷是否仍存在，只打印卷名。该读哪一项？
- 输出目录就是命名卷的挂载点。有人看到 512 就把“本批文件总量”填为 512 字节。哪条更正有依据？
- 你只能根据现有回执写交班结论，不能重跑任务。哪一条既保留了有用线索，又没有替 P24 签收？
- 交班单把卷名留空了。同事按容器名猜卷名，得到下面的错误。要先查明 /out 究竟是什么类型的挂载、若为卷又叫什么，只读哪一项？
- 导出器按下面两个绝对路径写文件，路径中没有符号链接。若两次写入都成功，两份文件分别会落在哪个卷？
- 核验员先前在输出卷里见到了一张样张。你只能读下面的记录。“导出器本次生成了样张”还有什么解释没有排除？

参考：[Docker：卷的生命周期与挂载](https://docs.docker.com/engine/storage/volumes/) · [Docker inspect：SizeRw 和格式化查询](https://docs.docker.com/reference/cli/docker/inspect/) · [Docker volume inspect：按名读取卷对象](https://docs.docker.com/reference/cli/docker/volume/inspect/)

### 3.8 配置改成 v4，为什么预览还是 v3？

分别读取 Compose 配置与已创建容器所用镜像，并识别“重启旧容器”和“采用新配置”的差别。

- 独立模拟：Compose v2 的本机端点、项目 proof 和配置文件已核对。web 只有一个运行实例。本关只读已脱敏的配置与交班记录。
- config --images 报告配置解析出的镜像引用；compose images web 查看已创建的 web 容器使用的镜像。回答“配置拟用什么”和“现在用了什么”要分别取证。
- docker restart 是有中断的写操作，重启原容器，不按修改后的 Compose 文件重建。采用新镜像需另走获批的发布流程；比较引用本身不证明镜像内容不同。

**练什么（3 题）：**
- 同事已经查过配置。还需要一张只针对本项目 web 服务、由它已创建的容器生成的镜像表，不要本机其他镜像。哪条合适？
- 这份快照足以让交接单确认哪项差异？
- 另一份记录里，维护者已在批准的窗口对 proof-web-1 完成了一次普通容器重启；容器 ID 未变。工单要确认 v4 已发布，你没有进一步变更权限。怎么填？

参考：[Docker Compose：列配置中的镜像引用](https://docs.docker.com/reference/cli/docker/compose/config/) · [Docker Compose：列已创建容器使用的镜像](https://docs.docker.com/reference/cli/docker/compose/images/) · [Docker：restart 重启现有容器](https://docs.docker.com/reference/cli/docker/container/restart/)

## 4. Kubernetes：用 kubectl 交接应用现场

日常交接使用虚构 local-lab 集群的 training context、orders 命名空间，只读查看本课的应用对象。发布专项另用 training 命名空间和 catalog-api Deployment，明确区分只读、服务端预演和需审批的写入。各关场景独立，学堂不连接集群或执行命令。

### 4.1 先确认这次查询会落在哪里

区分当前 context 的名称、它所引用的集群和默认命名空间，用一次性参数限定查询目标。

- context 是本地 kubeconfig 中一组访问设置（集群、用户、默认命名空间）的名字，不等于集群名，也不代表得到了授权。
- --context 和 --namespace 只限定本次调用；查询同名对象时，先确认两者，不必切换或改写默认配置。

**练什么（3 题）：**
- 接手终端后的第一步是核对本地设置。只要输出当前选中的 context 名称，不发集群请求。哪条命令直接给出它？
- 核对 training 的这一行，哪条记录与字段一致？
- 工单要求命令自身明确写出 training 和 orders，且只返回名为 cart 的 Service，不列其他对象。选哪条？

参考：[Kubernetes：kubeconfig 与 context](https://kubernetes.io/docs/concepts/configuration/organize-cluster-access-kubeconfig/) · [kubectl config current-context：读取当前名称](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_current-context/) · [kubectl config get-contexts：查看指定配置项](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_config/kubectl_config_get-contexts/) · [kubectl get：对象名与作用域参数](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 4.2 解释 Pod 在运行却未就绪的原因

串起 Pod 状态、就绪条件与近期事件，分清就绪探针失败和容器重启。

- get pod 的 STATUS 和 READY 回答不同问题。进程可以运行着，却因就绪检查不通过而不能接收正常服务流量。
- describe 给出对象状态、条件与相关事件；events 可以限定到单个对象、事件类型。事件是某个时刻的观察，不是永久历史。

**练什么（3 题）：**
- 只取 orders 中 cart-7 这个 Pod 的近期 Warning 事件，不混入 Normal 事件或别的对象。选哪条？
- 本关 cart-7 只有一个容器。哪句话最适合记入交接？
- 十分钟后，同一 UID 的 cart-7 显示 READY 1/1、Ready=True。事件列表仍有十分钟前的 Warning，但没有更新的告警。如何解释？

参考：[kubectl events：限定对象和事件类型](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_events/) · [Kubernetes：Pod 生命周期与条件](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes：就绪、存活和启动探针](https://kubernetes.io/docs/concepts/workloads/pods/probes/) · [Kubernetes：用 describe 排查运行中的 Pod](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/)

### 4.3 找到重启前那一个容器的日志

明确日志所属的 Pod、容器和实例，区分当前实例、前一实例以及同 Pod 的其他容器。

- 本关 cart-7 有 api 和 metrics 两个容器。kubectl logs 的 -c 是容器名；同一个 Pod 中的两个容器不共享一条日志流。
- --previous 取该 Pod 中所选容器的前一已终止实例（若仍可用），不是任意历史版本，也不是上一个同名 Pod 的日志。

**练什么（6 题）：**
- 要读 cart-7 中当前 api 实例的最后至多 15 行，不读 metrics，也不持续等待。选哪条？
- 根据容器级状态，哪条时间线成立？
- 当前 api 的日志只有启动成功。工单关心同一 Pod 中 api 最近一次退出前的末尾 30 行，已确认前一实例日志可用。下一步读什么？
- orders/cart-7 只有 api 和 metrics 两个容器。要一次读取它们当前实例各自末尾至多两行，每行标出来源 Pod 和容器，不再等待。哪条命令符合？
- 同一 Pod UID、同一 api 容器名，两次交接之间又重启了一次。到 09:06 再查 --previous，还能直接拿到 09:00 那轮结束前的日志吗？
- 早班确认 api 重启过，晚班却读不到前一实例。先排除“同名 Pod 已经换了一个”这一种解释；哪条只读查询能与早班记录直接比对？

参考：[kubectl logs：容器、前一实例和尾部行数](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/) · [Kubernetes：Pod 身份与容器重启](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [kubectl get：按名查询、自定义列与 JSONPath](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 4.4 跟进一次应用滚动更新

以应用维护者的视角读取 Deployment 滚动状态、核对 ReplicaSet 归属，并区分已更新和已就绪的副本。

- Deployment 的 Pod 模板发生变化时会通过 ReplicaSet 交接副本。滚动期间新旧 ReplicaSet 可以同时存在；对象名相似不能代替所有者引用。
- UP-TO-DATE 表示使用当前期望模板的副本数，不等于可用数；rollout status 是观察命令，默认等待，--watch=false 只报告当下进度。

**练什么（6 题）：**
- 发布人只要 orders/cart 这个 Deployment 的当前滚动进度消息，不等到发布结束，也不改配置。选哪条？
- cart 期望 3 个副本。仅根据这行摘要，哪条发布记录可信？
- 同空间的几个工作负载都有 app=cart 标签。怎样根据摘录确认 cart-p8 归哪个 Deployment 管，而不把标签相同当作所有权？
- 发布单要验收刚改的模板。交班员见副本计数全是 4 就勾了“新模板发布完成”。同一次读取中的哪一对字段要求暂缓这个结论？
- 新旧副本正在交接。没有逐个 ReplicaSet 的可用数，只凭这份总表，能把“已可用的新模板副本数”限定到什么范围？
- 发布没有进展。已按 UID 核实新模板对应哪个 ReplicaSet，要查看它创建 Pod 时 API 返回的具体错误；下一条只读查询选哪条？

参考：[Kubernetes：读取 Deployment 与滚动进度](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Kubernetes：ReplicaSet 与 Pod 的所有者引用](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/) · [kubectl rollout status：状态与 watch 选项](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/) · [Kubernetes API：DeploymentStatus 的 observedGeneration 与各类副本计数](https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/deployment-v1/#DeploymentStatus)

### 4.5 回滚第一步：查 revision 12 究竟是什么

认清目标集群、命名空间和 Deployment，再从保留的历史中核对指定版本的 Pod 模板。

- 只读：先看 kubectl config current-context，再用 kubectl -n training rollout history deployment/catalog-api 列出保留的修订。revision 是这个 Deployment 的修订号，不是镜像标签、Git commit 或 Helm release 的版本号。
- 只读：kubectl -n training rollout history deployment/catalog-api --revision=12 展示第 12 版 Pod 模板的细节。核对容器名称、镜像与关键模板差异；仅按 CHANGE-CAUSE 或“上一个”猜版本不可靠。
- 只有修改 .spec.template 才会触发新的 Deployment rollout；单独调整副本数不是一次 Pod 模板修订。旧 ReplicaSet 会按 revisionHistoryLimit 等条件清理，历史可能不完整。

**练什么（3 题）：**
- 工单写明要评估回到 revision 12。目标 context 已核准，当前只允许只读检查。哪条能直接看到这一版的模板细节？
- 确认查询的是同一个 Deployment。现在只看到以下记录，但工单要求恢复 revision 12。下一步怎么做？
- 先把期望副本数从 3 调整为 4，稍后才发布含新镜像的 Pod 模板。哪一步本身应触发新模板的滚动更新？

参考：[kubectl rollout history 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/) · [Kubernetes · Deployment 的修订、完成条件与进度期限](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

### 4.6 回到指定模板：预演、审批与执行

区别 history 的 --revision 和 undo 的 --to-revision；能说清回滚影响哪些内容、不会替你恢复什么。

- 服务端预演：kubectl -n training rollout undo deployment/catalog-api --to-revision=12 --dry-run=server。它仍访问 API、需要相应权限，但不持久化这次变更，更不会验证新 Pod 的真实启动。
- 经授权后才写入：kubectl -n training rollout undo deployment/catalog-api --to-revision=12。不带 --to-revision 默认回到上一可回退的修订，不代表一定是 12。已暂停的 Deployment 不能直接回滚，应先按变更流程处理暂停状态。
- 回到旧 Pod 模板不是还原整个命名空间。数据库、PVC 内容、独立 ConfigMap 的当前内容以及 Deployment 副本数不会随之恢复。GitOps 管理时还要与声明源协调，防止控制器再把模板改回去。

**练什么（3 题）：**
- 当前为 revision 15，上一修订为 14。发布人已核准恢复 12，且 history 确认保留了 12 的模板。现在要提交这次变更，选哪条？
- 看到这条返回时，最准确的交接描述是什么？
- 发布前最新修订是 15，目标模板来自 12。没有并发发布，控制器已完成这次回滚并将当前修订记为 16。接下来要盯住这一次回滚，应固定哪个号？

参考：[kubectl rollout undo 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_undo/) · [kubectl rollout history 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_history/) · [Kubernetes · Deployment 的修订、完成条件与进度期限](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

### 4.7 最多等五分钟：提前成功、超时、进度失败怎么分

把客户端等待上限、控制器进度期限和业务验收分成三件事。

- kubectl -n training rollout status deployment/catalog-api --timeout=5m 的五分钟是 watch 的上限。当前代数已被观测，更新/可用副本计数达到要求、状态计数无待替换旧副本时即报告成功；这不是逐个终止 Pod 的进程退出回执，不会等满五分钟。
- Ready 不总等于 Available：如设置 minReadySeconds，新 Pod 就绪后必须持续满足就绪条件才会计入可用。控制器报告完成也不能代替业务路径的冒烟验证。
- 客户端等待超时：以非零码结束，本身不会取消更新或自动回滚。控制器的 ProgressDeadlineExceeded 是另一种失败信号；看 describe、条件、RS/Pod 和事件再决定下一步。
- status 默认跟随最新 rollout；若并发发布需要盯住某次，用 --revision=<实际新号>。被更新的修订替代时，固定版本的等待不会悄悄把另一版的成功算成本次成功。

**练什么（3 题）：**
- --timeout=5m 已开始观察。第 20 秒这个 Deployment 已符合全部完成条件，且没有另一发布介入，命令会怎样？
- 工单只记录了这两行，没有控制器条件或业务探测。此时最合适的下一步？
- 第 20 秒只看到三条新 Pod 均为 Ready，Deployment 状态如下；现在能签收发布成功吗？

参考：[kubectl rollout status 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/) · [Kubernetes · Deployment 的修订、完成条件与进度期限](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

### 4.8 区别重启、暂停、继续和回滚

能根据发布意图选对 restart、pause、resume 或 undo，知道哪些动作会改变集群。

- rollout restart 触发受管理 Pod 滚动替换，不选择历史模板，也不保证所有 Pod 一起重启。pause/resume 在本课指 Deployment，不是暂停容器进程。
- 暂停后可由发布人先核对/积累模板变更，再经授权 resume；resume 是恢复 rollout，不是回到旧修订。若有 GitOps、HPA 或另一发布系统，先明确谁负责模板和规模。

**练什么（3 题）：**
- 镜像及模板的应用配置不需恢复；维护窗口内已获批准，希望未暂停的 Deployment 逐步重建 Pod。哪条命令匹配？
- 维护者已经核准暂停期间积累的两项模板改动，要求让控制器继续发布这些改动，而不是撤销它们。该选哪项？
- 生产由 GitOps 自动对齐。同事在应急窗口有权临时回滚，但声明仓库仍指向故障镜像。除了核对回滚结果，还应协调什么？

参考：[kubectl rollout restart 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_restart/) · [kubectl rollout pause 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_pause/) · [kubectl rollout resume 官方参考](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_resume/) · [Kubernetes · Deployment 的修订、完成条件与进度期限](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

### 4.9 看到 Terminating：先找对象，再决定查哪一层

区分 Deployment 删除、旧 Pod 退出、容器曾经终止，以及实际上尚未开始的删除。先把名字绑定到 UID、owner 和同一时间线。

- 以下是普通 Deployment 管理的 ReplicaSet 和 Pod。kubectl get pods 的 STATUS=Terminating 是客户端显示，不是 Pod 的 status.phase；Deployment 也没有名为 Terminating 的 phase。检查每个对象自己的 metadata.deletionTimestamp、finalizers 和 ownerReferences。
- 同样是少一个旧副本，原因可以是模板滚动更新、人工/HPA 缩容、单个 Pod 被删除或经 eviction 驱逐、父对象被级联删除。区分触发原因和清理为什么慢：单看终止中的一行不能同时回答两者。
- 用工单、审计或已知采样记录确定发起时间。优雅删除的 deletionTimestamp 表示预期删除时间，并不总是请求发起时刻；kubectl get 的 AGE 是对象年龄，不是卡住时长。

**练什么（9 题）：**
- 交班消息只说“Deployment 在 Terminating”。从摘录能定位到哪一个对象？
- 要判断是否“卡了 9 天”，应怎样解读这些时间？
- 模板更新与纯缩容都会看到旧 Pod 退出。哪份证据最支持这次是单纯缩容？
- 维护记录显示单个 Pod 经批准驱逐。随后出现同一个 RS 拥有的新 UID，模板、期望副本数均未变化。应该怎样解释？
- 节点维护同事说“Pod 被 PDB 卡在 Terminating”。下面的证据是否支持这个说法？
- RollingUpdate 期望 3，maxUnavailable=0、maxSurge=1。新 RS 的 1 个 Pod Pending，3 个旧 Pod 都可用且其 deletionTimestamp 均为空。先查哪一条链？
- 单凭这行 rollout status 文本，能否报“已有两个具体容器在等 SIGTERM”？
- 为何实际列出的 Pod 总条数可以暂时多于 replicas + maxSurge？
- Recreate 策略下进行一次模板升级：旧 RS 已缩到 0，节点仍在回报旧 Pod 退出中，新版本暂未启动。这跟普通 RollingUpdate 有什么不同？

参考：[Kubernetes · Pod 生命周期与显示状态](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes · Deployment 策略和终止副本](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Kubernetes · 自愿中断与 PDB 的边界](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/) · [Kubernetes · API 驱逐和 429](https://kubernetes.io/docs/concepts/scheduling-eviction/api-eviction/) · [kubectl · Deployment rollout status 判断（v1.34 源码）](https://github.com/kubernetes/kubernetes/blob/v1.34.0/staging/src/k8s.io/kubectl/pkg/polymorphichelpers/rollout_status.go)

### 4.10 Pod 优雅终止：从 preStop 到最后一笔写入

用同一 Pod 的节点、容器和业务记录，算清退出还剩多久，查明停止信号到了谁，区分进程已退出和业务已收尾。

- 以下均为合成摘录：Linux Pod 未共享进程命名空间，容器原在运行，kubelet 已看到正常优雅删除。除特别说明外，删除未覆盖 Pod 宽限，kubelet 和运行时没有重启；时间已对齐。
- Pod 未指定 terminationGracePeriodSeconds 时默认 30 秒，是宽限而非必须等满的时长。API 的 deletionTimestamp 在优雅删除时可表示预期删除时间，不是请求发起、节点收到通知或进程退出的实测时间。
- 单次终止尝试里，先执行该容器的 preStop，再请求运行时停止容器；两段共用预算。到期时钩子还在运行，kubelet 会请求一次 2 秒的短延长，不应把它计入常规容量。
- 先查实际停止信号，再查容器 PID 1 是否处理或转发它。镜像可声明 STOPSIGNAL；Kubernetes v1.33 引入的 lifecycle.stopSignal 为 Alpha，默认关闭，需开启 ContainerStopSignals 并指定 spec.os.name，才可覆盖镜像信号。Windows 仅支持 SIGTERM 和 SIGKILL，不套用本课的 Linux 示例。
- 原生 sidecar（initContainers 项带容器级 restartPolicy: Always）自 v1.33 稳定。普通 containers 里的辅助进程即便也叫 sidecar，也没有同样的停止顺序保证。

**练什么（10 题）：**
- 默认宽限，没有 preStop。交接单要填节点实际用了多久让容器退出。应取哪两个时刻？
- 发布前复核：应用收到停止信号后，正常刷完缓冲区需要 12 秒。按本次观测，当前配置够吗？
- 另一个容器的 preStop 正在等本地队列清空。到期时钩子仍未返回，该按什么预期交接？
- 钩子本应先暂停本地接单再返回。事件出现后，哪项值得写入故障记录？
- 应用就是容器 PID 1，值班面板只统计 TERM 回调。计数为零，先补查哪条记录？
- 同一应用换了启动脚本后，worker 不再打印“开始收尾”。哪项最直接解释这次差异？
- 旧进程停止接新连接后，能否签收“最后一批请求已完整交付”？
- 旧容器最后只有半条交付记录。这些证据足以支持哪条事故结论？
- 主程序最后要经 relay 交付日志。比较以下两份清单：所有进程都能在宽限内退出，没有自定义停机协调，哪种次序可依赖？
- 首轮宽限 30 秒，40 秒后容器还在退出。哪种解释同时符合关停记录和钩子语义？

参考：[Kubernetes · Pod 终止流程、停止信号、宽限与重试](https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/) · [Kubernetes API · ObjectMeta：deletionTimestamp 与删除宽限](https://kubernetes.io/docs/reference/kubernetes-api/definitions/object-meta-v1-meta/) · [Kubernetes · 容器生命周期钩子的执行、投递与失败事件](https://kubernetes.io/docs/concepts/containers/container-lifecycle-hooks/) · [Kubernetes · 原生 sidecar 的定义和停止次序](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)

### 4.11 删除卡在哪一层：从 Pod、卷追到控制器

看到 Terminating 时，能指出哪个 API 对象还在、哪个组件最后报告了什么，以及还缺谁的确认。

- 各题相互独立，摘录均为模拟记录；同题时刻为同日 UTC，UID 用短代号表示。只在已授权范围内读取对象、事件和对应时段的日志；没有节点或存储侧权限时，把对象 UID、节点、卷标识和时间窗交给负责团队核对。
- Pod 列表的 STATUS 是给人看的摘要，Terminating 不是 Pod phase。metadata.deletionTimestamp 已设置表示对象已进入删除流程；它不是进程退出时间。网络分区时，即使旧 UID 在 API 中消失或出现同名新 UID，也不能据此确认旧节点上的进程已停。
- 节点上的停止容器、卸载卷，与存储控制器从节点解除卷附加，是不同操作。读卷错误先看它属于哪个 Pod UID、节点和操作，再看有没有更新的结果；不能凭一条旧告警判定 Pod 一直留在 API 的原因，更不能据此判定可以接管写入。
- 读 finalizer 先认对象：Pod 上的自定义键、PVC/PV 各自的保护键和前台删除属主上的 foregroundDeletion 等待的条件不同。Namespace 删除则要看它的 status.conditions：还有已知内容，与还没能发现全部资源，是两种不同的交接。

**练什么（10 题）：**
- 09:06 时，哪条交班记录同时尊重了控制面的观测和节点侧的未知状态？
- 归档中先有旧 Pod，后有同名新 Pod。要回答“旧实例最后何时停止写入”，这份记录能支持哪一步？
- 不是每次 Terminating 都遇到了失联节点。根据这个窗口，应把哪组材料先交给谁？
- 监控把告警归为 FailedUnmount。要核实具体是哪一步失败，怎样解读下面已经取得的材料？
- 新 Pod 的告警提到旧节点。这条告警直接解释的是哪一侧的问题？
- 容器退出与 Pod API 对象消失之间出现空档。哪个团队可以核实这道删除条件？
- 两个存储对象都收到删除请求。哪一对只读核查分别对应它们自己的使用保护？
- Deployment D1 采用前台级联删除。按 12:02 的快照，哪个直接从属对象会阻挡 D1 完成删除？
- 命名空间里已经没有 Pod。根据 Namespace 自己的删除条件，下一步应读哪个对象？
- 另一命名空间也在 Terminating，这次没有报告剩余对象数。值班员该把哪个未知项交给平台团队？

参考：[Kubernetes：Pod 生命周期、UID 与 phase](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes：节点心跳、Lease 与 Ready Unknown](https://kubernetes.io/docs/concepts/architecture/nodes/#node-heartbeats) · [Kubernetes：网络分区时，被标记删除的 Pod 仍可能运行](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/#taint-based-evictions) · [Kubernetes：kubelet 和容器运行时之间的 CRI](https://kubernetes.io/docs/concepts/containers/cri/) · [Kubernetes：节点侧卸载与控制器侧解除附加的顺序及数据风险](https://kubernetes.io/docs/concepts/cluster-administration/node-shutdown/#storage-force-detach-on-timeout) · [Kubernetes API：VolumeAttachment 的目标节点、附加状态和最近一次错误](https://kubernetes.io/docs/reference/kubernetes-api/config-and-storage-resources/volume-attachment-v1/) · [Kubernetes 上游 v1.34.0：附加控制器向请求用卷的 Pod 报告 Multi-Attach](https://github.com/kubernetes/kubernetes/blob/v1.34.0/pkg/controller/volume/attachdetach/reconciler/reconciler.go#L376-L437) · [Kubernetes：finalizer 键与负责清理的控制器](https://kubernetes.io/docs/concepts/overview/working-with-objects/finalizers/#how-finalizers-work) · [Kubernetes：使用中的 PVC 与已绑定的 PV 如何受保护](https://kubernetes.io/docs/concepts/storage/persistent-volumes/#storage-object-in-use-protection) · [Kubernetes：前台、后台级联删除与垃圾收集器缓存](https://kubernetes.io/docs/concepts/architecture/garbage-collection/#cascading-deletion) · [Kubernetes：Namespace 删除是异步操作](https://kubernetes.io/docs/tasks/administer-cluster/namespaces/#deleting-a-namespace) · [Kubernetes 上游 v1.34.0 API 定义：Namespace 删除条件分别描述什么](https://github.com/kubernetes/kubernetes/blob/v1.34.0/staging/src/k8s.io/api/core/v1/types.go#L6984-L6993) · [Kubernetes：API 聚合层、APIService 和扩展 API 的发现请求](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/apiserver-aggregation/)

### 4.12 旧 Pod 还在收流量：区分端点摘除、长连接和发布完成

用 EndpointSlice、应用和入口的独立时间线，判断哪些流量还能进入，以及哪些结论尚不可签收。

- 以下均为普通 selector Service、publishNotReadyAddresses=false。EndpointSlice 可保留 terminating 端点；ready 和 serving 回答不同问题。摘除不是等待某个 preStop 完成后才串行执行。
- 用目标 Pod UID、端点的 targetRef、端口和协议对齐采样。不要把 L4 连接与每个 HTTP 请求当成同一个负载均衡单位，也不保证所有数据面同一毫秒更新。

**练什么（5 题）：**
- 普通 Service 的旧端点如下。哪项准确区分了“退出中”和“还能排空”？
- 旧端点已不再被正常选作新连接的目的地。网关仍通过删除请求前建立的 HTTP/1.1 keep-alive 连接向旧 Pod 写了一次请求，能说明什么？
- 同一 UID 的应用停止接新连接与端点变化到达网关的时刻不完全相同。最有价值的后续核查是什么？
- 在支持 ProxyTerminatingEndpoints 的 kube-proxy 版本中，externalTrafficPolicy=Local；收到外部流量的节点没有正常就绪的本地端点，所有本地端点都在终止，其中仍有 serving 的端点。这时哪句话稳妥？
- 新模板已可用，rollout status 返回成功。维护方还要证明旧写入者已经安全退出，才允许转交独占资源。哪份交接正确？

参考：[Kubernetes · EndpointSlice conditions](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) · [Kubernetes · Pod 与端点终止过程示例](https://kubernetes.io/docs/tutorials/services/pods-and-endpoint-termination-flow/) · [Kubernetes · Service 流量策略与终止端点](https://kubernetes.io/docs/reference/networking/virtual-ips/)

### 4.13 把 Service 的端口和后端对上

按 Service 名找到关联的 EndpointSlice，辨别服务端口、后端端口及当前就绪的端点。

- 本关 cart 是带 selector 的普通 ClusterIP Service，publishNotReadyAddresses=false，且没有终止中的端点。port 是服务端口，targetPort 是后端端口。
- 一个 Service 可以对应多片 EndpointSlice。按 kubernetes.io/service-name 标签收集全部分片，再读它们的端口、端点地址和就绪条件；不需要连接这些地址。

**练什么（3 题）：**
- 要列出 orders 中与 Service cart 关联的所有 EndpointSlice，但不混入别的服务。哪条命令按标准关联标签过滤？
- 下面是该时刻的全部分片。只按对象状态记一条“服务端口 → 标记就绪的后端”，哪条正确？
- Service cart 有 ClusterIP，应用 Pod 都已就绪，却没有匹配端点。此快照中哪条观察能解释这一现象？

参考：[Kubernetes：Service 选择器与端口](https://kubernetes.io/docs/concepts/services-networking/service/) · [Kubernetes：EndpointSlice 关联标签和端点条件](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) · [kubectl get：使用标签选择器](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 4.14 沿 Pod 挂载找到对应的存储声明

从容器内路径追到 Pod 的卷名和同命名空间 PVC，区别声明绑定与容器实际挂载。

- 容器的 volumeMounts.name 先对应本 Pod 的 volumes.name；若卷类型是 persistentVolumeClaim，再沿 claimName 找同一命名空间里的 PVC。
- PVC 的 Bound 表示已与 PV 绑定，不是应用成功读写的证明。Pod 的挂载事件能补充绑定之后的证据。

**练什么（3 题）：**
- 工单已给出 orders 中 PVC 的准确名字 receipt-store。只看这个声明摘要的 STATUS、VOLUME 等列，不需要集群级资源。选哪条？
- 容器 writer 的 /receipts 对应哪一个声明？
- 工单把 Bound 写成“应用已经能写盘”。根据这份证据应怎样修正？

参考：[Kubernetes：Pod 卷与容器挂载点](https://kubernetes.io/docs/concepts/storage/volumes/) · [Kubernetes：PVC 的绑定与使用](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) · [kubectl describe：查看对象详情和相关事件](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 4.15 把 Pending 与资源请求对起来

结合 Pod 自身的请求量、调度条件与事件说明一次未调度的原因，不把 limits 或实时利用率当成调度余量。

- 普通单容器 Pod 的 CPU request 是调度时要计入的请求量；limit 是运行时约束。1000m CPU 等于 1 个 CPU，m 不是内存单位。
- Pending 并非只有一种原因。先看 PodScheduled 和事件，再区分资源请求放不下、声明未绑定，还是已经调度但容器尚未准备好。

**练什么（3 题）：**
- 工单指明 receipt-batch 这个 Pod 一直 Pending。要在同一次只读查询中看到它的容器 Requests、Pod 条件和近期 Events 的可读摘要，选哪条？
- 该 Pod 只有一个普通容器，没有初始化容器、Pod 级资源设置或额外开销。调度器这次报告了什么？
- 另一个同空间的 Pod 也 Pending，但证据如下。交接时应优先给哪条排查线索？

参考：[Kubernetes：CPU 单位、requests 与 limits](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Kubernetes：在 Pod 详情中读调度事件](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/) · [Kubernetes：Pod 的 Pending 阶段](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes：存储声明和绑定](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

### 4.16 先查集群支持什么，再查字段怎么填

用 api-resources 找资源类型，用 explain 查指定版本的字段定义，把 API 能力与当前身份的授权分开。

- 本组命令按 kubectl v1.37.1 的帮助核对。假定已确认练习 context 为 training，允许读取 API 发现信息和 OpenAPI 定义；资源类型与字段以目标集群实际提供的版本为准。
- api-resources 列出资源类型而非对象实例。--namespaced=true 筛出按命名空间管理的类型，不是查询某个命名空间；--verbs=list,watch 要求类型同时支持两个动作。
- explain 读字段说明，get 读对象当前值。要核对当前身份的某项权限，可用 auth can-i 指明动作、资源和命名空间，不需要尝试修改对象。

**练什么（3 题）：**
- 要做一份资源类型清单：只收 apps 组中按命名空间管理、同时支持 list 和 watch 的类型，并显示 VERBS 列。选哪条？
- 同一练习身份得到下面两段结果。对 orders/cart 这个 Deployment，哪项权限结论有证据？
- 还没有创建练习 Deployment。你要查 apps/v1 中 spec.minReadySeconds 的含义和类型，而不是某个实例配置了几秒。选哪条？

参考：[kubectl api-resources：作用域、API 组和动作过滤](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_api-resources/) · [kubectl explain：字段路径与 API 版本](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_explain/) · [kubectl auth can-i：核对一项授权](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_can-i/)

### 4.17 从 Pod 清单筛出对象，再只打印需要的列

组合标签和字段选择器筛选 Pod，并按交接需要选择 name、JSONPath 或完整 JSON 输出。

- -l 按标签过滤，--field-selector 按资源支持的字段过滤；两者同时使用时必须都满足。Pod 支持 status.phase，但不能把任意 JSONPath 路径当作字段选择器。
- 选择器决定哪些对象返回，-o 决定怎么打印。JSONPath 处理列表时从 .items 开始；按名字 get 单个对象时直接从 .metadata、.spec 等字段开始。本关模板采用 POSIX shell 引号。

**练什么（3 题）：**
- orders 中有多个练习应用。只列出带 app=cart 标签且阶段为 Pending 的 Pod，结果每行形如 pod/cart-3。哪条命令满足要求？
- 按所示 items 顺序，下面的 JSONPath 模板会打印什么？
- 另一个脚本只接收单个 Pod 的 JSON 对象（根上就有 metadata、spec、status），不接收列表或文本摘要。输入固定为 orders/cart-3。该传哪条命令的输出？

参考：[kubectl get：选择器与输出格式](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/) · [Kubernetes：各类资源支持的字段选择器](https://kubernetes.io/docs/concepts/overview/working-with-objects/field-selectors/) · [kubectl JSONPath：range、分隔符与引号](https://kubernetes.io/docs/reference/kubectl/jsonpath/)

### 4.18 给就绪条件设一个等待期限

对已存在的练习 Pod 有界等待 Ready，区分条件、阶段和 wait 超时各自能证明什么。

- kubectl wait 观察对象，不会把对象改成就绪。--for=condition=Ready 默认等 Ready=True；--timeout=45s 最多等 45 秒，--timeout=0s 只检查一次。
- Pod 的 status.phase 是一个值，而 status.conditions 是一组按 type 区分的条件。容器都就绪后，额外配置的 readinessGates 仍可能让整个 Pod 的 Ready 为 False。

**练什么（3 题）：**
- orders/cart-3 已存在且尚未就绪。要在这个 Pod 的 Ready 条件变为 True 时立即结束，最多等 45 秒。选哪条？
- 同一 Pod 的观察者正在等 condition=Ready。根据当前快照，为什么还不能把它记成“等待成功”？
- 等 45 秒得到下面的结果。交班时还想知道这一个 Pod 此刻的条件和近期事件，下一步怎么做？

参考：[kubectl wait：条件值与超时](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_wait/) · [Kubernetes：Pod 阶段、条件和就绪门控](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

### 4.19 提交清单前，先看服务端预演和差异

用 server dry-run 看拟议对象，用 diff 核对现状与拟议状态，区分发现差异、无法比较与变更已生效。

- 独立模拟：已确认 training；cart-service.yaml 只含 orders/cart 这个练习 Service，不含敏感数据。本关工单仅准预演，不准持久化；假定前两题的练习身份具备所需 API 权限。
- 服务端 dry-run（Kubernetes v1.19 起稳定）和 Server-Side Apply（v1.22 起稳定）是两件事：--server-side 选择合并方式，--dry-run=server 才要求服务端处理后不保存。diff 也要访问 API，比较现状与预演结果，不会持久化拟议变更。
- 服务端预演仍须通过相应的授权与准入检查；只有 get 权限不一定够。没有明确的预演许可就只看现有材料。预演不是锁，之后对象或策略改变，结果也可能改变。

**练什么（3 题）：**
- 审核人要看 API 服务器按 Server-Side Apply 合并清单后的拟议对象 YAML，不要差异片段，也不能保存。选哪条？
- 比较使用默认 diff 工具。仅凭下面的预演可以在审核单上写什么？
- 另一份交接材料只给你本地清单和下列预演记录，你没有新的 API 操作许可。审核单的“有无差异”该怎样填？

参考：[Kubernetes API：服务端 dry-run 及其授权](https://kubernetes.io/docs/reference/using-api/api-concepts/#dry-run) · [Kubernetes：Server-Side Apply 的合并语义](https://kubernetes.io/docs/reference/using-api/server-side-apply/) · [kubectl apply：dry-run 策略与输出](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/) · [kubectl diff：比较内容与退出码](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/)

### 4.20 同一份 ConfigMap，为什么三个读者看到不同值？

从 API 对象、卷的挂载方式和应用读取行为三个层次核对一次配置更新。

- 独立模拟：已确认练习上下文与 orders 命名空间；使用可变的普通 ConfigMap。工单只需记录其身份、引用与加载方式，不要打印配置内容。
- UID 用来识别对象；同一 UID 的 resourceVersion 改变，说明对象版本变了，但不单独证明哪个键改了。它也不是 Pod 已经收到或应用已经加载新值的回执。
- 普通 ConfigMap 整卷挂载的文件最终会更新，进程还要再读文件才可能用到新值。subPath 挂载不接收后续更新；由 ConfigMap 注入的环境变量不会随对象变更而在已有进程中刷新。

**练什么（3 题）：**
- 只交接 orders/proof-settings 这个 ConfigMap 的 UID 和 resourceVersion。哪条命令恰好输出这两列，不打印配置值？
- 已知管理员刚更新了同一 ConfigMap 中的 layout.cfg。一段时间后 A、B 都按路径重新打开文件（不是沿用旧句柄）。只看投射机制，谁能等到这次更新？
- 第三个读者 C 没有挂卷，进程从更新前一直运行。应用负责人问“等一会再读环境变量，能否自动切换？”如何答复？

参考：[Kubernetes：ConfigMap 的卷、subPath 和环境变量](https://kubernetes.io/docs/concepts/configuration/configmap/) · [Kubernetes API：resourceVersion](https://kubernetes.io/docs/reference/using-api/api-concepts/) · [kubectl get：限定输出列](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 4.21 把 CrashLoopBackOff 对到一次启动探针失败

区分当前重启退避与上一次终止，利用同一 Pod 的探针配置和事件判断本次重启由谁触发。

- 独立模拟：orders 中校样服务的 web 容器有启动、存活和就绪探针，restartPolicy 为 Always。启动探针首次成功前，同一容器的存活、就绪探针尚不执行。
- CrashLoopBackOff 表示此刻在等待下一次重启，不是退出原因的名称。spec 描述怎么检查，status 描述状态，事件可以把一次失败与触发重启的动作对起来。
- 探针的 failureThreshold 是连续失败次数，不是累计重启次数。达到启动探针失败阈值能触发容器重启，但不能仅凭探针超时定位应用为什么慢。

**练什么（3 题）：**
- orders/proof-reader 有 web 和 audit 两个容器。工单要读实际 Pod 上 web 的启动探针连续失败阈值，不是控制器模板或重启次数。选哪条？
- 下列摘录来自同一 UID 的 Pod，事件均指向 web 的同一次启动。能确认哪条因果关系？
- 下一次启动时，web 在第 2 次启动探针检查就成功，随后出现就绪探针失败。现在能交接哪项结论？

参考：[Kubernetes：启动、存活和就绪探针](https://kubernetes.io/docs/concepts/workloads/pods/probes/) · [Kubernetes：探针阈值与动作](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) · [Kubernetes：容器状态与 CrashLoopBackOff](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

## 5. Kubernetes 组件：一个 Pod 从声明到提供服务

沿着一个工作负载的生命周期，分清谁保存意图、谁做决定、谁在节点上执行。题中的对象、命令记录和输出均为合成材料，不连接集群，也不需要执行命令。托管控制面可能不开放 etcd 或组件端点；缺少授权观测时应记录未知，而不是尝试直连。

### 5.1 追踪 API Server 如何接受、拒绝和发布对象变化

kube-apiserver 是 Kubernetes API 的入口。它识别调用者、判断操作权限，对适用的写请求执行准入与校验，并将内置资源的状态持久化到 etcd；它向客户端提供 list/watch，但不会因为接收了 Pod 就替它选节点。

- 认证回答「是谁」，授权回答「能否对这个资源做这件事」。授权通过的创建请求仍可能被准入策略拒绝；纯读请求不走对象准入。
- list 建立集合在某个 resourceVersion 的基线，watch 接着传递变化。续订使用服务端给出的版本，不自行加一，也不用某个列表项的版本代替集合版本。

**练什么（3 题）：**
- 根据这条创建请求的记录，为什么观察不到新的 Pod？
- 要向交接班同事指出「这个 API 实例暂时不宜接收新请求」的依据，应引用哪条记录？
- 缓存程序仍要维护同一命名空间、同一筛选条件的完整 Pod 集合。如何解释并接续这两段记录？

参考：[Kubernetes：访问 API 的请求阶段](https://kubernetes.io/docs/concepts/security/controlling-access/) · [Kubernetes：API Server 健康端点](https://kubernetes.io/docs/reference/using-api/health-checks/) · [Kubernetes：集合、watch 与资源版本](https://kubernetes.io/docs/reference/using-api/api-concepts/)

### 5.2 读懂 etcd 的成员、提交能力与快照时间点

etcd 是 API Server 使用的一致性键值存储。Raft leader 协调日志复制，提交需要投票成员的多数派；它保存对象状态，不调度 Pod，也不负责保存应用挂载卷里的文件。

- endpoint status 报告成员角色、任期和日志进度等元数据。endpoint health 检查端点经共识路径处理请求的能力；文档示例称其为 successfully committed proposal。v3.6 客户端使用线性一致读并检查告警，不是写入一条测试业务记录。
- revision 是整个键空间的修订号，修改多个键的同一事务也只推进一次；version 则是单个键从本次创建起的版本计数，删除并重建后从 1 重新计数。
- etcdctl 面向在线端点；旧教程中的 etcdctl snapshot status 已在 3.6 移除。查看既有本地快照摘要用 etcdutl；本课不制作、导出或恢复快照。

**练什么（6 题）：**
- 同一个端点留下两份记录。哪一句区分了成员状态与本次健康检查？
- 成员配置没有变化。仅就 Raft 的提交门槛，哪种计数正确？
- 哪条档案注释正确描述了工具、观测对象和数字的含义？
- 两份 hashkv 结果里的哈希不同。小型模拟库已允许运维员只读比对 A、B，二者仍保留修订 802，压缩基线相同。哪条查询能先排除“比较的版本不同”？
- 同一 etcd 成员、任期不变。有人把两列之差记成“延迟秒数”。这两次 endpoint status 实际显示了什么？
- 交班员看到前后两次都存在同名键，就把它们画成一条连续的更新曲线。下列哪一处应断开？

参考：[etcd v3.6：端点状态和健康输出](https://etcd.io/docs/v3.6/tasks/operator/how-to-check-cluster-status/) · [etcd v3.6.0：健康检查实现](https://github.com/etcd-io/etcd/blob/v3.6.0/etcdctl/ctlv3/command/ep_command.go) · [etcd v3.6：多数派与容错](https://etcd.io/docs/v3.6/faq/) · [etcd v3.6：无投票权的 learner](https://etcd.io/docs/v3.6/learning/design-learner/) · [etcd v3.6：revision 与键字段](https://etcd.io/docs/v3.6/learning/api/) · [etcd v3.6：已有快照的状态摘要](https://etcd.io/docs/v3.6/op-guide/recovery/#status-of-a-snapshot) · [etcd 3.6 发布说明：工具分工的变化](https://etcd.io/blog/2025/announcing-etcd-3.6/)

### 5.3 判断 Scheduler 为什么选择或排除一个节点

kube-scheduler 观察尚未绑定节点的 Pod，先依照硬约束过滤，再为可行节点打分，最后向 API Server 提交绑定。绑定只决定去哪里；启动容器由目标节点的 kubelet 协调。

- 资源可行性看 Pod 的有效资源请求与节点可分配且尚未被请求的资源，不以某一刻的 CPU 使用率代替。
- required 约束不满足会排除候选；preferred 影响可行节点的相对分数，不能让被排除的节点重新入选。

**练什么（6 题）：**
- 除表中条件外没有其他约束。调度器应将哪个节点送入打分阶段？
- 哪一个里程碑已经完成？
- 两个节点合计的 CPU 和内存都够。这一次过滤，哪个节点能放下整个 Pod？
- 三个练习节点都放得下这个 Pod，没有其他约束。仅按以下 required 节点亲和性过滤，哪几个能进入打分？
- 巡检发现一个运行中的 Pod 不符合节点现在的标签。仅按这条亲和性规则，哪种解释能同时说明绑定记录和当前快照？
- 09:10 的调度事件曾报告无可行节点。09:14 收到同名 Pod 的新工单，先核对是否还是当时那个对象、现在是否已有节点绑定。哪一条恰好读出这两项？

参考：[Kubernetes：过滤、打分与绑定](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/) · [Kubernetes：容器与 Pod 的资源请求](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Kubernetes：节点选择与亲和性](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/) · [kubectl get：按名查询、自定义列与 JSONPath](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 5.4 沿对象所有权追踪 Controller Manager 的调谐

kube-controller-manager 运行多个控制器。每个控制器通过 API 观察相关对象，把当前状态逐步拉向期望状态；Deployment 管 ReplicaSet，ReplicaSet 管副本数，它们不直接在节点上运行容器。

- 调谐是持续观察与修正，不是一次同步调用。spec 是期望，status 是控制器最近报告的观察，不承诺立刻相等。
- 高可用配置可通过 Kubernetes Lease 协调哪个组件实例承担主职责；这不是 etcd 成员之间的 Raft 选举。

**练什么（3 题）：**
- 无滚动更新。为了补足副本，哪一层应首先根据副本差额请求新建 Pod？
- 这份 Deployment 摘要能支持哪一条发布结论？
- 两份交接记录中的 leader 名称不同，是否矛盾？

参考：[Kubernetes：控制循环](https://kubernetes.io/docs/concepts/architecture/controller/) · [Kubernetes：Deployment 与 ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Kubernetes：Deployment 状态字段](https://kubernetes.io/docs/reference/kubernetes-api/workload-resources/deployment-v1/) · [Kubernetes：心跳和组件选主使用的 Lease](https://kubernetes.io/docs/concepts/architecture/leases/)

### 5.5 从探针、容器重启和心跳识别 kubelet 的工作

kubelet 是每个节点上的代理。它根据交给本节点的 PodSpec 调用运行时维持容器、执行探针，并经 API 上报 Pod 与节点状态；它不决定整个集群要运行多少个副本。

- 同一 Pod 内的容器可以重启而不更换 Pod UID；替代副本则是新的 Pod 对象。
- 应用 readiness、容器 liveness 与节点 Lease 的观测范围不同：分别对应接流量、容器存活和节点心跳。

**练什么（3 题）：**
- 按探针本身的语义，为什么这里没有容器重启？
- 这两条摘要反映了哪一种替换？
- 值班摘要中只有这一项持续更新。它能直接证明什么？

参考：[Kubernetes：kubelet 与其他核心组件](https://kubernetes.io/docs/concepts/overview/components/) · [Kubernetes：Pod 身份与容器生命周期](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes：存活、就绪和启动探针](https://kubernetes.io/docs/concepts/workloads/pods/probes/) · [Kubernetes：节点心跳](https://kubernetes.io/docs/concepts/architecture/nodes/#node-heartbeats)

### 5.6 区分 CRI 的镜像服务与容器运行时服务

容器运行时（如 containerd、CRI-O）在节点上准备 Pod 沙箱、管理镜像并执行容器。kubelet 是 CRI 的 gRPC 客户端，运行时实现服务端；CRI 是协议，不是调度器，也不是某一种镜像格式。

- Pod 沙箱为一组容器准备共享运行环境。创建沙箱、创建容器和启动容器属于运行时服务；镜像拉取属于镜像服务。
- Kubernetes 1.26 及以上版本的 kubelet 要求 CRI v1。运行时进程存在，不等于 kubelet 找到了兼容的服务端接口。

**练什么（2 题）：**
- 已经完成和仍在等待的步骤分别是什么？
- 只按这份兼容性清单，最先应核对哪个接口？

参考：[Kubernetes：CRI 协议和版本要求](https://kubernetes.io/docs/concepts/containers/cri/) · [Kubernetes：镜像拉取与退避](https://kubernetes.io/docs/concepts/containers/images/) · [Kubernetes：容器运行时与 kubelet](https://kubernetes.io/docs/concepts/overview/components/)

### 5.7 把 Service 和 EndpointSlice 对应到实际转发路径

Service 描述稳定入口，EndpointSlice 描述后端地址与端口。kube-proxy 观察两类对象，在节点上维护将 Service 流量引向可用后端的转发规则；有些实现提供等价转发，可取代 kube-proxy。

- kube-proxy 负责让转发规则跟上 API 状态，不必作为用户态进程中转每一个包。DNS 名称解析和后端应用监听端口是另外两层。
- 带 selector 的普通 Service 由控制器根据匹配 Pod 更新 EndpointSlice；不要把稳定的 ClusterIP 当成某个 Pod 的永久 IP。

**练什么（3 题）：**
- 从这个普通 ClusterIP Service 发起的新连接，哪组「入口 → 后端」符合配置？
- 普通 Service 名称可以解析，但控制器已同步的 EndpointSlice 没有后端。哪组字段直接解释了这一点？
- 平台架构清单没有 kube-proxy Pod。哪一项最能说明这并非组件遗漏？

参考：[Kubernetes：Service、选择器与端口](https://kubernetes.io/docs/concepts/services-networking/service/) · [Kubernetes：虚拟 IP 和 Service 代理](https://kubernetes.io/docs/reference/networking/virtual-ips/) · [Kubernetes：可替代的 Service 代理实现](https://kubernetes.io/docs/concepts/services-networking/)

### 5.8 iptables 与 IPVS：一条新连接怎样选中后端

给出同一个 ClusterIP:port，能从两种 Linux 数据面的节选找到后端，并说明谁有资格被选、何时才会重新选择。

- 两种模式的输入相同：kube-proxy 监听 API 中的 Service 和 EndpointSlice，在本节点同步转发状态。Service 给出稳定的 ClusterIP、协议和服务端口；对应 EndpointSlice 给出后端地址、端口和条件。选好后端的是内核，不是 kube-proxy 在用户态逐包中转。
- iptables 模式使用 Linux Netfilter 的 NAT 链。新连接的首包按目的地址、协议和端口匹配 Service，再沿该服务的链选端点，最后由端点链做 DNAT（目的地址转换）。不启用亲和性时，典型实现按顺序做概率匹配，最后一个兜底，不是严格轮询。
- IPVS 同样在 Linux 内核工作，但以哈希表查找虚拟服务（virtual service），在其 real servers（实际后端）之间调度新连接。rr 是轮询，lc 考虑连接负载；它们不解析 HTTP，也不衡量应用响应时间。
- 模式名指的是如何实现 Service 转发，不表示节点上只能出现一种设施。IPVS 负责四层选端；需要按条件做源地址转换（SNAT / masquerade）或过滤时，kube-proxy 仍可用 iptables 配合 ipset 匹配地址、协议和端口等集合成员。
- 先分清入口，再谈均衡：集群内访问 ClusterIP 看 internalTrafficPolicy，外部客户端经 NodePort 等入口看 externalTrafficPolicy。Local 限定为当前节点，不是优先本地、没有就跨节点。ClientIP 亲和性和连接复用都会影响后端分布，但前者可跨多条新连接，后者仍是同一条连接。
- 区分新旧连接：iptables NAT 通常由 conntrack 记住已建连接的映射；IPVS 也维护自身的连接与后端对应状态。后端列表同步不是 TCP 迁移：旧连接可能继续，也可能因后端退出而断开。以下均为指定 Service 的模拟只读节选，无需连接节点。

**练什么（8 题）：**
- 两份交接单分别标注 iptables、IPVS。按这份 API 快照同步完成后，哪一条入口和后端的对应关系在两份单上都应该成立？
- 节点上这份 NAT 表摘要只保留了 catalog 的路径。一个新 TCP 连接命中这条路径，最后实际改写的是什么？
- 三个端点均可用、无亲和性。每条规则的概率是以“已经走到这一行”为条件。大量独立新连接中，预计有多少会选到乙？
- 交接单想解释为什么两台后端的每秒 HTTP 请求数不等。下面这个 IPVS 节选实际能说明什么？
- 一名后端 Pod 经 Service 访问时，可能恰好被选回自身（hairpin）。同一节点的两份状态看似来自两种模式，应该怎样解释？
- node-a 上的普通客户端 Pod 发起到 ClusterIP 的新连接。已知该 Service 在 node-a 没有任何端点，快照已同步。按哪条策略解释？
- 以下是不同源端口的三条新连接，不是连接复用。它们都到了甲，哪一项与配置最吻合？
- 在已完成同步的节点上，新连接只剩乙可选。业务却看到旧连接还在与甲交换数据。怎样写交接结论？

参考：[Kubernetes v1.35：虚拟 IP、代理模式、流量策略及亲和性](https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/) · [Kubernetes v1.35.0 源码：iptables 端点链的条件概率与最后一项](https://github.com/kubernetes/kubernetes/blob/v1.35.0/pkg/proxy/iptables/proxier.go) · [Kubernetes 官方历史技术文章（v1.11）：IPVS 虚拟服务、iptables 与 ipset](https://kubernetes.io/blog/2018/07/09/ipvs-based-in-cluster-load-balancing-deep-dive/)

### 5.9 值班交接：怎样证明运行模式与影响范围

能把配置意图、当前实例日志、目标 Service 的内核状态分开核对，并用版本和实测指标审查迁移建议。

- 先写清节点、实例启动批次、kube-proxy 版本和采样时间。配置中的 mode 是意图，当前实例的 proxier 日志说明它选择了什么；再找同一时窗、同一 ClusterIP / 协议 / 端口的 NAT 路径或 IPVS 虚拟服务与 real servers。配置、运行模式和转发是否成功是三个不同问题。
- 用同命名空间且带目标 Service 名称标签的所有 EndpointSlice 建立期望清单；对齐地址族、端口名、协议、就绪条件与流量策略。再与受影响节点的表项比较。单个切片、另一节点的日志或未注明时间的空表不足以证明端点丢失。
- 区分三种口径：规则同步耗时是 kube-proxy 写入节点状态的耗时；新连接首包延迟才含此次选端成本；复用连接上的请求延迟还受后端应用影响。规则多是观察线索，不是瓶颈证明。自 v1.28 起，上游 iptables 模式减少了未变化 Service / EndpointSlice 的重复更新。
- 版本线：历史上 IPVS 模式在 v1.11 达到 GA；上游原生 nftables 模式在 v1.33 达到 GA；v1.35 将 kube-proxy 的 IPVS 模式标为 deprecated，并非当版移除 Linux IPVS 或强制切换。上游指出 IPVS 与 Service API 的某些边缘语义不匹配，建议评估 nftables；仍要按实际集群版本、内核和网络插件的支持范围判断。
- iptables-nft 是保留 iptables 接口、使用 nf_tables 内核后端的兼容前端，不是 kube-proxy 的原生 nftables 模式。工具的版本行不能给 kube-proxy 定模式；GA 也不等于升级后现有节点自动改用它。以下仅使用已授权的模拟配置、日志和目标 Service 的状态节选。

**练什么（7 题）：**
- 交接时有人说“配置已经改了，这台节点现在肯定是 iptables”。仅凭给定材料，最有把握的记录是哪条？
- 两个节点的软件包清单完全相同。要给它们分别填写 kube-proxy 的运行模式，应该怎样读这三行？
- 有人认为 .29 是 IPVS 中残留的第三方地址，理由是第一个切片里只有 .17。以下哪条交接结论经得起这份快照核对？
- 业务有 300 笔成功请求，值班人却没看到目标端点 DNAT 规则的计数增长。哪项解释能同时容纳这两条记录？
- 告警只出现在 node-b 上。能否从这份材料区分“节点没同步该 Service”和“这个节点没有运行 IPVS 模式”？
- 历史手册把 IPVS 标作 GA，新文档却写 deprecated。用下列上游时间线给存量节点做注释，哪条准确？
- 周报据此建议“规则多就必须迁到 IPVS，它总更快”。要判断是否真是代理造成超时，哪项证据最有区分度？

参考：[Kubernetes v1.33 归档：nftables 代理模式为 stable](https://v1-33.docs.kubernetes.io/docs/reference/networking/virtual-ips/#proxy-mode-nftables) · [Kubernetes v1.35 归档：IPVS 代理模式为 deprecated 及其原因](https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/#proxy-mode-ipvs) · [Kubernetes 当前参考：代理模式、iptables 同步优化与兼容差异](https://kubernetes.io/docs/reference/networking/virtual-ips/) · [Kubernetes KEP-3866：原生 nftables 与 iptables 兼容前端](https://github.com/kubernetes/enhancements/tree/master/keps/sig-network/3866-nftables-proxy)

### 5.10 只有一个节点上的 Pod 访问不了新 Service：是规则满了吗？

以正常节点作对照，区分 Service 期望、节点收到更新、内核规则写入和连接转发。能指出现场已证实的故障层，也能说清根因何时仍未知。

- 合成演练以 Kubernetes v1.27.16、Linux、标准 kube-proxy 的 iptables 模式为背景，不代表实际故障就是这一版。上游在 v1.35 弃用的是 IPVS 代理模式，不会反向改变旧集群的模式，也不能据此诊断某次故障。v1.28 起 iptables 模式减少了未变化 Service/端点的重复更新，性能判断应以实际版本为准。
- 先区分源和目的：出问题的是客户端 Pod 所在节点，还是某个目标后端？以下比较均为已授权的既有脱敏记录：同一客户端配置与权限、相同时间窗、相同地址族与协议，无 hostNetwork、旁车或亲和差异；除单独说明，internalTrafficPolicy=Cluster，只有一个正常后端。比较的是新 TCP 连接而不是连接池里的旧请求。
- 依次核对：① Service 的 UID、ClusterIP、port/protocol 与全部合格 EndpointSlice；② 每个源节点当时运行的代理实例与 list/watch 是否追上；③ 同机、同网络命名空间、同一 iptables 后端视图中的目标入口、端点映射及最近写入结果；④ 新连接与后端请求结果。API 对象存在不是节点编程成功回执。
- “规则满”要拆开：规则多可能增加同步耗时；CPU 节流或其他写入者争用 xtables 锁可能延后提交；restore 报错说明该轮失败；conntrack 表满是连接跟踪容量问题，通常妨碍新流而非阻止 Service 对象下发。没有通用的“达到 N 条 iptables 规则就满”的判据。
- 只比较现有观测，不造流量压测、不刷新防火墙或清空连接跟踪表。采不到日志/指标不记为零；只在同一代理实例与同一计数周期内比较增量，保留首次失败和恢复时刻。

**练什么（10 题）：**
- 刚新增一个 ClusterIP Service。下面两组调用有什么共同的差异，最值得沿哪条线继续？
- 同一服务、同一后端、无策略差异时，下面这个对照最能缩小哪段范围？
- 另一份交接中，同一个 ClusterIP 只在 B 不通，但 internalTrafficPolicy=Local，只有 A 上有就绪端点，B 没有任何本地端点。如何判定？
- “没加载最新 Service”可能指入口缺失，也可能指后端过时。下面属于哪一种？
- 根据这条时间线，哪一段已经有失败证据？
- 如果没有上一题的缓存证据，反而出现下列记录，哪条假设应靠前？
- 旧版 iptables 节点 B 的同步很慢。现有数据能支持哪句话？
- B 的脱敏诊断明确指向等待 xtables 锁超时；已确认另一个受管网络组件同窗也在写规则。应怎样交接，而不误改现场？
- 这是同样“仅 B 不通”的另一个场景。为什么应把连接跟踪压力放在漏同步之前？
- 故障缓解后要验收修复。哪份交接既能证实 B 已恢复，又不会把未知根因写成定论？

参考：[Kubernetes · 调试 Service：先核对 DNS、端口、后端和代理](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/) · [Kubernetes v1.27.16 · iptables proxier：本地缓存同步、restore 失败和同步时间](https://github.com/kubernetes/kubernetes/blob/v1.27.16/pkg/proxy/iptables/proxier.go) · [Kubernetes v1.35 · 各代理模式、iptables 同步开销和流量策略](https://v1-35.docs.kubernetes.io/docs/reference/networking/virtual-ips/) · [Kubernetes · Service 内部流量策略](https://kubernetes.io/docs/concepts/services-networking/service-traffic-policy/) · [Linux 内核 · nf_conntrack_count 与 nf_conntrack_max](https://docs.kernel.org/networking/nf_conntrack-sysctl.html) · [iptables(8) · xtables 锁及等待选项的含义](https://man7.org/linux/man-pages/man8/iptables.8.html)

### 5.11 用 CoreDNS 的回答区分名称发现与后端连通

CoreDNS 常作为集群 DNS 运行，通过 Kubernetes 插件按 Service 等对象提供名称解析，也可把集群域外的查询转给上游。它返回地址等 DNS 记录，不负责把业务连接转发到后端。

- 默认的 Pod DNS 搜索列表包含自己的命名空间；跨命名空间使用带命名空间的名称。集群域可配置，本关示例为 cluster.local。
- 普通 Service 通常解析到 ClusterIP；带选择器的无头 Service（clusterIP: None）可以直接返回后端 Pod 地址。解析成功不是应用健康证明。

**练什么（3 题）：**
- 四条命令都是离线讲义里的 DNS 查询示例。哪条明确指定了目标 Service，且不依赖搜索后缀？
- 为什么同一个名称的回答中有两个 Pod IP，而不是一个虚拟 IP？
- 课程记录里只有集群域外的名字解析失败，第一处有直接证据的边界在哪里？

参考：[Kubernetes：Pod 与 Service 的 DNS 记录](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/) · [Kubernetes：CoreDNS 插件与转发配置](https://kubernetes.io/docs/tasks/administer-cluster/dns-custom-nameservers/)

### 5.12 辨认 CNI 在 Pod 联网与网络策略中的边界

CNI（容器网络接口）约定运行时如何调用网络插件；典型实现会为普通 Pod 沙箱接入网络、分配或取得地址，并建立所需路径。能否执行 NetworkPolicy 或替代 Service 代理，取决于所选网络实现。

- 一个普通 Pod 内的容器共享 Pod 网络命名空间、地址与端口空间，并非每个应用容器各占一个 Pod IP。
- NetworkPolicy 对象被 API 接受与网络实现实际执行策略是两件事；判断执行能力应读平台的能力说明，而非只数对象。

**练什么（3 题）：**
- 这份节点侧记录把失败定位到了哪一步？
- 为什么清单中没有为 sidecar 单列一个 Pod IP？
- 仅依据平台交接材料，能否给这项网络策略的执行能力打勾？

参考：[Kubernetes：运行时与 CNI 网络插件](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/) · [Kubernetes：Pod 的共享网络](https://kubernetes.io/docs/concepts/workloads/pods/) · [Kubernetes：NetworkPolicy 的实现前提](https://kubernetes.io/docs/concepts/services-networking/network-policies/)

### 5.13 按 PVC、PV 和节点事件定位 CSI 的工作阶段

CSI（容器存储接口）让 Kubernetes 与存储驱动协作。动态供给时，外部制备器观察 PVC 并调用驱动创建卷；Pod 使用卷时，kubelet 调用节点侧驱动把卷提供给该 Pod。PVC 绑定不等于卷已挂载。

- StorageClass 的 provisioner 标识供给实现，volumeBindingMode 影响供给或绑定的时机。WaitForFirstConsumer 让调度约束和存储拓扑能一起考虑。
- 跟踪三个不同事实：PVC 申请什么，PV 与哪个 PVC 绑定，节点是否已把卷交给 Pod 使用。后一步失败不自动推翻前一步。

**练什么（3 题）：**
- 为什么这个 Pending 状态本身不足以判定驱动故障？
- 动态供给记录中的「观察 PVC → CreateVolume → 登记 PV」最符合哪个协作关系？
- 这一组事实将尚未完成的工作定位在哪一侧？

参考：[Kubernetes：StorageClass 与绑定模式](https://kubernetes.io/docs/concepts/storage/storage-classes/) · [Kubernetes：PV、PVC 与绑定](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) · [Kubernetes CSI：外部制备器](https://kubernetes-csi.github.io/docs/external-provisioner.html) · [Kubernetes CSI：驱动向 kubelet 注册及节点调用](https://kubernetes-csi.github.io/docs/node-driver-registrar.html)

### 5.14 Ingress 写好了，谁把路由规则变成请求转发？

Ingress 是描述 HTTP(S) 路由意图的 API 对象；匹配的 Ingress Controller 读取规则并按具体实现协调代理或负载均衡器。创建一个 Ingress 本身不等于已经有代理提供服务。

- 产生实际流量的是数据面，不是 API Server 代转每次网页请求。Controller 也可能与代理一起运行，具体实现不必相同。
- 控制器类别、路由匹配、后端 Service 及其 EndpointSlice 是不同的检查点；没有 LoadBalancer 地址不能在所有实现中一概判错。

**练什么（2 题）：**
- 教学集群能创建 Ingress，但已确认没有处理该 IngressClass 的控制器。哪一项解释正确？
- 一份规则节选如下。要理解 /docs 请求匹配后先指向哪个 Kubernetes 后端对象，应读哪个字段？

参考：[Kubernetes · Ingress Controllers](https://kubernetes.io/docs/concepts/services-networking/ingress-controllers/) · [Kubernetes · Ingress 与路由规则](https://kubernetes.io/docs/concepts/services-networking/ingress/)

### 5.15 kubectl top 的数字从哪里来？

Metrics Server 从 kubelet 收集近期 CPU、内存等资源指标，通过聚合 API 对外提供 metrics.k8s.io，供 kubectl top 或资源指标型 HPA 等消费者使用。

- Metrics Server 是常见可选组件，不等于 Prometheus，也不是长期趋势或日志数据库。
- Deployment/Pod 对象读取成功但 metrics.k8s.io 暂不可用，并不能证明整个集群或应用都不可用。

**练什么（2 题）：**
- 在已部署标准资源指标管道的教学集群中，哪条数据流最符合 kubectl top 的用途？
- 这些查询来自同一个授权会话。下一步应该先划清哪条边界？

参考：[Kubernetes · Resource metrics pipeline](https://kubernetes.io/docs/tasks/debug/debug-cluster/resource-metrics-pipeline/)

### 5.16 云负载均衡由谁对接，裸机为什么不同？

cloud-controller-manager（CCM）把云厂商相关控制逻辑与 Kubernetes 核心控制逻辑分开。根据云实现，它可通过云 API 协调节点、路由、Service 负载均衡器等。它不是每个集群的必装项。

- Service type=LoadBalancer 是诉求；需要支持的控制器与基础设施来满足。裸机也可使用专用负载均衡实现，不必假设存在公有云 CCM。
- 控制器调谐外部资源，不是每个客户端数据包的代理；也不能由 Service 类型推断已经分配了地址。

**练什么（2 题）：**
- 在明确使用云服务控制器的架构里，Service 期望一个云负载均衡器。哪个组件负责与云提供方 API 协调这类资源？
- 一个裸机教学集群没有 CCM。只根据这条信息，哪项结论最准确？

参考：[Kubernetes · Cloud Controller Manager](https://kubernetes.io/docs/concepts/architecture/cloud-controller/)

## 6. MySQL：从一张表读到源与副本

以 Oracle MySQL 8.4 LTS、InnoDB 和 mysql 命令行客户端为准。前半程查虚构练习库 lab 的工单表，后半程读一条异步复制通道的状态。所有行、编号、时刻和终端摘录都是模拟材料；不连接实例，不要求任何生产数据、账号或配置变更。

### 6.1 查表之前，分清库、表和列

确认服务端版本与默认库；即使没有默认库，也能用限定名读出练习表的结构。

- 把 lab.tickets 分两段读：lab 是数据库（schema），tickets 是库内的表；列是每行都遵守的字段定义。mysql --version 查本机客户端，SELECT VERSION() 查当前连接的服务端。
- DATABASE() 返回本连接的默认库名，未选择时是 NULL。USE lab 只改变本连接对未限定表名的解析，不新建库，不更换服务器，也不授予权限。
- 本课工单号 ticket_id 是主键；queue 是队列，priority 数字越大越紧急，closed_at 为 NULL 表示未关闭。SHOW TABLES FROM lab 查表名，SHOW COLUMNS FROM lab.tickets 查列定义，都不取业务行。

**练什么（3 题）：**
- 这条查询成功返回一行。仅凭这一行，可以确认什么？
- 不用切换默认库，只看 lab.tickets 各列的名称、类型和是否允许 NULL。选哪条？
- 两条独立连接 A、B 原先都没有默认库。A 成功执行 USE lab 后，哪条交接说明准确？

参考：[MySQL 8.4：VERSION() 与 DATABASE()](https://dev.mysql.com/doc/refman/8.4/en/information-functions.html) · [MySQL 8.4：选择默认库](https://dev.mysql.com/doc/refman/8.4/en/use.html) · [MySQL 8.4：列出库中的表](https://dev.mysql.com/doc/refman/8.4/en/show-tables.html) · [MySQL 8.4：读取列定义](https://dev.mysql.com/doc/refman/8.4/en/show-columns.html)

### 6.2 把“最紧急的两张未结单”写成查询

先筛出候选行，再用主键打破同优先级的平局，最后限制结果行数。

- SELECT 后写要显示的列，FROM 指明表，WHERE 按条件筛行。SQL 的 NULL 表示缺值；判断未填写的关闭时间要用 IS NULL，而不是 = NULL。
- ORDER BY priority DESC, ticket_id DESC 先按优先级从大到小，同级再按唯一工单号从大到小。LIMIT 2 只取这一顺序的前两行；没有完整排序规则时不能靠表格原来的显示顺序破局。

**练什么（3 题）：**
- 要同时满足“属于 blue 队列”和“未关闭”，WHERE 后应接哪个条件？
- 在以下全部样本中筛 blue 未结单，按 priority DESC, ticket_id DESC 排序再 LIMIT 2，依次返回哪两个号？
- 报表只写 ORDER BY priority DESC LIMIT 2。第三张工单也升到相同的最高优先级。要固定选择同级中编号最大的两张，应如何改？

参考：[MySQL 8.4：SELECT 子句](https://dev.mysql.com/doc/refman/8.4/en/select.html) · [MySQL 8.4：NULL 的比较](https://dev.mysql.com/doc/refman/8.4/en/working-with-null.html) · [MySQL 8.4：LIMIT 与并列排序键](https://dev.mysql.com/doc/refman/8.4/en/limit-optimization.html)

### 6.3 从工单明细算出队列小计

区分行过滤与组过滤，读懂 COUNT(*)、COUNT(列) 及其差值。

- WHERE 先筛输入行；GROUP BY queue 把剩下的行分组；COUNT(*) 统计组内所有行，COUNT(closed_at) 只数该列非 NULL 的行。两者之差在这张表中就是未结数。
- HAVING 在分组后筛选整组，例如 HAVING COUNT(*) >= 2。不要把组的大小误当作某一行的属性。只需要队列和计数时，不必返回单张工单。
- 如果要让没有工单的队列也出现，从队列清单 lab.queues 出发，按队列名 LEFT JOIN 工单表。未匹配时右表各列补 NULL；COUNT(t.ticket_id) 不数这条补位行，而 COUNT(*) 会数。

**练什么（3 题）：**
- 按队列分组后得到如下计数。blue 队列的未结工单数是多少？
- 统计每个队列优先级至少为 3 的工单数，只显示该计数至少为 2 的队列。SELECT queue, COUNT(*) FROM lab.tickets 后接哪段？
- amber 有两张工单，都已有关闭时间。报表先 WHERE closed_at IS NULL，再 GROUP BY queue，不连接其他表。amber 会怎样显示？

参考：[MySQL 8.4：COUNT 等聚合函数](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html) · [MySQL 8.4：WHERE、GROUP BY 与 HAVING](https://dev.mysql.com/doc/refman/8.4/en/select.html) · [MySQL 8.4：外连接与未匹配行](https://dev.mysql.com/doc/refman/8.4/en/join.html)

### 6.4 索引定义和执行计划是两份证据

按 Seq_in_index 还原联合索引列序，分清候选索引、选用索引和估算行数。

- 索引像按若干键排好的目录。SHOW INDEX 的 Key_name 相同且 Seq_in_index 为 1、2 的行，是同一索引的第一、第二列；不是两个独立索引。联合索引 (queue, priority) 可按最左前缀 queue 定位，再利用同队列内的 priority。
- 用 EXPLAIN FORMAT=TRADITIONAL SELECT 看计划：possible_keys 是候选，key 是优化器选用的索引，rows 是 InnoDB 行数估计，不是实测耗时或返回数量。索引存在不等于某次查询一定选它。
- 本课只预览简单 SELECT。EXPLAIN ANALYZE 不同：它会实际执行待分析的查询，才能报告实际行数、时间与循环次数。

**练什么（3 题）：**
- 这份 SHOW INDEX 摘录直接支持哪条描述？
- 在数据量较大的另一份模拟表上做普通 EXPLAIN。应如何记录结果？
- 只想预览简单查询的表格计划，不执行该查询取得工单或实测数据。应选哪条？

参考：[MySQL 8.4：SHOW INDEX 字段](https://dev.mysql.com/doc/refman/8.4/en/show-index.html) · [MySQL 8.4：联合索引的最左前缀](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html) · [MySQL 8.4：EXPLAIN 与 EXPLAIN ANALYZE](https://dev.mysql.com/doc/refman/8.4/en/explain.html) · [MySQL 8.4：传统执行计划的列](https://dev.mysql.com/doc/refman/8.4/en/explain-output.html)

### 6.5 两次读数是否属于同一笔事务？

在默认自动提交和显式只读事务之间画出边界；说明 REPEATABLE READ 下一致性读的快照起点。

- InnoDB 中，autocommit=1 且未显式开启事务时，成功的单条语句自行提交。在没有待办事务的练习会话中，START TRANSACTION READ ONLY 可开启一段只读事务；COMMIT 结束当前事务。READ ONLY 不是“已经执行过备份”。
- 在 REPEATABLE READ、同一只读事务、普通非锁定 SELECT 的前提下，第一次一致性读建立快照，后续一致性读沿用它。单独的 START TRANSACTION READ ONLY 不等于立即取得快照。READ COMMITTED 下每次一致性读则有新快照。
- 事务不是包住所有 SQL 的外壳：很多针对普通表的 DDL 会隐式提交。不要在已有事务中再发事务开始语句来尝试嵌套；先明确此前事务的结束点。

**练什么（3 题）：**
- 还没开始练习，先读出本连接的自动提交设置和会话隔离级别，不修改设置。哪条正合适？
- 练习中没有并发 DDL。A 的两次查询都是对同一 InnoDB 表的普通一致性读。第二次数到几行？
- 同事想把普通表的结构变更夹在一组业务语句中，理由是“只在最后显式提交，中途就不会有提交边界”。怎样纠正？

参考：[MySQL 8.4：显式事务与 READ ONLY](https://dev.mysql.com/doc/refman/8.4/en/commit.html) · [MySQL 8.4：InnoDB 的自动提交](https://dev.mysql.com/doc/refman/8.4/en/innodb-autocommit-commit-rollback.html) · [MySQL 8.4：一致性非锁定读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [MySQL 8.4：隐式提交边界](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html)

### 6.6 读懂谁在等谁，不猜是哪条 SQL

区分连接号与 Performance Schema 线程号，依据一条数据锁等待记录判断方向与观察边界。

- CONNECTION_ID() 是本连接的连接号，PS_CURRENT_THREAD_ID() 是本线程的 Performance Schema 编号。做关联时先认清列，不能拿一个命名空间里的数字代替另一个。
- data_lock_waits 的 REQUESTING_THREAD_ID 是申请锁而等待的一侧，BLOCKING_THREAD_ID 是阻塞它的一侧。等待边可以有多条；一条边不能证明死锁，也不能证明阻塞方此刻正执行哪条 SQL。
- 两个练习会话先各自登记编号。另一个已获准的观察会话只看这两个练习线程之间的边；无需列出其他人的连接、语句正文或工单内容。空结果只是该时刻、该范围内未见数据锁等待。

**练什么（3 题）：**
- 要让每个练习会话自行报告一对编号：先是本连接号，再是对应的 Performance Schema 线程号。选哪条？
- 以下是在隔离练习中同一时刻取得的记录。哪一项准确描述这条等待边？
- 稍后，观察会话用同样的练习编号和过滤条件再次查询，返回零行。哪条结论没有越过证据？

参考：[MySQL 8.4：连接号函数](https://dev.mysql.com/doc/refman/8.4/en/information-functions.html) · [MySQL 8.4：当前线程号](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-functions.html) · [MySQL 8.4：data_lock_waits 两端的标识](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-data-lock-waits-table.html)

### 6.7 沿一笔提交走过 binlog 和 relay log

画出异步复制的接收、暂存、应用三步，把旧笔记的 MASTER/SLAVE 名称对应到 8.4。

- 本课的“主从”指一个源（source）到一个副本（replica）的普通异步复制。源把可复制的变更记入二进制日志 binlog。源向客户端报告提交成功时，不以副本已收到或已应用为条件。
- 副本的 receiver（I/O 接收线程）从源取事件并写入本地 relay log（中继日志）；applier（SQL 应用侧）从 relay log 应用事务。并行复制时由协调线程调度 worker 执行。接收快于应用时，已收到但未应用的部分会积压。
- 在 mysql 客户端，\G 代替分号发送语句并竖排每行的字段，不改变 SQL 的含义。8.4 源端查 SHOW BINARY LOG STATUS，副本端查 SHOW REPLICA STATUS。旧文中的 SHOW MASTER STATUS、SHOW SLAVE STATUS 已在 8.4 移除；不要当作可用别名。
- 读旧截图时，Slave_IO_Running、Slave_SQL_Running、Seconds_Behind_Master 在 8.4 对应 Replica_IO_Running、Replica_SQL_Running、Seconds_Behind_Source。接收侧异常先看 Last_IO_Errno，应用侧异常先看 Last_SQL_Errno；最近一次错误不一定仍在发生，要对照线程当前状态。
- 交接日志坐标时，先写清副本 UUID、通道名和源 UUID，再写文件名与文件内位置。接收侧的源坐标是 (Source_Log_File, Read_Source_Log_Pos)；应用侧的源坐标是 (Relay_Source_Log_File, Exec_Source_Log_Pos)。在同一源连续轮转的日志序列中，先看文件序号；不同文件的 position 不能直接相减。
- 在 Performance Schema 中，replication_connection_status 看接收线程，replication_applier_status_by_coordinator 看协调线程分派，replication_applier_status_by_worker 看各 worker 应用。协调线程把事务送入队列不等于 worker 已提交；并行应用时，汇总执行坐标也可能只表示此前事务均已提交的边界，而不是最近一笔提交的位置。

**练什么（8 题）：**
- 已经连接到练习副本，获准观察唯一的通道。要在 mysql 客户端竖排显示接收和应用状态，应输入什么？
- 同一通道的两个样本中，源日志文件名未变。哪一段在推进，哪一段需要关注？
- 应用收到源端成功提交的回执，立刻到普通异步副本做一次全新读取，却没看到刚新增的练习单。哪一种解释符合该模式？
- 源端同事要在自己的 binlog 中找副本的应用进度。应把哪一对值交给他？
- 监控因接收位置变小而报“倒退”。两次采样之间，同一源的 binlog 正常轮转，副本和通道未变。哪条判断正确？
- 要交接的是副本 R2 的 sales 通道。报表合并了两台副本的接收线程记录，哪句能写进这条通道的交接单？
- 值班员看到协调线程的 LAST_PROCESSED_TRANSACTION 已到 A:52，就把它记为“已应用”。同一通道的 worker 记录支持这个结论吗？
- 同一通道并行应用，允许不按源顺序提交。有人认为汇总执行坐标和 worker 记录矛盾。哪种解释能同时保留这两份证据？

参考：[MySQL 8.4：复制的实现](https://dev.mysql.com/doc/refman/8.4/en/replication-implementation.html) · [MySQL 8.4：接收、协调与应用线程](https://dev.mysql.com/doc/refman/8.4/en/replication-threads.html) · [MySQL 8.4：副本的中继日志](https://dev.mysql.com/doc/refman/8.4/en/replica-logs-relaylog.html) · [MySQL 8.4：线程状态与最近错误字段](https://dev.mysql.com/doc/refman/8.4/en/show-replica-status.html) · [MySQL 8.4：8.4 移除的旧名称](https://dev.mysql.com/doc/refman/8.4/en/mysql-nutshell.html) · [MySQL 8.4：mysql 客户端的竖排终止符](https://dev.mysql.com/doc/refman/8.4/en/mysql-commands.html) · [MySQL 8.4：二进制日志的文件序列](https://dev.mysql.com/doc/refman/8.4/en/binary-log.html) · [MySQL 8.4：复制通道及其独立状态](https://dev.mysql.com/doc/refman/8.4/en/replication-channels.html) · [MySQL 8.4：接收线程状态](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-connection-status-table.html) · [MySQL 8.4：协调线程与分派队列](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-applier-status-by-coordinator-table.html) · [MySQL 8.4：各 worker 的应用记录](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-applier-status-by-worker-table.html)

### 6.8 分清半同步 ACK、应用完成与超时降级

沿同一笔事务区分源已收到副本确认、副本正在应用和业务读可见；看清配置意图与运行状态的差别。

- 本关另设 MySQL 8.4 单源、两个异步副本，已部署半同步插件；除非题目另说，源端要求 1 个副本确认。半同步 ACK 确认事件写入并刷入副本 relay log，不确认表数据已应用。
- 在等待确认超时等条件下，源可退为异步并继续服务。查看 Rpl_semi_sync_source_status 与时间窗口内计数，不能把启用开关或一次成功 ACK 当作全时段保证。
- 半同步不是多数派自动选主协议。对读后写可见性、切换前的检查点和独立历史恢复仍须各自验证。

**练什么（6 题）：**
- 明确这笔提交在半同步模式下收到要求的副本 ACK 后返回成功。ACK 最直接承诺了什么？
- 有 A、B 两台副本；源只要求 1 个 ACK。只知道 A 回了本次 ACK，随后业务被路由到 B。可以确认什么？
- 源在等待要求的副本确认时超时，状态表随后显示半同步运行状态为 OFF。此时看见客户端成功回执，怎样判断？
- 要回答“启用半同步的源现在是否正在以半同步方式运行”，哪个观测更直接？
- 对同一源、同一计数周期采样，无重启或计数重置。只看下面的增量，能得出什么？
- 有人因“平时开着半同步”就要把一台未核对的副本标成可切流。哪一项是严谨的评审意见？

参考：[Oracle MySQL 8.4 · 半同步复制的确认与等待点](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/replication-semisync.html) · [Oracle MySQL 8.4 · 半同步状态与计数器](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/replication-semisync-monitoring.html)

### 6.9 用 GTID 集合区分收到和执行

判断已知源端事务集合是否被副本执行集覆盖，并说清这项判断不能证明什么。

- GTID 是事务标识，不是时间戳。以常见的无标签格式为例，来源 UUID:1-5 表示该来源的 1 至 5 号事务。比较时要连来源、区间和可能的空洞一起看；不是比较字符串，也不是只比最大编号。
- SHOW REPLICA STATUS 中，Retrieved_Gtid_Set 描述该通道已经接收过的 GTID（看见事务标识不代表已收完整笔事务）；Executed_Gtid_Set 对应本服务器的 @@GLOBAL.gtid_executed，并非只含这个通道。Auto_Position: 1 指使用 GTID 自动定位，不代表已经追平。
- 取一个明确时刻的源端集合做检查点，GTID_SUBSET(检查点, 副本执行集) 为 1 才表示该集合被覆盖。这不是两端此刻完全相等，更不是逐表逐行的内容校验。
- GTID_SUBTRACT(C, E) 列出检查点 C 中存在、执行集 E 中没有的事务；交换参数得到的是另一份清单。各来源 UUID 的区间分别做差，不能用另一来源的同号事务抵数。
- 源的 gtid_purged 是 gtid_executed 的子集：这些标识仍在执行历史中，但本机现存 binlog 没有相应事务。自动定位协商的是要补发哪些事务，不能根据标识重建已不存在的日志事件。

**练什么（8 题）：**
- 这台并行应用的练习副本未要求按源顺序提交。S 是虚构源 UUID 的简写，不是 SQL 字面值。源端检查点是 S:1-8。副本的摘录说明什么？
- 把源端 11:00 的非空检查点记为 C，副本当前全局执行集记为 E。只需证明“C 中每个 GTID 都在 E 中”，应要求哪个条件？
- 11:02 确认 E 已覆盖源端 11:00 的检查点。源端一直可能有新的提交。报告应该写到哪一步为止？
- 要列出源检查点 C 中副本执行集 E 尚未覆盖的每个 GTID。按来源分别求 GTID_SUBTRACT(C, E)，结果是什么？
- 一台源实例正常清理了旧 binlog。关于 A:12，哪句话同时符合下面两个全局变量？
- 自动定位报错 ER_REPLICA_HAS_MORE_GTIDS_THAN_SOURCE 检查的是当前源自己 UUID 下的额外事务。两台副本中，哪台的记录符合这个条件？
- 副本重新连接时使用 GTID 自动定位。源保留全部事务，接收集中的事务均已完整写入本通道的 relay log。源需要发送哪一段？
- 另一条通道自动定位失败。源的较新 binlog 仍在；是哪一段历史让这次连接无法仅靠当前源追平？

参考：[MySQL 8.4：GTID 格式与集合](https://dev.mysql.com/doc/refman/8.4/en/replication-gtids-concepts.html) · [MySQL 8.4：自动定位](https://dev.mysql.com/doc/refman/8.4/en/replication-gtids-auto-positioning.html) · [MySQL 8.4：状态里的两个 GTID 集合](https://dev.mysql.com/doc/refman/8.4/en/show-replica-status.html) · [MySQL 8.4：GTID_SUBSET 的参数方向](https://dev.mysql.com/doc/refman/8.4/en/gtid-functions.html) · [MySQL 8.4：GTID_SUBTRACT 的差集方向](https://dev.mysql.com/doc/refman/8.4/en/gtid-functions.html#function_gtid-subtract) · [MySQL 8.4：gtid_purged 与已执行集合](https://dev.mysql.com/doc/refman/8.4/en/replication-options-gtids.html#sysvar_gtid_purged)

### 6.10 延迟读数为 NULL、0 或正在倒计时

把 Seconds_Behind_Source 与线程、检查点、配置延迟一起读，不把秒数当作一致性检测。

- Seconds_Behind_Source 是应用侧基于事件时间戳的延迟估计，不是对源端的实时逐笔核对。receiver 取数慢时，applier 追上已收到的事件也可能显示 0，源端仍可能有未送达事务。
- 在 MySQL 8.4，applier 没运行，或 applier 已读尽 relay log 且 receiver 没运行，延迟可为 NULL（未定义）。不可把 NULL 改填成零；反过来，单凭 NULL 也不能判定网络故障。
- 有意延迟应用的副本仍可接收事件。SQL_Delay 表示配置的最少延迟秒数；SQL_Remaining_Delay 在为指定延迟等待时给出剩余秒数，不处于这种等待时为 NULL。它和 Seconds_Behind_Source 不是同一字段。
- 读趋势先对齐实例、通道、源文件及采样窗口；即使是同一文件，位置差也是字节数，不是积压事务数或剩余时间。

**练什么（7 题）：**
- 监控只摘出了这三项。哪条解释既符合 8.4 又不猜故障原因？
- 两个线程都显示 Yes，Seconds_Behind_Source 为 0。源端检查点包含事务 T，副本当时的接收集和执行集均不含 T。哪项能同时解释这些证据？
- 这是故意延迟应用的练习通道。300 和 42 分别说明什么？
- 两个样本相隔整 10 秒，属于同一通道、同一源日志文件，期间没有重启。哪种表述既能用上两个时点，又没有把字节当时间？
- 告警只说 Relay_Log_Space 比一小时前大。要定位“应用慢”还是“保留的文件更多”，先补什么？
- 源和副本的时钟差在接收线程运行期间发生跳变；同一时段 Seconds_Behind_Source 出现尖峰。怎样核实？
- 读写分离应用要求刚写入的订单对同一用户立即可见。业务已持有该事务 GTID，且此副本没有复制过滤。比“延迟看似很小就读副本”更可靠的是哪条约定？

参考：[MySQL 8.4：Seconds_Behind_Source 的定义和限制](https://dev.mysql.com/doc/refman/8.4/en/show-replica-status.html) · [MySQL 8.4：延迟复制与等待倒计时](https://dev.mysql.com/doc/refman/8.4/en/replication-delayed.html)

### 6.11 只读副本、热备份和恢复点不是一回事

按“能否分担读、是否留有旧状态、能否接续复制”三个问题评审备份与扩副本计划。

- read_only 和 super_read_only 用来约束来自客户端的持久数据写入，后者约束更严；它们不拦复制应用线程。只读副本依旧会随源变化，因此不是冻结的历史副本。
- 热备份（在线备份）说的是备份采集时服务仍在运行，不等于“有一台热备副本”。可以从副本采集以减轻源的负担，但产物仍须一致、独立保留，并通过隔离恢复演练验证。
- 把一致备份作为新副本的起点时，除了基线还要知道与其对应的 GTID 集合或日志坐标，并确认所需后续日志仍可用。要回到历史时刻，则需目标之前的可恢复基线以及从基线到目标连续可用的增量记录；在线副本的当前状态不能补上缺口。
- RPO 是能容许缺失的数据窗口，RTO 是恢复服务可容许的时间。用同一次恢复演练分别给出证据。

**练什么（7 题）：**
- 两次查看的是同一台副本。为何开启只读保护，执行集仍在增长？
- 计划用一次在线备份新增练习副本，不影响现有副本。本题只评审材料，不实施操作。哪份材料最能证明“起点明确且能接续”？
- 09:15 源上的错误业务变更也传到了副本。13:00 才发现，目标是核验 09:14 的状态。哪种准备真正针对这个目标？
- 恢复演练拿到两份材料：一份是可重建对象和数据的逻辑导出，另一份是由备份工具制作的物理备份。评审时应该怎样区分？
- 假设基线已在隔离环境验证，且映射到源日志 41 的末尾。要复原到日志 43 中某事务之前，目前还缺哪项关键证据？
- 从副本做了 14:00 的一致性备份。源端一直在写入，业务希望评价这份备份的恢复点。应如何记录？
- 一次隔离恢复演练有以下独立结果。应如何向值班人员交接？

参考：[MySQL 8.4：read_only 与 super_read_only](https://dev.mysql.com/doc/refman/8.4/en/server-system-variables.html) · [MySQL 8.4：在线备份与时间点恢复](https://dev.mysql.com/doc/refman/8.4/en/backup-types.html) · [MySQL 8.4：从副本做备份](https://dev.mysql.com/doc/refman/8.4/en/replication-solutions-backups.html) · [MySQL 8.4：源根据 GTID 确定要补发的事务](https://dev.mysql.com/doc/refman/8.4/en/replication-gtids-auto-positioning.html) · [MySQL 8.4：使用二进制日志进行时间点恢复](https://docs.oracle.com/cd/E17952_01/mysql-8.4-en/point-in-time-recovery.html)

### 6.12 夜班交接：结算批次 B17 为什么还显示待结？

沿一次报表读旧事件，把请求追到具体副本、通道、worker 和阻塞事务；交班时分别说明复制追到哪里、报表看到了什么、哪些事还没有验证。

- 这是 MySQL 8.4 异步复制的纸面推演。摘录均为虚构，时间统一为 UTC；R7、S 等是不同实例 UUID 的简写，T 是一笔事务 GTID 的简写。只读题内证据，不连接实例或实施变更。
- 读池名不等于实例身份。把请求命中的副本 UUID 与该副本上的 Channel_Name、Source_UUID 配成一组，再把带日期的 Last_IO_Error_Timestamp、Last_SQL_Error_Timestamp 放回各自的采样窗口。
- 并行应用时，coordinator 从 relay log 分派事务，worker 执行。SERVICE_STATE=ON 也包括空闲线程。要定位锁等待，先从目标通道上正在应用那笔事务的 worker 取 THREAD_ID，再对照 data_lock_waits 中请求方和阻塞方。
- 同一个 worker 重试同一笔事务，不是重复提交，也不是跳过。在途重试次数、最近导致线程停止的错误、最近完成应用的事务是三个不同的观察量。
- 源端提交边界、副本应用位置、报表事务的读视图可能各有各的时间。交接单应写明证据覆盖的时刻和业务范围；历史恢复能力另看独立备份、后续日志和隔离恢复验证。

**练什么（8 题）：**
- 02:10｜源上已结算的批次 B17 在报表里仍为待结。另一位同事在同一个读池看见了新值。哪份复制状态才属于这次读旧请求？
- 02:11｜R7 的 ledger 通道曾报过连接失败和重复键。12 月 2 日 B17 读旧时，哪项判断能同时解释归档和现场采样？
- 02:12｜结算回执把 B17 对应到事务 T。要判断 R7 上应用 T 的线程是否在等锁，拿哪个编号去匹配 data_lock_waits.REQUESTING_THREAD_ID？
- 02:13｜R7 的 ledger worker 正在应用 B17，值班员发现两个长事务。哪一个有直接证据阻塞了这笔应用？
- 02:14｜R7/ledger 上负责 B17 的 worker 出现了 1205。有人要把它记成“应用线程已报错停止”。同一 worker 的这份记录支持哪句话？
- 02:16｜阻塞 B17 的会话按原流程自然结束。业务问“追到哪个批次了”，哪句既用上了应用进度，又没有夸大恢复范围？
- 02:17｜R7 已应用 B17 的结算事务，但原报表仍读到“待结”。要不要据此重新报复制停滞？
- 02:20｜结算组问 B17 是否可结案；审计组另问能否还原结算前的 02:07。留给下一班哪条记录最有用？

参考：[MySQL 8.4：通道身份、最近错误时间与应用坐标](https://dev.mysql.com/doc/refman/8.4/en/show-replica-status.html) · [MySQL 8.4：协调线程的调度状态](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-applier-status-by-coordinator-table.html) · [MySQL 8.4：worker 的线程标识、当前事务与重试](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-replication-applier-status-by-worker-table.html) · [MySQL 8.4：InnoDB 锁的请求方和阻塞方](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-data-lock-waits-table.html) · [MySQL 8.4：活动事务的标识、开始时间与当前语句](https://dev.mysql.com/doc/refman/8.4/en/information-schema-innodb-trx-table.html) · [MySQL 8.4：应用线程重试事务的条件与上限](https://dev.mysql.com/doc/refman/8.4/en/replication-options-replica.html) · [MySQL 8.4：InnoDB 一致性非锁定读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [MySQL 8.4：基线与时间点恢复](https://dev.mysql.com/doc/refman/8.4/en/point-in-time-recovery.html)

## 7. Nginx：跟一条请求走完值班交接

固定教学实例监听 127.0.0.1:18080，站点名为 edge.academy.test。材料均为合成终端回放，不连接站点。先认清二进制和配置，再解释路由与日志，最后判断是否到了获准重载的时机。

### 7.1 这份配置能通过检查吗？

按问题选择 -v、-V、-t 或 -T，分清二进制版本、磁盘配置与正在服务的配置。

- 本课固定用同一 nginx 二进制、前缀 /srv/academy/nginx/ 和入口 conf/nginx.conf。-v 报这个二进制的版本；-V 还列编译器与构建参数。二者都不向运行中的 master 查询版本。
- -t 检查语法并尝试打开配置引用的文件，不切换 worker。-T 自 1.9.2 起可用：做同样检查，还把配置文件内容（包括 include 的文件）写到标准输出。只需通过与否时用 -t；不要将 -T 全文贴进工单。

**练什么（3 题）：**
- 交接单只缺「本机准备调用的 nginx 版本号」，不需要配置内容或编译参数。哪条输出最少？
- 值班记录只包含下面这次调用。此时能签字确认哪一项？
- 公共工单只问候选配置是否通过检查。配置里还有站点内部细节，交接人该附什么？

参考：[Nginx 命令行选项：前缀、配置检查及版本边界](https://nginx.org/en/docs/switches.html)

### 7.2 从 Host 推到上游实际收到的路径

先按监听地址和 Host 选 server，再按 URI 选 location，最后判断 proxy_pass 是否替换前缀。

- 这里只讨论普通 HTTP、同一监听端口、精确 server_name。没有匹配的名称时使用该地址和端口的默认 server。示例没有正则、嵌套 location、rewrite 或内部跳转：精确匹配优先，否则取最长匹配前缀。
- 在普通前缀 location 中，proxy_pass 带 URI 时，用这个 URI 替换规范化请求路径中匹配 location 的部分；只写上游地址、不带 URI 时，未改写的原请求 URI 传给上游。斜杠在这里是路径的一部分。

**练什么（3 题）：**
- 回放中所有 HTTP 请求都发往 127.0.0.1:18080。要验证 edge.academy.test 的精确就绪路由，应选择哪一次请求？
- 请求已经选中正确的 server。按这份候选配置，上游收到的路径是哪一个？
- 只在目标 server 新增 location /api/public/，其余仍为 /、/api/ 和 = /ready。无正则或改写。要审核 /api/public/guide 由哪个块处理，应读哪一段？

参考：[Nginx：请求如何选择虚拟主机](https://nginx.org/en/docs/http/request_processing.html) · [HTTP 核心模块：location 匹配规则](https://nginx.org/en/docs/http/ngx_http_core_module.html#location) · [代理模块：proxy_pass 带与不带 URI](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass)

### 7.3 一次 502 能说明多少？

用访问日志确认请求结果，用错误日志缩小失败阶段，不凭状态码断言根因。

- 教学代理路由把访问日志格式限定为 $status 和 $upstream_status：前者是发给客户端的状态，后者记录上游阶段状态；重试时可能有多个值，未选出上游时也可能记为 502。两个字段相同不一定表示收到了上游的 HTTP 响应。
- access_log 适合按时间窗和路由统计结果，error_log 记录达到配置级别的诊断消息。题中只给合成计数或分类，用同一目标、时间窗和请求关联标记对照，不导出原始行。

**练什么（8 题）：**
- 现在只统计这个站点已完成的代理请求里，最近 20 条有几条返回 502。已有只含两列状态的教学日志，应选哪种取数方式？
- 哪一项既利用了现有证据，又没有把猜测写成根因？
- 同一窗口的访问摘要有三条 502，但手头的错误摘要只有连接失败这一类，计数为零。下一步先补哪项证据？
- 交接单分三栏：对客户端返回 502 的请求数、上游栏出现过 502 的请求数、上游栏中 502 值的总个数。按顺序应填什么？
- 上游池还有备用节点，这次 GET 却只有一个上游状态。按生效配置，为什么不矛盾？
- 为什么客户端可以同时记录 HTTP 200 和下载不完整，即使代理池还有可用上游？
- 一笔教学 POST 收到 504。若有人打算把它登记为「应用肯定没处理」，哪条复核意见最准确？
- 要在时间线上区分「同组换节点」和「内部跳转后换上游组」。下面哪条与分隔符和路由记录都相符？

参考：[访问日志：access_log、log_format 与 $status](https://nginx.org/en/docs/http/ngx_http_log_module.html) · [错误日志：位置和严重级别](https://nginx.org/en/docs/ngx_core_module.html#error_log) · [上游变量：$upstream_status 与无法选择上游的情况](https://nginx.org/en/docs/http/ngx_http_upstream_module.html#var_upstream_status) · [代理：连接、响应头等不同失败条件](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream)

### 7.4 获得审批后，怎样交接一次重载？

区分检查、重载与重启，能从 master 和两代 worker 的行为判断还缺哪些验收证据。

- 本实例由同一 master 管理，PID 文件固定为前缀下 logs/nginx.pid。只有目标、PID 归属、候选配置、审批窗口及回退方案均核对后，维护者才可请求 reload；它是变更，不是预览。
- 收到重载信号后，master 检查并尝试应用配置；若无法应用则继续使用旧配置。成功时启动新 worker，旧 worker 不再接新连接，服务完已有客户端后退出。restart 是停止再启动服务，不是这次配置交付的同义词。

**练什么（3 题）：**
- 目标和 PID 已核对，候选版本已冻结，-t 通过，审批只允许在当前窗口平滑应用这份配置。哪项动作符合这张变更单？
- 下面是批准重载后的同一实例。哪种解读与进程交接机制一致？
- 维护者成功发出重载请求，但 master 记录「新监听套接字打开失败，保留旧配置」。旧路由仍可用。怎样填写结果？

参考：[Nginx 控制：HUP、回退和 worker 交接](https://nginx.org/en/docs/control.html) · [命令行：-s reload 与 -t](https://nginx.org/en/docs/switches.html)

## 8. Redis：从一个键查到实例状态

回放固定为 Redis Open Source 7.2 教学主节点、/run/academy/redis.sock、DB 0。题中的命令是 Redis 会话语句，样件、计数和终端输出均为合成材料，不建立连接。单键命令查 DB 0 的键；INFO 和慢日志描述实例，不按当前数据库隔离。

### 8.1 先认类型，再读字段和剩余寿命

在不取整份数据的前提下，分别回答键是否存在、是什么类型、还有多久过期。

- 对一个已知键，EXISTS 返回 0 或 1；TYPE 返回类型，键不存在时为 none。GET 读字符串；HGET 从 hash 取一个指定字段，字段或键不存在都可能返回 nil。
- TTL 用秒，PTTL 用毫秒。从 Redis 2.8 开始，-1 表示键存在但未设过期，-2 表示键不存在。2.6 及更早版本的 TTL 用 -1 同时表示这两种情况。读取之间状态也可能变化。

**练什么（6 题）：**
- TYPE academy:catalog 已返回 hash。只需核对公开样件的 edition 字段，应发送哪条？
- 在这份 7.2 回放中，两次查询各自说明了什么？
- HGET academy:catalog edition 返回 nil。样件在两次读取间保持不变；只想区分「键不存在」与「hash 存在但没有这个字段」。选哪条最直接？
- 采样器想把 TTL 不大于零的键全部标为「已不存在」。下面同一键的哪两次判定应当不同？
- 盘点脚本把两个名字组装成了三个参数。仅凭这一次回复，哪份去重后的盘点结论成立？
- 三个字段读取都没显示可见字符。若要区分空字符串、缺字段和命令不适用，应如何给这三条结果分类？

参考：[EXISTS：按键计存在数](https://redis.io/docs/latest/commands/exists/) · [TYPE：类型与 none](https://redis.io/docs/latest/commands/type/) · [GET：字符串值](https://redis.io/docs/latest/commands/get/) · [HGET：单字段及空回复](https://redis.io/docs/latest/commands/hget/) · [TTL：秒与 2.8 的返回值变化](https://redis.io/docs/latest/commands/ttl/) · [PTTL：毫秒](https://redis.io/docs/latest/commands/pttl/)

### 8.2 读懂 SCAN 回放：空页不是终点

用服务端游标判断一次迭代的起止，解释 COUNT、重复项和非快照边界。

- SCAN 自 2.8.0 可用。这里仅解读专用小型教学 DB 里预先合成的几页，不对任何实例做遍历。一次完整迭代以 0 开始，每次接回上次返回的游标，返回 0 才结束。游标不是页号。
- MATCH 过滤返回的键，不是权限或资源消耗边界。COUNT 是工作量提示，不保证页长；允许空页、允许重复。整个迭代期间持续存在的匹配键至少会出现一次，期间新增、删除的键不保证。

**练什么（3 题）：**
- 审核回放记录，只核对下一页的输入游标。记录员应填哪一个？
- 录制的最后一页返回游标 0，同时带回一个键。清单收尾时应如何处理？
- 两页之间样件有增删。交接人想把一轮去重后的结果当作「10:00 整 DB 0 的精确快照」。应怎样描述这份材料？

参考：[SCAN：完整迭代、保证、MATCH 与 COUNT](https://redis.io/docs/latest/commands/scan/)

### 8.3 把内存、命中计数和复制状态分开

按问题挑选 INFO 小节，区分当前量与累计量，用两次采样计算指定窗口的命中比例。

- INFO server 的 redis_version 是服务端版本，不是 redis-cli 的版本。INFO memory 的 used_memory 是分配器为 Redis 分配的字节数；used_memory_rss 是操作系统所见的常驻内存，不等于键值有效载荷。
- INFO stats 的 keyspace_hits / keyspace_misses 是累计查找计数；同一实例、无重置时用增量算窗口比例。INFO replication 用于角色与复制链路。字段随角色和版本而变：未知字段可忽略，缺字段不当作数值零。

**练什么（3 题）：**
- 要比较分配器字节数和操作系统所见常驻量，不取键值或客户端清单。选哪个小节？
- 同一实例未重启，计数未重置。10:00 至 10:05 的键查找命中率是多少？
- 采集模板要求 master_link_status，但教学主节点的 INFO replication 只显示 role:master、connected_slaves:1 等字段。应怎样记录？

参考：[INFO：server、memory、stats、replication 章节与字段兼容性](https://redis.io/docs/latest/commands/info/)

### 8.4 慢日志测量的是哪段时间？

只用条数和合成耗时摘要解释服务端执行时间，避免披露参数或把网络等待归给 Redis 执行。

- SLOWLOG LEN 返回当前保留条数，受慢日志阈值和最大长度影响；不是自启动以来所有慢请求的总数。已达容量时新条目可能替换旧条目。
- 慢日志耗时单位为微秒，只计命令执行，不计与客户端通信等 I/O。慢日志详情可能含命令参数和客户端信息；此处只读预先合成的条数与耗时摘要，不展示原始条目。

**练什么（5 题）：**
- 交接单只允许写「当前保留几条慢日志」，不需要命令参数。选什么？
- 同一个合成请求有两种计时。仅据这些值能写下哪项结论？
- 已知保留上限为 8，前后两次 SLOWLOG LEN 都为 8，中间没有重启。能否据此报告「这段时间没有新增慢命令」？
- 交接表已登记第一批条目。只登第二批里此前没登记的条目，又不取命令参数，应追加哪些 ID？
- 同事想用慢日志的中位数填写「这 100 次调用的服务端执行耗时中位数」。根据两张完整的对账表，能填到什么精度？

参考：[SLOWLOG LEN：当前长度与保留上限](https://redis.io/docs/latest/commands/slowlog-len/) · [SLOWLOG GET：执行耗时、单位与条目字段](https://redis.io/docs/latest/commands/slowlog-get/)

### 8.5 副本在线，不等于有昨天的备份

区分 RDB、AOF、本地持久化状态和异步复制，明确恢复到某时点还缺哪些证据。

- RDB 保存某一时点的数据集；AOF 记录写操作供重放，耐久程度与同步策略有关。INFO persistence 中的最近保存状态属于本机进程视角，不表示另处留有可用历史副本。
- Redis 默认异步复制；主节点上的逻辑错误也可能传播给副本。INFO replication 的连接、偏移等适合评估复制，不证明备份保留、可读性或实际恢复结果。

**练什么（3 题）：**
- 只确认教学主节点报告的 AOF 是否启用、上次后台 RDB 保存状态是什么，不触发新的保存。读哪一项？
- 以下为同一实例的两个小节。根据这份回放，哪项结论有证据？
- 业务要证明能找回昨天 09:00 的状态，今天的错误写入已同步到副本。应向备份负责人索取什么？

参考：[Redis 持久化：RDB、AOF 与备份](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/) · [Redis 复制：异步传播与边界](https://redis.io/docs/latest/operate/oss_and_stack/management/replication/) · [INFO：persistence 与 replication 各自的观测项](https://redis.io/docs/latest/commands/info/)

## 9. Kafka：从分区副本查到消费进度

交接一套虚构的本机 Kafka 4.2 教学集群。Kafka 4.x 只支持 KRaft，不再支持 ZooKeeper 模式。你获准查看 academy-events、普通消费组 academy-reader 及相关元数据。命令和输出均为纸上练习：不连接集群，不生产或试消费消息，不改组位移。

### 9.1 分清两种 leader

给定一个 broker 入口，分别找出业务分区的 leader 和元数据 quorum 的 leader。

- topic 是一组具名的分区日志；offset 标识分区内的位置，不是整个 topic 的全局序号。broker 承载分区副本，一个分区在有 leader 时由一个 leader 副本负责写入。
- --bootstrap-server 指定发现集群的起始 broker，不是把所有请求固定到它。KRaft controller 管理集群元数据；controller leader 与某个业务分区的 leader 是不同角色。

**练什么（3 题）：**
- 工单要填 academy-events 每个分区的编号、leader 和副本 broker。哪条只读命令直接给出这张表？
- 值班员只截取了以下字段。哪条记录能直接写进交接单？
- 交接会上有人认为两个 leader 编号不一致就是故障。如何答复？

参考：[Apache Kafka 4.2：查看 topic、分区与副本](https://kafka.apache.org/42/getting-started/quickstart/) · [Apache Kafka：从 4.0 起只支持 KRaft](https://kafka.apache.org/42/getting-started/upgrade/#upgrading-servers-to-401-from-any-version-33x-through-39x) · [Apache Kafka 4.2：元数据 quorum 状态](https://kafka.apache.org/42/operations/kraft/#metadata-quorum-tool)

### 9.2 判断副本不足，不猜故障原因

比较 Replicas、Isr 与 min.insync.replicas，把同步副本不足和没有 leader 区分开。

- Replicas 是分配到该分区的副本所在 broker；Isr 是当前被认定为同步的副本集合，包含正常工作的 leader。它是成员集合，不是落后多少字节或多少秒。
- 本关没有副本重分配。ISR 少于分配副本数是 under-replicated；这不等同于低于 min.insync.replicas。讨论要求 acks=all 的写入时，要另外对照最小 ISR 门槛。

**练什么（3 题）：**
- 已固定命令为 kafka-topics.sh 对 academy-events 做 --describe。只想列出同步副本不足的分区，应追加什么？
- 在这次采样中，哪个 broker 上的副本仍在分配表内，却不在同步集合内？
- 同事说“少了一个 ISR，所以所有写入都失败了”。按现有证据，怎样答复？

参考：[Apache Kafka 4.2：复制与 ISR](https://kafka.apache.org/42/design/design/) · [Apache Kafka 4.2：min.insync.replicas](https://kafka.apache.org/42/configuration/topic-configs/#min.insync.replicas) · [Apache Kafka 4.2：topic 描述与副本分配](https://kafka.apache.org/42/operations/basic-kafka-operations/)

### 9.3 用位移差交接消费进度

按组、topic 和分区读提交位置与末端位置；区分积压趋势、处理耗时和成员分配。

- 组的 CURRENT-OFFSET 是已提交的恢复位置（下一次从哪里继续），不是应用此刻的内存位置。数值有效时，LAG = LOG-END-OFFSET − CURRENT-OFFSET；缺失值不作零处理。
- lag 的单位是 offset 差，不是毫秒。压缩或事务等因素会使可见记录的 offset 不连续，位移差也不一定等于可交付消息条数。用只读管理查询比较同一组同一分区，不加入组或重置位移。

**练什么（8 题）：**
- 现场不能加入 academy-reader，只要这个组各分区的提交位置和 lag。选哪项？
- 如何准确解释分区 1 这一行？
- 两次交班采样都记录了同一组、同一分区。下列哪项值得报告？
- 再均衡后 B 接管同一分区。若用有效的组提交位置恢复，哪些已在下游留有回执的 offset 可能再次交给 B？
- 组级看板两次都报总 lag 为 50。要定位本窗口差距扩大的分区，交接单应点名哪一个？
- 报表必须区分「已知分区的 lag 小计」和「整个组的 lag 合计」。下面该如何填？
- 恢复位置正好落在压缩留下的 offset 空洞中。按这份静态清单，恢复后最早可交付的记录和报表上的 lag 分别是什么？
- 交接人想把 10:02 的 lag 告警归到某个成员名下。仅凭这些不同时间的采样，应怎样标注归属？

参考：[Apache Kafka 4.2：消费组与位移列](https://kafka.apache.org/42/operations/basic-kafka-operations/#managing-consumer-groups) · [Apache Kafka 4.2：KafkaConsumer 的当前位置与提交位置](https://kafka.apache.org/42/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html)

### 9.4 区分主题覆盖值和继承值

用配置的作用域与来源解释保留策略，不把某一行配置误报成实际删除事件。

- kafka-configs.sh 的 --entity-type topics 与 --entity-name 一起限定主题。--describe 默认查该实体的动态覆盖项；--describe --all 包括默认或继承的配置，按需读对应行及来源。
- cleanup.policy=delete 时，retention.ms 约束基于时间的日志段保留；清理以段为单位，还可能受大小限制影响。它不是每条记录精确到期的倒计时，也不是消费组的处理超时。

**练什么（3 题）：**
- 交接单只要 academy-events 自己的动态覆盖项，不要继承的默认值。选哪条？
- 如何解释这项覆盖？
- 另一班次核对同一主题时，动态覆盖列表中没有 retention.ms。该怎么查证？

参考：[Apache Kafka 4.2：topic 配置、覆盖与默认值](https://kafka.apache.org/42/configuration/topic-configs/) · [Apache Kafka 4.2：retention.ms 的单位及作用](https://kafka.apache.org/42/configuration/topic-configs/#retention.ms) · [Apache Kafka 4.2：配置读取的授权](https://kafka.apache.org/42/security/authorization-and-acls/)

## 10. ZooKeeper：读懂节点、会话与多数派

这是独立的 ZooKeeper 3.9 教学服务，不是 Kafka 的管理入口。场景全部虚构：已授权的本机会话只观察 /academy 下的无敏感数据样本及成员配置。下文是 zkCli 提示符内的命令与模拟输出，不连接真实服务。

### 10.1 同一路径，三个不同问题

按工单需要，在直接子节点名、节点数据和状态字段三者中选对一种。

- znode 用以 / 开头的绝对路径命名。一个普通持久节点可以既有自己的数据，又有子节点；父节点的数据不是子节点内容的拼接。
- ls path 列直接子节点名，不递归读值；get path 读该节点自身的数据；stat path 读状态而不显示数据正文。需要值和状态才用 get -s。权限看具体节点的 ACL，不能由父节点的权限推导子节点的权限。

**练什么（3 题）：**
- 工单只要 /academy/services 下的直接子节点名，不需要后代或节点正文。在本机教学 zkCli 中选哪条？
- 怎样把这两次读取写成一条不越界的结论？
- 值班员要记录 reader 的数据长度、版本和孩子数，但不应把正文带到交接单。最合适的是？

参考：[Apache ZooKeeper 3.9.4：zkCli 命令与输出示例](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html) · [Apache ZooKeeper：数据模型与 znode](https://zookeeper.apache.org/doc/r3.9.4/zookeeperProgrammers.html#ch_zkDataModel)

### 10.2 用版本号和 zxid 还原先后

识别数据、子节点列表和 ACL 的版本；把节点内计数与事务顺序分开。

- dataVersion 是该节点数据的版本，cversion 是直接子节点列表的变更计数，aclVersion 对应 ACL 版本。numChildren 则是当前直接子节点数；增删过孩子后两者未必相等。
- zxid 是 ZooKeeper 事务标识，用于比较同一 ensemble 历史中的变更顺序。cZxid 记创建，mZxid 记最近的数据变更，pZxid 记最近的直接子节点列表变更。zxid 不表示耗时。

**练什么（3 题）：**
- 在同一次读取里核对 /academy/mode 的教学标签及对应的数据版本，避免拼接不同时刻的两份样本。选哪条？
- 这份状态支持以下哪项判断？
- 同事复盘一次已结束的条件写入。只读值班员应怎样解释冲突？

参考：[Apache ZooKeeper 3.9.4：zkCli 命令与输出示例](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html) · [Apache ZooKeeper：事务顺序、版本与 Stat 字段](https://zookeeper.apache.org/doc/r3.9.4/zookeeperProgrammers.html#sc_zkStatStructure)

### 10.3 临时节点随会话，普通 watch 只通知一次

区分断线和会话过期，按节点数据或子节点列表选择 watch，收到通知后重读。

- 普通临时节点（ephemeral znode）由一个会话持有，不能有子节点。连接短暂中断不等于会话过期；会话关闭或被服务端判定过期后，它持有的临时节点会被删除。
- get -w 读数据并登记数据 watch，ls -w 读子节点名并登记子节点 watch。这里讨论普通的一次性 watch，不是持久 watch。事件是重新读取的提示，不含新值，也不能重放每一次中间变化。

**练什么（7 题）：**
- 要先取得 /academy/workers 的当前成员名，再在本会话登记一次直接子节点列表变化通知。选哪条？
- 要继续观察名单，收到这条事件后应该怎样读它？
- 教学调度器有一个普通临时注册节点。根据这段既有记录，怎样解释短暂断线？
- 为什么观察者已经看到注册节点消失，创建者却是稍后才收到 Expired？
- 观察者重连后没有收到节点创建通知。这是否足以推翻另一份记录所说的「该路径曾短暂存在」？
- 两份 Stat 里的路径和业务标签相同，但能否把它们视为同一个一直存活的普通临时注册？
- 观察者登记了一个普通子节点 watch。以下四种独立的变动中，哪一种会触发这个 watch 的 NodeChildrenChanged？

参考：[Apache ZooKeeper 3.9.4：zkCli 命令与输出示例](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html) · [Apache ZooKeeper：会话生命周期](https://zookeeper.apache.org/doc/r3.9.4/zookeeperProgrammers.html#ch_zkSessions) · [Apache ZooKeeper：watch 事件与保证](https://zookeeper.apache.org/doc/r3.9.4/zookeeperProgrammers.html#ch_zkWatches)

### 10.4 把成员配置和在线多数派分开

用成员角色计算普通多数派阈值，并指出单机回应不能证明什么。

- 普通等权多数派中，N 个有投票权的 participant 需要超过一半能相互通信；observer 不投票。config 返回成员配置，不是当前可用成员清单。
- ruok 是受 4lw.commands.whitelist 限制的服务端四字命令，不能假定环境已启用。即使返回 imok，也只说明目标进程在对应端口响应，不证明已加入 quorum。不要为练习放开白名单；zkCli 的 stat path 是节点元数据查询，不是同名四字命令。

**练什么（4 题）：**
- 已有获得授权的教学 zkCli 会话。只读 ensemble 的配置成员及其 participant/observer 角色，用哪个命令？
- 这是普通、等权、无分组的成员配置。仅据角色，提交事务的多数派最少要多少有投票权的成员？
- 已知一份监控采样来自允许 ruok 的教学节点，另一节点按环境策略未放行。哪条交接结论最可靠？
- 两侧都有能响应的进程。仅按这次分隔后的连通关系，哪一侧具备形成提交多数派的票数？

参考：[Apache ZooKeeper 3.9.4：zkCli 命令与输出示例](https://zookeeper.apache.org/doc/r3.9.4/zookeeperCLI.html) · [Apache ZooKeeper：服务端四字命令及 ruok 的限制](https://zookeeper.apache.org/doc/r3.9.4/zookeeperAdmin.html#sc_4lw) · [Apache ZooKeeper：部署与多数派](https://zookeeper.apache.org/doc/r3.9.4/zookeeperAdmin.html) · [Apache ZooKeeper：不参与投票的 observer](https://zookeeper.apache.org/doc/r3.9.4/zookeeperObservers.html)

## 11. 基础排障 · 从现象到证据

像值班一样练思路：先确认影响范围与时间，再选能区分两种解释的证据。所有输出均为教学样例。

### 11.1 故障从什么时候开始？

把告警时间、进程状态和错误日志放在同一条时间线上。

- 当前正常不能证明过去没有失败。先统一时区、服务名、时间窗口。
- 日志缺失也可能是权限、保留策略或时区问题，不等于没有故障。

**练什么（3 题）：**
- UTC 主机上的 app.service 在 10:04 报错。只想查看本次启动中该服务从 10:00 到 10:05 的日志，哪个条件最完整？
- 排查 09:55 的告警。下面的 10:10 查询只支持哪条结论？
- 故障发生后主机已重启；已确认保留了上一次启动的 journal。哪条最直接定位前一轮启动的服务日志？

参考：[systemd · journalctl](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html) · [systemd · systemctl](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)

### 11.2 明明有空间，为什么写不进文件？

区分数据块、inode 与目录占用，确认查看的是目标挂载点。

- df 按文件系统统计；du 沿可见目录树统计，两者的对象和口径不同。
- 先问目标路径在哪个挂载点；检查根分区不能代表另一个独立数据卷。

**练什么（3 题）：**
- 目标程序不能创建新的小文件。哪个线索最值得先核实？
- 日志写入 /srv/app/log，此路径位于独立挂载点。要查承载它的文件系统可用数据块，选哪条？
- 同一次排查中，df 与 du 的数字不一致。接下来最稳妥的做法是什么？

参考：[GNU Coreutils · df](https://www.gnu.org/software/coreutils/manual/html_node/df-invocation.html) · [GNU Coreutils · du](https://www.gnu.org/software/coreutils/manual/html_node/du-invocation.html)

### 11.3 负载高，就一定是 CPU 不够吗？

把容量、利用率与任务等待区分开，避免单次快照误判。

- Linux load average 包括可运行任务和不可中断等待任务，不是 CPU 百分比。
- PSI 指标需要内核支持；avg10 等是时间窗口，total 则是累计的微秒数。

**练什么（3 题）：**
- 负载均值上升，只根据下面的读取能得出什么？
- 启用 PSI 的 Linux 主机给出下列读数。avg10=12.00 在这里表示什么？
- 告警写着“内存压力升高”。希望查的是内存资源争用导致的停滞，而不是磁盘容量。选哪项？

参考：[Linux · proc_loadavg(5)](https://man7.org/linux/man-pages/man5/proc_loadavg.5.html) · [Linux 内核 · PSI](https://docs.kernel.org/accounting/psi.html)

### 11.4 同一个请求，慢在连接还是首字节？

按 DNS、连接、TLS、HTTP 分层解释已知服务的请求结果。

- curl 计时从请求开始累计，阶段间隔要取差值。
- 应用状态码与 curl 退出状态是两件事。学习样例不实际请求地址。

**练什么（3 题）：**
- 对同一已授权 HTTPS 服务的一次无重定向请求，能作哪个保守判断？
- curl 正常输出一个 HTTP 404 页面，命令没有使用 --fail。哪项解释合理？
- 针对已知本机测试 URL，只想保留普通 GET 的 HTTP 状态码，不显示响应体。哪组 curl 参数最匹配？

参考：[curl · 手册（write-out / fail）](https://curl.se/docs/manpage.html)

### 11.5 容器是退出了，还是应用仍在报错？

先辨别观察的对象和时间窗，再看退出状态与标准输出日志。

- 以下是有权限查看的本机 Docker Engine、独立容器和可读取的日志驱动。
- ExitCode 是程序或容器的终止结果，不等于根因；不要见到非零退出就直接重启。

**练什么（3 题）：**
- 同一 Docker context 中，“docker ps” 没有看到 web。要先区分“容器已退出”和“本机不存在”，最直接选哪项？
- 看到以下一行后，哪个判断有证据？
- 已知 web 的应用把错误写到标准错误。要看最近 50 行并返回终端，不持续挂着，应该选？

参考：[Docker · container ls](https://docs.docker.com/reference/cli/docker/container/ls/) · [Docker · inspect](https://docs.docker.com/reference/cli/docker/inspect/) · [Docker · logs](https://docs.docker.com/reference/cli/docker/container/logs/)

### 11.6 K8s 服务有名字，为什么仍转不到后端？

沿 Service、选择器、后端地址与就绪状态验证，不把 DNS 成功等同业务可用。

- 场景限定：普通带 selector 的 ClusterIP Service，默认就绪行为，非 ExternalName、非手工 EndpointSlice。
- 区分 service.port、targetPort 和容器真正监听端口；名字解析正常不能证明端口正确。

**练什么（3 题）：**
- 业务 Pod 能把 api.team-a.svc 解析为预期 ClusterIP，但访问超时。哪种判断最稳妥？
- 有 team-a 的只读授权，哪条查询能列出 Service api 关联的 EndpointSlice？
- 忽略尚未同步的短暂窗口。下面两条信息最能支持优先核实什么？

参考：[Kubernetes · 调试 Service](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/) · [Kubernetes · EndpointSlice](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)

### 11.7 进程还在，为什么打不开文件或新连接？

把目标进程的描述符上限、打开的描述符和系统级指标区分开；先证实耗尽，再调查是否泄漏。

- 文件、套接字和管道都可能占用文件描述符。交互 Shell 的 ulimit 不能证明已运行服务继承了同样的值。
- 单次计数高不是泄漏证据；同一进程在相近负载下持续增长，才值得按文件类型和生命周期调查。

**练什么（2 题）：**
- 同一台练习机，下面哪些数据应当配对检查？
- 高峰时记录到 FD 数从 100 上升到 800。怎样区分正常并发和可能的泄漏？

参考：[Linux · getrlimit(2)，RLIMIT_NOFILE](https://man7.org/linux/man-pages/man2/getrlimit.2.html) · [Linux · proc_pid_fd(5)](https://man7.org/linux/man-pages/man5/proc_pid_fd.5.html)

### 11.8 定时任务“没跑”：区分触发、执行和交付

从预期触发时间追踪服务实例与业务结果，避免把没看到文件等同于调度器没触发。

- 本关假设明确采用 systemd timer，非应用内定时器或 CronJob。timer 的最近触发时间与服务的退出状态是两类证据。
- 统一时区、启动轮次、任务 ID 与观察窗口；任务进程返回 0 也不必然证明目标系统已收到结果。

**练什么（2 题）：**
- 想区分“计时器尚未触发”和“已触发但服务失败”。先读哪组材料？
- 这份证据将故障范围缩到了哪里？

参考：[systemd.timer：计时器与被激活的单元](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) · [systemctl：list-timers 与 show](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)

### 11.9 Swap 使用量高，是正在频繁换页吗？

区分已占用的交换空间、当前换入换出速率和应用是否真的受阻。

- 静态占用是存量；vmstat 后续间隔行中的 si/so 是这段时间的流量指标，不用第一行的启动以来统计代替间隔采样。
- 对齐应用延迟、MemAvailable、PSI 和换页变化；只看一个指标不能证明内存瓶颈。

**练什么（2 题）：**
- 以下是同机同一分钟的节选。哪句话可以写入交接单？
- 只知道昨晚延迟升高，只有今天早上的 free 快照。下一步最有价值的是？

参考：[procps-ng · vmstat(8)](https://man7.org/linux/man-pages/man8/vmstat.8.html) · [Linux 内核 · PSI](https://docs.kernel.org/accounting/psi.html)

### 11.10 节点 CPU 空闲，容器为何仍在等待 CPU？

将节点平均利用率与 cgroup 的 CPU 配额分开，读懂 throttling 累计计数的区间变化。

- 本关限定 Linux cgroup v2。cpu.max 为 quota period，max 表示没有本层配额上限；还可能受祖先层级约束。
- nr_throttled 与 throttled_usec 是累计值，单点绝对值不能证明当前变慢。与同容器时段内的增量、请求尾延迟交叉核实。

**练什么（2 题）：**
- 假设观测为同一 cgroup、无重建。以下读数最有力地支持哪个判断？
- 刚看到 nr_throttled=80000，但没有上一份采样。对“当前限流很重”如何处理？

参考：[Linux 内核 · cgroup v2 CPU 接口](https://docs.kernel.org/admin-guide/cgroup-v2.html) · [Kubernetes · 容器资源管理](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)

### 11.11 看到退出码 137，能否断言是 OOM？

用容器的上一次终止原因、进程退出码和资源证据分开判断。

- 137 常见于进程被 SIGKILL 后的退出表示，但仅凭这个数字不能断言由 OOM 触发。
- 内核/cgroup OOM 终止容器，与 JVM 抛出 Java 堆 OutOfMemoryError 不是同一层结论；语言堆只占进程内存的一部分。

**练什么（6 题）：**
- 记录 A 只有 exitCode，记录 B 还有 reason。哪句归因最严谨？
- 进程重启后已恢复，应如何保留证据并制定下一步？
- 告警规则按 Pod 名汇总，标题写“api 在 14:03 OOM”。同一 UID 的原始状态如下。哪句话可以直接入单？
- 同一 Pod UID、同一容器名，状态采样连续且计数未重置。要判断 15:04 那次退出是否为 OOM，应该优先找哪段已归档的状态？
- 有人在容器用量曲线上把 request 画成“必杀线”。按实例当时生效的规格和这两点读数，哪种标注准确？
- 事故单要分开填写“旧 Pod 为何离场”和“旧容器的终止原因”。旧 Pod 的留档只有以下部分，应怎样填才不混淆两者？

参考：[Kubernetes · 设置容器内存并观察 OOMKilled](https://kubernetes.io/docs/tasks/configure-pod-container/assign-memory-resource/) · [Kubernetes · 容器状态与重启](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

### 11.12 发布后 404 或 502，如何区分路由与后端？

比较请求的 Host/path、路由控制器、所选后端与应用记录，不用一个 HTTP 码猜唯一原因。

- 404 可能来自入口默认处理、应用或其他代理；502 描述代理从上游收到无效响应，并不等同于 OOM。
- 滚动期间需核对新旧 Pod 的 Ready/终止时刻、EndpointSlice 条件、网关请求与连接记录是否属于同一请求和时间窗。

**练什么（7 题）：**
- 入口记录显示的实际请求和规则如下，仅根据这些字段优先检查什么？
- 一分钟内只有少量 502，恰逢后端滚动替换。要区分连接交接与应用自身错误，应先收集哪组信息？
- 网关按标准 Ingress 路径语义处理，Host 已匹配，规则都已生效，无改写。两条请求应先去哪两个后端找对应日志？
- 同一入口只配置了下面这条业务规则，另有默认后端。两个请求路径相同但状态不同；在检查发布版本之前，哪项最值得先标出来？
- NGINX 同一请求只有一个上游组，允许重试；以下各上游列表按尝试先后顺序记录。给用户的结果和两次尝试分别是什么？
- 工单只问“请求 n41 的 404 是否由选中的应用返回”。入口与应用使用相同的唯一请求号，无重试、缓存或错误页改写。已存的三条应用摘要中，哪条能回答？
- 想按发布版本归类一条 502。网关存了当时选择的地址，盘点表却只有较晚的 IP 归属。哪份最小的只读留档能补上版本归属？

参考：[Kubernetes · Ingress 路由](https://kubernetes.io/docs/concepts/services-networking/ingress/) · [Kubernetes · Pod 终止流程](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [NGINX · upstream 响应状态与计时变量](https://nginx.org/en/docs/http/ngx_http_upstream_module.html)

### 11.13 Pod 停在 ContainerCreating：网络还是挂载？

用同一 Pod 的事件区分卷挂载失败和 sandbox 网络建立失败，而不是看到 Waiting 就归因镜像。

- ContainerCreating 是呈现给操作者的等待信息，不是根因。先读目标命名空间、对象 UID、容器与事件的准确时间。
- Node Ready 不是每个 IP 池、每次卷挂载和每个工作负载都可用的证明。多个并发错误也可能同现。

**练什么（2 题）：**
- 只根据下列事件，优先把调查落在哪一层？
- 另一 Pod 的事件明确为 FailedCreatePodSandBox，网络插件报当前 IP 池无可用地址；同节点其他老 Pod 正常。哪项最合适？

参考：[Kubernetes · 调试 Pod](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/) · [Kubernetes · 持久卷与声明](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)
