# 运维学堂 · 课程手册

共 6 门大关、52 个小关、151 道单选题。每道都有四个选项及逐项解释。

本页从当前题库生成，可直接当成学习笔记。不需要登录学堂，也不用接触生产环境；章节末的链接用于核对文档和版本差异。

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

**练什么（3 题）：**
- 交接单已给出自己启动的练习进程 PID 4242。只取该进程的 PID、父 PID、状态与命令名，不收集完整参数。选哪条？
- 当班记录需要同时填写“已运行多久”和“用过多少 CPU 时间”。这两个量分别是多少？
- 练习时钟大部分时间等下一次计时事件。一次采样如下，哪句话适合写入交接记录？

参考：[procps-ng 手册：ps 的选择条件、状态码与字段](https://man7.org/linux/man-pages/man1/ps.1.html)

### 1.5 分清空间不足与 inode 不足

按路径锁定对应文件系统，比较可用块与可用 inode，并说明 df 和 du 为什么不能相互替代。

- df 路径 查询容纳该路径的文件系统，不是只统计该目录。df -h 看数据空间，df -i 看 inode：在 ext4 上，新建一个普通文件既需要 inode，也可能需要数据块。
- du -sh 汇总指定目录树中可访问条目的磁盘用量。它不报告文件系统的可用量；权限、挂载边界和已删除但仍打开的文件都可能影响与 df 的比较。

**练什么（3 题）：**
- 练习应用的工作目录是 /srv/desk/spool，可能是单独挂载。要直接看容纳它的文件系统还有多少个可用 inode，应读哪条命令的输出？
- 普通用户在这个 ext4 文件系统新建空文件时收到 No space left on device。对照两次采样，哪种耗尽有直接证据？
- 换一台练习机：df 报告 /srv/desk 所在文件系统已用 8G；du -sh /srv/desk/today 报告 120M，没有读错提示。队友说数字应该相等。哪项解释最稳妥？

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

**练什么（3 题）：**
- 已知本机权威 DNS 的地址和端口。要查询 board.desk.test. 的 IPv4 记录，保留默认的完整响应头和各区段。下面命令均忽略个人 dig 配置，选哪条？
- 本机关联区不设别名。同一时间查 A 得到 127.0.0.1，查 AAAA 得到以下节选。哪种记录最准确？
- 同一时刻，本机程序使用 glibc 的主机名解析。简化配置如下，程序得到 127.0.0.2，但显式问本机权威 DNS 得 127.0.0.1。不改配置，怎样解释？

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

**练什么（3 题）：**
- 模板保留原 URL，只缺“本次解析用 127.0.0.1，不向 DNS 查询”这个参数。哪一项能单独补足它，同时继续按 board.desk.test 校验证书？
- 沿用固定回环地址、正确 CA 和原 URL 名的模板，-I 返回以下响应。若要填交接单，哪句话最准确？
- 另一份练习快照已确认 CA 链和有效期正确，证书的名称列表只含 board.desk.test。有人把 URL 改成回环 IP 才遇到下列报错。应优先更正什么？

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

**练什么（3 题）：**
- 只取 ledger-api 现有日志的最后至多 20 行，读完立即返回。哪条命令符合？
- 交接时，哪条结论恰好落在这份证据的范围内？
- 同事已读过历史日志，接下来只想从订阅时起观察 ledger-api 的新输出，不先补任何旧行。选哪条？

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

**练什么（3 题）：**
- 要读 cart-7 中当前 api 实例的最后至多 15 行，不读 metrics，也不持续等待。选哪条？
- 根据容器级状态，哪条时间线成立？
- 当前 api 的日志只有启动成功。工单关心同一 Pod 中 api 最近一次退出前的末尾 30 行，已确认前一实例日志可用。下一步读什么？

参考：[kubectl logs：容器、前一实例和尾部行数](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/) · [Kubernetes：Pod 身份与容器重启](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

### 4.4 跟进一次应用滚动更新

以应用维护者的视角读取 Deployment 滚动状态、核对 ReplicaSet 归属，并区分已更新和已就绪的副本。

- Deployment 的 Pod 模板发生变化时会通过 ReplicaSet 交接副本。滚动期间新旧 ReplicaSet 可以同时存在；对象名相似不能代替所有者引用。
- UP-TO-DATE 表示使用当前期望模板的副本数，不等于可用数；rollout status 是观察命令，默认等待，--watch=false 只报告当下进度。

**练什么（3 题）：**
- 发布人只要 orders/cart 这个 Deployment 的当前滚动进度消息，不等到发布结束，也不改配置。选哪条？
- cart 期望 3 个副本。仅根据这行摘要，哪条发布记录可信？
- 同空间的几个工作负载都有 app=cart 标签。怎样根据摘录确认 cart-p8 归哪个 Deployment 管，而不把标签相同当作所有权？

参考：[Kubernetes：读取 Deployment 与滚动进度](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [Kubernetes：ReplicaSet 与 Pod 的所有者引用](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/) · [kubectl rollout status：状态与 watch 选项](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/)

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

- kubectl -n training rollout status deployment/catalog-api --timeout=5m 的五分钟是 watch 的上限。模板已被控制器观测、期望副本都已更新且可用、旧副本不再运行时即报告成功，不会等满五分钟。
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

### 4.9 把 Service 的端口和后端对上

按 Service 名找到关联的 EndpointSlice，辨别服务端口、后端端口及当前就绪的端点。

- 本关 cart 是带 selector 的普通 ClusterIP Service，publishNotReadyAddresses=false，且没有终止中的端点。port 是服务端口，targetPort 是后端端口。
- 一个 Service 可以对应多片 EndpointSlice。按 kubernetes.io/service-name 标签收集全部分片，再读它们的端口、端点地址和就绪条件；不需要连接这些地址。

**练什么（3 题）：**
- 要列出 orders 中与 Service cart 关联的所有 EndpointSlice，但不混入别的服务。哪条命令按标准关联标签过滤？
- 下面是该时刻的全部分片。只按对象状态记一条“服务端口 → 标记就绪的后端”，哪条正确？
- Service cart 有 ClusterIP，应用 Pod 都已就绪，却没有匹配端点。此快照中哪条观察能解释这一现象？

参考：[Kubernetes：Service 选择器与端口](https://kubernetes.io/docs/concepts/services-networking/service/) · [Kubernetes：EndpointSlice 关联标签和端点条件](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) · [kubectl get：使用标签选择器](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/)

### 4.10 沿 Pod 挂载找到对应的存储声明

从容器内路径追到 Pod 的卷名和同命名空间 PVC，区别声明绑定与容器实际挂载。

- 容器的 volumeMounts.name 先对应本 Pod 的 volumes.name；若卷类型是 persistentVolumeClaim，再沿 claimName 找同一命名空间里的 PVC。
- PVC 的 Bound 表示已与 PV 绑定，不是应用成功读写的证明。Pod 的挂载事件能补充绑定之后的证据。

**练什么（3 题）：**
- 工单已给出 orders 中 PVC 的准确名字 receipt-store。只看这个声明摘要的 STATUS、VOLUME 等列，不需要集群级资源。选哪条？
- 容器 writer 的 /receipts 对应哪一个声明？
- 工单把 Bound 写成“应用已经能写盘”。根据这份证据应怎样修正？

参考：[Kubernetes：Pod 卷与容器挂载点](https://kubernetes.io/docs/concepts/storage/volumes/) · [Kubernetes：PVC 的绑定与使用](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) · [kubectl describe：查看对象详情和相关事件](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_describe/)

### 4.11 把 Pending 与资源请求对起来

结合 Pod 自身的请求量、调度条件与事件说明一次未调度的原因，不把 limits 或实时利用率当成调度余量。

- 普通单容器 Pod 的 CPU request 是调度时要计入的请求量；limit 是运行时约束。1000m CPU 等于 1 个 CPU，m 不是内存单位。
- Pending 并非只有一种原因。先看 PodScheduled 和事件，再区分资源请求放不下、声明未绑定，还是已经调度但容器尚未准备好。

**练什么（3 题）：**
- 工单指明 receipt-batch 这个 Pod 一直 Pending。要在同一次只读查询中看到它的容器 Requests、Pod 条件和近期 Events 的可读摘要，选哪条？
- 该 Pod 只有一个普通容器，没有初始化容器、Pod 级资源设置或额外开销。调度器这次报告了什么？
- 另一个同空间的 Pod 也 Pending，但证据如下。交接时应优先给哪条排查线索？

参考：[Kubernetes：CPU 单位、requests 与 limits](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Kubernetes：在 Pod 详情中读调度事件](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/) · [Kubernetes：Pod 的 Pending 阶段](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Kubernetes：存储声明和绑定](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)

### 4.12 先查集群支持什么，再查字段怎么填

用 api-resources 找资源类型，用 explain 查指定版本的字段定义，把 API 能力与当前身份的授权分开。

- 本组命令按 kubectl v1.37.1 的帮助核对。假定已确认练习 context 为 training，允许读取 API 发现信息和 OpenAPI 定义；资源类型与字段以目标集群实际提供的版本为准。
- api-resources 列出资源类型而非对象实例。--namespaced=true 筛出按命名空间管理的类型，不是查询某个命名空间；--verbs=list,watch 要求类型同时支持两个动作。
- explain 读字段说明，get 读对象当前值。要核对当前身份的某项权限，可用 auth can-i 指明动作、资源和命名空间，不需要尝试修改对象。

**练什么（3 题）：**
- 要做一份资源类型清单：只收 apps 组中按命名空间管理、同时支持 list 和 watch 的类型，并显示 VERBS 列。选哪条？
- 同一练习身份得到下面两段结果。对 orders/cart 这个 Deployment，哪项权限结论有证据？
- 还没有创建练习 Deployment。你要查 apps/v1 中 spec.minReadySeconds 的含义和类型，而不是某个实例配置了几秒。选哪条？

参考：[kubectl api-resources：作用域、API 组和动作过滤](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_api-resources/) · [kubectl explain：字段路径与 API 版本](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_explain/) · [kubectl auth can-i：核对一项授权](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_auth/kubectl_auth_can-i/)

### 4.13 从 Pod 清单筛出对象，再只打印需要的列

组合标签和字段选择器筛选 Pod，并按交接需要选择 name、JSONPath 或完整 JSON 输出。

- -l 按标签过滤，--field-selector 按资源支持的字段过滤；两者同时使用时必须都满足。Pod 支持 status.phase，但不能把任意 JSONPath 路径当作字段选择器。
- 选择器决定哪些对象返回，-o 决定怎么打印。JSONPath 处理列表时从 .items 开始；按名字 get 单个对象时直接从 .metadata、.spec 等字段开始。本关模板采用 POSIX shell 引号。

**练什么（3 题）：**
- orders 中有多个练习应用。只列出带 app=cart 标签且阶段为 Pending 的 Pod，结果每行形如 pod/cart-3。哪条命令满足要求？
- 按所示 items 顺序，下面的 JSONPath 模板会打印什么？
- 另一个脚本只接收单个 Pod 的 JSON 对象（根上就有 metadata、spec、status），不接收列表或文本摘要。输入固定为 orders/cart-3。该传哪条命令的输出？

参考：[kubectl get：选择器与输出格式](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_get/) · [Kubernetes：各类资源支持的字段选择器](https://kubernetes.io/docs/concepts/overview/working-with-objects/field-selectors/) · [kubectl JSONPath：range、分隔符与引号](https://kubernetes.io/docs/reference/kubectl/jsonpath/)

### 4.14 给就绪条件设一个等待期限

对已存在的练习 Pod 有界等待 Ready，区分条件、阶段和 wait 超时各自能证明什么。

- kubectl wait 观察对象，不会把对象改成就绪。--for=condition=Ready 默认等 Ready=True；--timeout=45s 最多等 45 秒，--timeout=0s 只检查一次。
- Pod 的 status.phase 是一个值，而 status.conditions 是一组按 type 区分的条件。容器都就绪后，额外配置的 readinessGates 仍可能让整个 Pod 的 Ready 为 False。

**练什么（3 题）：**
- orders/cart-3 已存在且尚未就绪。要在这个 Pod 的 Ready 条件变为 True 时立即结束，最多等 45 秒。选哪条？
- 同一 Pod 的观察者正在等 condition=Ready。根据当前快照，为什么还不能把它记成“等待成功”？
- 等 45 秒得到下面的结果。交班时还想知道这一个 Pod 此刻的条件和近期事件，下一步怎么做？

参考：[kubectl wait：条件值与超时](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_wait/) · [Kubernetes：Pod 阶段、条件和就绪门控](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

### 4.15 提交清单前，先看服务端预演和差异

用 server dry-run 看拟议对象，用 diff 核对现状与拟议状态，区分发现差异、无法比较与变更已生效。

- 独立模拟：已确认 training；cart-service.yaml 只含 orders/cart 这个练习 Service，不含敏感数据。本关工单仅准预演，不准持久化；假定前两题的练习身份具备所需 API 权限。
- 服务端 dry-run（Kubernetes v1.19 起稳定）和 Server-Side Apply（v1.22 起稳定）是两件事：--server-side 选择合并方式，--dry-run=server 才要求服务端处理后不保存。diff 也要访问 API，比较现状与预演结果，不会持久化拟议变更。
- 服务端预演仍须通过相应的授权与准入检查；只有 get 权限不一定够。没有明确的预演许可就只看现有材料。预演不是锁，之后对象或策略改变，结果也可能改变。

**练什么（3 题）：**
- 审核人要看 API 服务器按 Server-Side Apply 合并清单后的拟议对象 YAML，不要差异片段，也不能保存。选哪条？
- 比较使用默认 diff 工具。仅凭下面的预演可以在审核单上写什么？
- 另一份交接材料只给你本地清单和下列预演记录，你没有新的 API 操作许可。审核单的“有无差异”该怎样填？

参考：[Kubernetes API：服务端 dry-run 及其授权](https://kubernetes.io/docs/reference/using-api/api-concepts/#dry-run) · [Kubernetes：Server-Side Apply 的合并语义](https://kubernetes.io/docs/reference/using-api/server-side-apply/) · [kubectl apply：dry-run 策略与输出](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/) · [kubectl diff：比较内容与退出码](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/)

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

**练什么（3 题）：**
- 同一个端点留下两份记录。哪一句区分了成员状态与本次健康检查？
- 成员配置没有变化。仅就 Raft 的提交门槛，哪种计数正确？
- 哪条档案注释正确描述了工具、观测对象和数字的含义？

参考：[etcd v3.6：端点状态和健康输出](https://etcd.io/docs/v3.6/tasks/operator/how-to-check-cluster-status/) · [etcd v3.6.0：健康检查实现](https://github.com/etcd-io/etcd/blob/v3.6.0/etcdctl/ctlv3/command/ep_command.go) · [etcd v3.6：多数派与容错](https://etcd.io/docs/v3.6/faq/) · [etcd v3.6：无投票权的 learner](https://etcd.io/docs/v3.6/learning/design-learner/) · [etcd v3.6：revision 与键字段](https://etcd.io/docs/v3.6/learning/api/) · [etcd v3.6：已有快照的状态摘要](https://etcd.io/docs/v3.6/op-guide/recovery/#status-of-a-snapshot) · [etcd 3.6 发布说明：工具分工的变化](https://etcd.io/blog/2025/announcing-etcd-3.6/)

### 5.3 判断 Scheduler 为什么选择或排除一个节点

kube-scheduler 观察尚未绑定节点的 Pod，先依照硬约束过滤，再为可行节点打分，最后向 API Server 提交绑定。绑定只决定去哪里；启动容器由目标节点的 kubelet 协调。

- 资源可行性看 Pod 的有效资源请求与节点可分配且尚未被请求的资源，不以某一刻的 CPU 使用率代替。
- required 约束不满足会排除候选；preferred 影响可行节点的相对分数，不能让被排除的节点重新入选。

**练什么（2 题）：**
- 除表中条件外没有其他约束。调度器应将哪个节点送入打分阶段？
- 哪一个里程碑已经完成？

参考：[Kubernetes：过滤、打分与绑定](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/) · [Kubernetes：容器与 Pod 的资源请求](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Kubernetes：节点选择与亲和性](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/)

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

### 5.8 用 CoreDNS 的回答区分名称发现与后端连通

CoreDNS 常作为集群 DNS 运行，通过 Kubernetes 插件按 Service 等对象提供名称解析，也可把集群域外的查询转给上游。它返回地址等 DNS 记录，不负责把业务连接转发到后端。

- 默认的 Pod DNS 搜索列表包含自己的命名空间；跨命名空间使用带命名空间的名称。集群域可配置，本关示例为 cluster.local。
- 普通 Service 通常解析到 ClusterIP；带选择器的无头 Service（clusterIP: None）可以直接返回后端 Pod 地址。解析成功不是应用健康证明。

**练什么（3 题）：**
- 四条命令都是离线讲义里的 DNS 查询示例。哪条明确指定了目标 Service，且不依赖搜索后缀？
- 为什么同一个名称的回答中有两个 Pod IP，而不是一个虚拟 IP？
- 课程记录里只有集群域外的名字解析失败，第一处有直接证据的边界在哪里？

参考：[Kubernetes：Pod 与 Service 的 DNS 记录](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/) · [Kubernetes：CoreDNS 插件与转发配置](https://kubernetes.io/docs/tasks/administer-cluster/dns-custom-nameservers/)

### 5.9 辨认 CNI 在 Pod 联网与网络策略中的边界

CNI（容器网络接口）约定运行时如何调用网络插件；典型实现会为普通 Pod 沙箱接入网络、分配或取得地址，并建立所需路径。能否执行 NetworkPolicy 或替代 Service 代理，取决于所选网络实现。

- 一个普通 Pod 内的容器共享 Pod 网络命名空间、地址与端口空间，并非每个应用容器各占一个 Pod IP。
- NetworkPolicy 对象被 API 接受与网络实现实际执行策略是两件事；判断执行能力应读平台的能力说明，而非只数对象。

**练什么（3 题）：**
- 这份节点侧记录把失败定位到了哪一步？
- 为什么清单中没有为 sidecar 单列一个 Pod IP？
- 仅依据平台交接材料，能否给这项网络策略的执行能力打勾？

参考：[Kubernetes：运行时与 CNI 网络插件](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/) · [Kubernetes：Pod 的共享网络](https://kubernetes.io/docs/concepts/workloads/pods/) · [Kubernetes：NetworkPolicy 的实现前提](https://kubernetes.io/docs/concepts/services-networking/network-policies/)

### 5.10 按 PVC、PV 和节点事件定位 CSI 的工作阶段

CSI（容器存储接口）让 Kubernetes 与存储驱动协作。动态供给时，外部制备器观察 PVC 并调用驱动创建卷；Pod 使用卷时，kubelet 调用节点侧驱动把卷提供给该 Pod。PVC 绑定不等于卷已挂载。

- StorageClass 的 provisioner 标识供给实现，volumeBindingMode 影响供给或绑定的时机。WaitForFirstConsumer 让调度约束和存储拓扑能一起考虑。
- 跟踪三个不同事实：PVC 申请什么，PV 与哪个 PVC 绑定，节点是否已把卷交给 Pod 使用。后一步失败不自动推翻前一步。

**练什么（3 题）：**
- 为什么这个 Pending 状态本身不足以判定驱动故障？
- 动态供给记录中的「观察 PVC → CreateVolume → 登记 PV」最符合哪个协作关系？
- 这一组事实将尚未完成的工作定位在哪一侧？

参考：[Kubernetes：StorageClass 与绑定模式](https://kubernetes.io/docs/concepts/storage/storage-classes/) · [Kubernetes：PV、PVC 与绑定](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) · [Kubernetes CSI：外部制备器](https://kubernetes-csi.github.io/docs/external-provisioner.html) · [Kubernetes CSI：驱动向 kubelet 注册及节点调用](https://kubernetes-csi.github.io/docs/node-driver-registrar.html)

### 5.11 Ingress 写好了，谁把路由规则变成请求转发？

Ingress 是描述 HTTP(S) 路由意图的 API 对象；匹配的 Ingress Controller 读取规则并按具体实现协调代理或负载均衡器。创建一个 Ingress 本身不等于已经有代理提供服务。

- 产生实际流量的是数据面，不是 API Server 代转每次网页请求。Controller 也可能与代理一起运行，具体实现不必相同。
- 控制器类别、路由匹配、后端 Service 及其 EndpointSlice 是不同的检查点；没有 LoadBalancer 地址不能在所有实现中一概判错。

**练什么（2 题）：**
- 教学集群能创建 Ingress，但已确认没有处理该 IngressClass 的控制器。哪一项解释正确？
- 一份规则节选如下。要理解 /docs 请求匹配后先指向哪个 Kubernetes 后端对象，应读哪个字段？

参考：[Kubernetes · Ingress Controllers](https://kubernetes.io/docs/concepts/services-networking/ingress-controllers/) · [Kubernetes · Ingress 与路由规则](https://kubernetes.io/docs/concepts/services-networking/ingress/)

### 5.12 kubectl top 的数字从哪里来？

Metrics Server 从 kubelet 收集近期 CPU、内存等资源指标，通过聚合 API 对外提供 metrics.k8s.io，供 kubectl top 或资源指标型 HPA 等消费者使用。

- Metrics Server 是常见可选组件，不等于 Prometheus，也不是长期趋势或日志数据库。
- Deployment/Pod 对象读取成功但 metrics.k8s.io 暂不可用，并不能证明整个集群或应用都不可用。

**练什么（2 题）：**
- 在已部署标准资源指标管道的教学集群中，哪条数据流最符合 kubectl top 的用途？
- 这些查询来自同一个授权会话。下一步应该先划清哪条边界？

参考：[Kubernetes · Resource metrics pipeline](https://kubernetes.io/docs/tasks/debug/debug-cluster/resource-metrics-pipeline/)

### 5.13 云负载均衡由谁对接，裸机为什么不同？

cloud-controller-manager（CCM）把云厂商相关控制逻辑与 Kubernetes 核心控制逻辑分开。根据云实现，它可通过云 API 协调节点、路由、Service 负载均衡器等。它不是每个集群的必装项。

- Service type=LoadBalancer 是诉求；需要支持的控制器与基础设施来满足。裸机也可使用专用负载均衡实现，不必假设存在公有云 CCM。
- 控制器调谐外部资源，不是每个客户端数据包的代理；也不能由 Service 类型推断已经分配了地址。

**练什么（2 题）：**
- 在明确使用云服务控制器的架构里，Service 期望一个云负载均衡器。哪个组件负责与云提供方 API 协调这类资源？
- 一个裸机教学集群没有 CCM。只根据这条信息，哪项结论最准确？

参考：[Kubernetes · Cloud Controller Manager](https://kubernetes.io/docs/concepts/architecture/cloud-controller/)

## 6. 基础排障 · 从现象到证据

像值班一样练思路：先确认影响范围与时间，再选能区分两种解释的证据。所有输出均为教学样例。

### 6.1 故障从什么时候开始？

把告警时间、进程状态和错误日志放在同一条时间线上。

- 当前正常不能证明过去没有失败。先统一时区、服务名、时间窗口。
- 日志缺失也可能是权限、保留策略或时区问题，不等于没有故障。

**练什么（3 题）：**
- UTC 主机上的 app.service 在 10:04 报错。只想查看本次启动中该服务从 10:00 到 10:05 的日志，哪个条件最完整？
- 排查 09:55 的告警。下面的 10:10 查询只支持哪条结论？
- 故障发生后主机已重启；已确认保留了上一次启动的 journal。哪条最直接定位前一轮启动的服务日志？

参考：[systemd · journalctl](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html) · [systemd · systemctl](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)

### 6.2 明明有空间，为什么写不进文件？

区分数据块、inode 与目录占用，确认查看的是目标挂载点。

- df 按文件系统统计；du 沿可见目录树统计，两者的对象和口径不同。
- 先问目标路径在哪个挂载点；检查根分区不能代表另一个独立数据卷。

**练什么（3 题）：**
- 目标程序不能创建新的小文件。哪个线索最值得先核实？
- 日志写入 /srv/app/log，此路径位于独立挂载点。要查承载它的文件系统可用数据块，选哪条？
- 同一次排查中，df 与 du 的数字不一致。接下来最稳妥的做法是什么？

参考：[GNU Coreutils · df](https://www.gnu.org/software/coreutils/manual/html_node/df-invocation.html) · [GNU Coreutils · du](https://www.gnu.org/software/coreutils/manual/html_node/du-invocation.html)

### 6.3 负载高，就一定是 CPU 不够吗？

把容量、利用率与任务等待区分开，避免单次快照误判。

- Linux load average 包括可运行任务和不可中断等待任务，不是 CPU 百分比。
- PSI 指标需要内核支持；avg10 等是时间窗口，total 则是累计的微秒数。

**练什么（3 题）：**
- 负载均值上升，只根据下面的读取能得出什么？
- 启用 PSI 的 Linux 主机给出下列读数。avg10=12.00 在这里表示什么？
- 告警写着“内存压力升高”。希望查的是内存资源争用导致的停滞，而不是磁盘容量。选哪项？

参考：[Linux · proc_loadavg(5)](https://man7.org/linux/man-pages/man5/proc_loadavg.5.html) · [Linux 内核 · PSI](https://docs.kernel.org/accounting/psi.html)

### 6.4 同一个请求，慢在连接还是首字节？

按 DNS、连接、TLS、HTTP 分层解释已知服务的请求结果。

- curl 计时从请求开始累计，阶段间隔要取差值。
- 应用状态码与 curl 退出状态是两件事。学习样例不实际请求地址。

**练什么（3 题）：**
- 对同一已授权 HTTPS 服务的一次无重定向请求，能作哪个保守判断？
- curl 正常输出一个 HTTP 404 页面，命令没有使用 --fail。哪项解释合理？
- 针对已知本机测试 URL，只想保留普通 GET 的 HTTP 状态码，不显示响应体。哪组 curl 参数最匹配？

参考：[curl · 手册（write-out / fail）](https://curl.se/docs/manpage.html)

### 6.5 容器是退出了，还是应用仍在报错？

先辨别观察的对象和时间窗，再看退出状态与标准输出日志。

- 以下是有权限查看的本机 Docker Engine、独立容器和可读取的日志驱动。
- ExitCode 是程序或容器的终止结果，不等于根因；不要见到非零退出就直接重启。

**练什么（3 题）：**
- 同一 Docker context 中，“docker ps” 没有看到 web。要先区分“容器已退出”和“本机不存在”，最直接选哪项？
- 看到以下一行后，哪个判断有证据？
- 已知 web 的应用把错误写到标准错误。要看最近 50 行并返回终端，不持续挂着，应该选？

参考：[Docker · container ls](https://docs.docker.com/reference/cli/docker/container/ls/) · [Docker · inspect](https://docs.docker.com/reference/cli/docker/inspect/) · [Docker · logs](https://docs.docker.com/reference/cli/docker/container/logs/)

### 6.6 K8s 服务有名字，为什么仍转不到后端？

沿 Service、选择器、后端地址与就绪状态验证，不把 DNS 成功等同业务可用。

- 场景限定：普通带 selector 的 ClusterIP Service，默认就绪行为，非 ExternalName、非手工 EndpointSlice。
- 区分 service.port、targetPort 和容器真正监听端口；名字解析正常不能证明端口正确。

**练什么（3 题）：**
- 业务 Pod 能把 api.team-a.svc 解析为预期 ClusterIP，但访问超时。哪种判断最稳妥？
- 有 team-a 的只读授权，哪条查询能列出 Service api 关联的 EndpointSlice？
- 忽略尚未同步的短暂窗口。下面两条信息最能支持优先核实什么？

参考：[Kubernetes · 调试 Service](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/) · [Kubernetes · EndpointSlice](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)
