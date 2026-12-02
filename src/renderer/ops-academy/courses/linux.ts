import type { Course } from '../types.js';

export default {
  id: 'linux',
  title: 'Linux：读懂一台主机',
  intro: '在纸上接手一台练习机：从找文件到核对服务日志，每次只回答现有证据能证明的事。路径、账号、服务和输出均为合成示例，不需要在真实主机执行。以 Bash、GNU coreutils、GNU grep 和 procps-ng 为准；日志关另需 systemd。默认以普通用户读取自己有权查看的信息。',
  lessons: [
    {
      id: 'paths',
      title: '找到交接单所在的目录',
      goal: '给定工作目录和一个符号链接，写出相对路径的起点，区分逻辑路径与物理路径，并选出能列出隐藏项的命令。',
      notes: [
        '以 / 开头的是绝对路径；普通相对路径从进程的当前工作目录开始，不从正在阅读的文件所在目录开始。',
        '符号链接可以给同一目录另一种拼法。pwd -P 显示解开路径中符号链接后的工作目录；ls 默认不列出名字以点开头的条目。',
      ],
      sources: [
        { label: 'Linux 手册：路径如何解析', url: 'https://man7.org/linux/man-pages/man7/path_resolution.7.html' },
        { label: 'GNU coreutils：pwd 的逻辑与物理模式', url: 'https://www.gnu.org/software/coreutils/manual/html_node/pwd-invocation.html' },
        { label: 'GNU coreutils：ls 如何选择目录项', url: 'https://www.gnu.org/software/coreutils/manual/html_node/Which-files-are-listed.html' },
      ],
      questions: [
        {
          id: 'hidden-entries', kind: 'command',
          stem: '交接单名为 .handoff。要列出当前目录第一层的名字，包括隐藏项，但不显示 . 和 .. 两个特殊条目。未设置别名，选哪条？',
          choices: [
            ['ls -a', '能看到 .handoff，但同时会列出 . 和 ..，比要求多两项。'],
            ['ls -A', '大写 A 表示 almost all：列出普通项和隐藏项，只略去 . 与 ..。'],
            ['ls -d .', '列出参数 . 本身，而不是目录里的名字，看不到交接单。'],
            ['ls -1', '数字 1 指每行显示一项，只改变排版，默认仍略去隐藏项。'],
          ], answer: 1,
        },
        {
          id: 'same-directory', kind: 'output',
          stem: '两次 pwd 之间没有切换目录，/srv/desk/current 是目录符号链接。这两行输出该怎样记在交接单上？',
          evidence: '$ pwd -L\n/srv/desk/current\n$ pwd -P\n/srv/desk/releases/r7',
          choices: [
            ['当前目录的父目录是 /srv/desk/releases/r7', '第二行显示当前目录的物理路径，而不是查询父目录的结果。'],
            ['pwd -P 已把终端切换到 r7', 'pwd 只打印工作目录；-P 改的是显示方式，不会切换目录。'],
            ['current 与 r7 是两份内容相同的副本', '两条命令都在描述同一个工作目录，没有比较文件，也没有给出副本证据。'],
            ['current 是逻辑路径，r7 是同一目录的物理路径末级', '逻辑模式保留进入时的链接拼法，物理模式解开链接；不需要假设存在两份文件。'],
          ], answer: 3,
        },
        {
          id: 'relative-base', kind: 'case',
          stem: '终端工作目录是 /srv/desk；你刚读完 /srv/desk/docs/guide.txt，终端未切换目录。接着在终端读取 notes/day.txt，会从哪个绝对路径查找？假定相关目录均非链接。',
          choices: [
            ['/srv/desk/notes/day.txt', 'notes/day.txt 不以 / 开头，起点是终端的当前工作目录 /srv/desk。'],
            ['/srv/desk/docs/notes/day.txt', '这是以交接指南所在目录为起点的结果；终端不会因为读过指南而改变工作目录。'],
            ['/notes/day.txt', '这是从根目录出发的绝对路径，原参数没有开头的 /。'],
            ['/srv/desk/day.txt', '这会跳过 notes 一级，路径解析不会自行删掉这个目录名。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'text-pipeline',
      title: '从交接记录中提取服务名',
      goal: '在固定的三字段记录中先筛行、再取列；能预测管道输出，并区分“没有匹配”和命令报错。',
      notes: [
        'grep 筛整行，cut 从每行中取字段，| 把左边的标准输出交给右边的标准输入。本关文件为普通文本，字段用冒号隔开，无引号、转义或内嵌冒号。',
        'grep 中 ^ 锚定行首；无匹配和读文件失败不是同一件事。Bash 默认报告管道最右端命令的状态，不能凭它倒推 grep 是否匹配。',
      ],
      sources: [
        { label: 'GNU grep：行首与行尾锚点', url: 'https://www.gnu.org/software/grep/manual/html_node/Anchoring.html' },
        { label: 'GNU coreutils：cut 字段与分隔符', url: 'https://www.gnu.org/software/coreutils/manual/html_node/cut-invocation.html' },
        { label: 'GNU grep：退出状态', url: 'https://www.gnu.org/software/grep/manual/html_node/Exit-Status.html' },
        { label: 'GNU Bash：管道及其退出状态', url: 'https://www.gnu.org/software/bash/manual/html_node/Pipelines.html' },
      ],
      questions: [
        {
          id: 'select-services', kind: 'command',
          stem: 'shift.txt 每行依次为“级别:服务名:说明”。只输出级别恰为 WARN 的服务名，说明中也可能出现 WARN。选哪条？',
          evidence: 'INFO:clock:WARN 条目已归档\nWARN:board:排队\nWARNING:cache:预告',
          choices: [
            ["grep 'WARN' shift.txt | cut -d: -f2", '会取出匹配行的服务名，但 WARN 出现在说明里或作为 WARNING 的一部分时也会匹配。'],
            ["grep '^WARN:' shift.txt | cut -d: -f1", '行筛对了，但第一字段是级别，输出的是 WARN。'],
            ["grep '^WARN:' shift.txt | cut -d: -f2", '行首加分隔符只匹配完整的 WARN 级别，再按冒号取第二字段服务名。'],
            ["cut -d: -f2 shift.txt | grep '^WARN:'", '先取服务名就丢掉了级别与分隔符，后面的 grep 无法据此筛选原始级别。'],
          ], answer: 2,
        },
        {
          id: 'blank-field', kind: 'output',
          stem: '下方是新一批记录。执行给出的管道，标准输出是什么？选项中的“空行”指一个没有字符的输出行。',
          evidence: "$ cat shift.txt\nWARN:board:慢\nWARN::待补服务名\nINFO:clock:正常\nWARN:board:仍慢\n$ grep '^WARN:' shift.txt | cut -d: -f2",
          choices: [
            ['board、空行、board（依次三行）', '三条 WARN 都通过筛选；两个相邻冒号之间是空的第二字段，cut 仍为该记录输出换行，也不会去重。'],
            ['board、board（共两行）', '这相当于另外过滤了空字段；原管道只按级别筛行。'],
            ['board、待补服务名、board（依次三行）', '待补服务名在第三字段，空的第二字段不会让后续字段自动左移。'],
            ['board（仅一行）', '这相当于既略过空字段又对服务名去重；cut 不会做这两件事。'],
          ], answer: 0,
        },
        {
          id: 'no-match', kind: 'case',
          stem: '交接人怀疑“没输出就是命令坏了”。他把 grep 单独运行，下一条命令立即查看其状态。如何解释这次结果？',
          evidence: "$ grep '^WARN:' shift.txt\n$ echo $?\n1",
          choices: [
            ['选中了一条记录，只是未显示', '退出状态不是匹配行数；这里也没开启抑制正常输出的模式。'],
            ['文件不存在，读取报错', 'GNU grep 的普通错误状态是 2；状态 1 本身不是文件不存在的标志。'],
            ['cut 没找到第二字段', '本次命令没有管道或 cut，状态来自 grep 本身。'],
            ['没有行匹配行首的 WARN:', '不带特殊选项单独运行的 GNU grep 用 1 表示无选中行。文件可以非空，也可以含有其他级别。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'identity-mode',
      title: '判断值班账号能否读取文件',
      goal: '从当前进程的组身份和 ls 模式位中选出实际适用的一组权限，区分目录的列名权限与按名查找权限。',
      notes: [
        'id 不带账号参数时看的是当前进程身份。文件的所有者、所属组、其他人三组模式位按身份选一组使用，不是把三组相加。',
        '目录 r 允许列名字，目录 x 允许按已知名字查找。以下假定普通账号、无 ACL、额外能力或强制访问控制，祖先目录可通过；真实机器不能单凭九个模式位排除其他限制。',
      ],
      sources: [
        { label: 'GNU coreutils：id 读取进程身份', url: 'https://www.gnu.org/software/coreutils/manual/html_node/id-invocation.html' },
        { label: 'GNU coreutils：权限位的结构', url: 'https://www.gnu.org/software/coreutils/manual/html_node/Mode-Structure.html' },
        { label: 'Linux 手册：目录查找与权限检查', url: 'https://man7.org/linux/man-pages/man7/path_resolution.7.html' },
      ],
      questions: [
        {
          id: 'session-groups', kind: 'command',
          stem: '要把当前终端实际具有的组（包括附加组）全部按组名抄入交接单。假定组 ID 均有名称，应选哪条？',
          choices: [
            ['id -Gn', '-G 输出所有组，-n 用名称代替编号；不指定账号，反映当前会话进程继承的身份。'],
            ['id -gn', '小写 -g 只输出有效组的名称，遗漏其他组。'],
            ['id -un', '小写 -u 配合 -n 输出有效用户名称，不是组列表。'],
            ['id -G', '会列出所有组，但没有 -n 时输出数字组 ID，不符合交接单的格式。'],
          ], answer: 0,
        },
        {
          id: 'choose-class', kind: 'output',
          stem: '该文件在可查找的目录中。按本关假设，当前会话读写此文件时使用哪组权限？',
          evidence: '$ id\nuid=1101(reader) gid=1101(reader) groups=1101(reader),1200(desk)\n$ ls -l ticket.txt\n-rw-r----- 1 keeper desk 128 May 14 09:00 ticket.txt',
          choices: [
            ['所有者位 rw-：能读写', '所有者 keeper 与当前身份 reader 不同；加入文件所属组不会成为文件所有者。'],
            ['其他人位 ---：不能读写', 'desk 虽是附加组，同样参与所属组匹配，不会落入其他人一组。'],
            ['所属组位 r--：能读，不能写', 'reader 不是所有者，但组列表含 desk，因此取中间三位 r--。'],
            ['首位 -：不能读写', '首字符 - 表示普通文件，不是读或写的权限位。'],
          ], answer: 2,
        },
        {
          id: 'directory-search', kind: 'case',
          stem: 'reader 不是所有者，是 desk 组成员，知道完整文件名。目录交接如下；已确认 log.txt 是普通文件、不是链接。哪项预测正确？',
          evidence: '$ ls -ld box\ndrwx--x--- 2 keeper desk 4096 May 14 09:00 box\n$ ls -l box/log.txt\n-rw-r----- 1 keeper desk 52 May 14 09:00 box/log.txt',
          choices: [
            ['能列出 box 的名字，也能读 log.txt', '读文件的判断成立，但列目录名还需 box 的 r 位，组权限只有 x。'],
            ['不能列出 box 的名字，但能按名读 box/log.txt', '目录的 --x 允许查找已知名字，文件的 r-- 允许读取内容；目录本身没有授予列名所需的 r。'],
            ['能列出 box 的名字，但文件不能读', '这把目录的 x 当成了列名权限，同时忽略了文件授予所属组的 r 位。'],
            ['不能列出名字，也不能按已知名字读', '目录缺 r 不等于不可通过；已知名字时，目录 x 和文件 r 满足题中两步检查。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'process-snapshot',
      title: '核对值班进程的一张快照',
      goal: '针对已知 PID 选择 ps 的输出字段，区分父进程、经过时间与 CPU 时间，并说明一次睡眠状态采样的局限。',
      notes: [
        'procps-ng 的 ps -p 按 PID 选择，-o 指定列。PID 是进程编号，PPID 是父进程编号；已退出进程的 PID 以后可以被重用。',
        'ETIME 是自启动以来经过的时间，TIME 是累计 CPU 时间。ps 只读当前可见的进程快照；容器的 PID 命名空间与 /proc 权限都可能影响所见。',
      ],
      sources: [{ label: 'procps-ng 手册：ps 的选择条件、状态码与字段', url: 'https://man7.org/linux/man-pages/man1/ps.1.html' }],
      questions: [
        {
          id: 'known-pid', kind: 'command',
          stem: '交接单已给出自己启动的练习进程 PID 4242。只取该进程的 PID、父 PID、状态与命令名，不收集完整参数。选哪条？',
          choices: [
            ['ps --ppid 4242 -o pid,ppid,stat,comm', '--ppid 选择父编号为 4242 的子进程，并非选择 4242 本身。'],
            ['ps -p 4242 -o pid,user,etime,comm', '对象正确，但给的是用户和经过时间，缺少父 PID 与状态。'],
            ['ps -p 4242 -o pid,ppid,stat,args', '前三列正确，args 却是命令及参数，不符合只取命令名的要求。'],
            ['ps -p 4242 -o pid,ppid,stat,comm', '-p 精确选择已知 PID；ppid、stat 与 comm 分别给出父编号、状态和命令名。'],
          ], answer: 3,
        },
        {
          id: 'elapsed-cpu', kind: 'output',
          stem: '当班记录需要同时填写“已运行多久”和“用过多少 CPU 时间”。这两个量分别是多少？',
          evidence: '$ ps -p 4242 -o pid,ppid,etime,time,comm\n  PID  PPID     ELAPSED     TIME COMMAND\n 4242  4100       12:30 00:00:02 desk-clock',
          choices: [
            ['2 秒；12 分 30 秒', '这是把 TIME 和 ELAPSED 的含义对调了。'],
            ['12 分 30 秒；2 秒', 'ETIME 此处是分:秒，TIME 是时:分:秒；等待期间经过时间会增加，却不必消耗同等的 CPU 时间。'],
            ['12 小时 30 分；2 秒', 'ETIME 少于一小时时可仅显示分:秒，此处 12:30 没有小时字段。'],
            ['于 12:30 启动；在 00:00:02 停止', '两列都是时长，不是启动和停止的墙上时刻；该快照里进程仍可见。'],
          ], answer: 1,
        },
        {
          id: 'sleeping', kind: 'case',
          stem: '练习时钟大部分时间等下一次计时事件。一次采样如下，哪句话适合写入交接记录？',
          evidence: '$ ps -p 4242 -o pid,stat,comm\n  PID STAT COMMAND\n 4242 S    desk-clock',
          choices: [
            ['采样时进程已经退出，等待父进程回收', '这是僵尸状态 Z 的含义，不是 S。'],
            ['采样时进程在运行或就绪队列中', 'procps-ng 用 R 表示运行或可运行；这里读到 S。'],
            ['采样时处于可中断睡眠；不能仅据此判断时钟停摆', 'S 表示正在等待事件，符合计时器的正常行为；应用是否按期工作还要看跨时间的业务记录。'],
            ['采样时正在等磁盘，已定位为 I/O 故障', 'S 不指定等待对象；即使知道在等待，也不能从这一列断言磁盘故障。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'disk-inodes',
      title: '分清空间不足与 inode 不足',
      goal: '按路径锁定对应文件系统，比较可用块与可用 inode，并说明 df 和 du 为什么不能相互替代。',
      notes: [
        'df 路径 查询容纳该路径的文件系统，不是只统计该目录。df -h 看数据空间，df -i 看 inode：在 ext4 上，新建一个普通文件既需要 inode，也可能需要数据块。',
        'du -sh 汇总指定目录树中可访问条目的磁盘用量。它不报告文件系统的可用量；权限、挂载边界和已删除但仍打开的文件都可能影响与 df 的比较。',
      ],
      sources: [
        { label: 'GNU coreutils：df 的目标文件系统与 inode 模式', url: 'https://www.gnu.org/software/coreutils/manual/html_node/df-invocation.html' },
        { label: 'GNU coreutils：du 汇总文件空间用量', url: 'https://www.gnu.org/software/coreutils/manual/html_node/du-invocation.html' },
      ],
      questions: [
        {
          id: 'count-inodes', kind: 'command',
          stem: '练习应用的工作目录是 /srv/desk/spool，可能是单独挂载。要直接看容纳它的文件系统还有多少个可用 inode，应读哪条命令的输出？',
          choices: [
            ['df -h /srv/desk/spool', '显示这个文件系统的字节容量（易读单位），并不显示 inode 数量。'],
            ['du -sh /srv/desk/spool', '汇总目录树已占空间，不统计整个文件系统可供分配的 inode。'],
            ['df -i /srv/desk/spool', '-i 将计量对象改为 inode，路径参数选定实际容纳 spool 的文件系统；看 IFree 一列。'],
            ['df -i /', '单位正确，但查询的是根文件系统；spool 单独挂载时这不是同一个对象。'],
          ], answer: 2,
        },
        {
          id: 'which-resource', kind: 'output',
          stem: '普通用户在这个 ext4 文件系统新建空文件时收到 No space left on device。对照两次采样，哪种耗尽有直接证据？',
          evidence: '$ df -h /srv/desk/spool\nFilesystem      Size  Used Avail Use% Mounted on\n/dev/vdb1        20G  4.0G   15G  22% /srv/desk/spool\n$ df -i /srv/desk/spool\nFilesystem      Inodes  IUsed IFree IUse% Mounted on\n/dev/vdb1       131072 131072     0  100% /srv/desk/spool',
          choices: [
            ['inode 耗尽：IFree 为 0', '两行指向同一挂载，数据空间还有 15G，但新文件需要新的 inode，第二行显示已无可用项。'],
            ['普通用户可用数据空间为零', '第一行 Avail 为 15G 而不是零；不能把第二行的 IFree 当作字节数。'],
            ['用户的个人配额已经用完', 'df 展示文件系统汇总，题中没有该用户的个人配额报告。'],
            ['根文件系统的 inode 耗尽', '输出的挂载点是 /srv/desk/spool，并没有给出 / 所在文件系统的数据。'],
          ], answer: 0,
        },
        {
          id: 'directory-vs-volume', kind: 'case',
          stem: '换一台练习机：df 报告 /srv/desk 所在文件系统已用 8G；du -sh /srv/desk/today 报告 120M，没有读错提示。队友说数字应该相等。哪项解释最稳妥？',
          choices: [
            ['8G 是 today 的大小，120M 是文件系统所剩容量', '这把两个输出的对象及“已用/可用”都弄反了；du 不报告剩余容量。'],
            ['差额一定是已删除但仍打开的文件', '此类文件可能造成差异，但仅对一个子目录运行 du，其他目录的用量还没纳入，不能锁定原因。'],
            ['差额一定是 inode 本身占满了空间', '这两个量是磁盘空间，不是可用 inode 数；差额不能证明 inode 耗尽。'],
            ['两数范围不同：整个文件系统与 today 子树不应直接对账', 'df 已用量覆盖该文件系统，du 的 120M 只覆盖指定子树；两者不等本身不是异常。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'service-journal',
      title: '把服务状态与本次启动的日志对齐',
      goal: '对已知 systemd 系统单元区分当前状态、限定范围的历史记录和业务健康；为空结果写出不越界的结论。',
      notes: [
        'systemctl is-active 查管理器此刻看到的活动状态，不等于业务探活。journalctl -u 按单元筛选，-b 限本次系统启动，-n 限最后若干条。',
        '本关使用采用 systemd 的发行版和系统服务，不是用户单元。普通账号能看到的日志取决于授权；日志也可能只存在内存中或已轮换。',
      ],
      sources: [
        { label: 'systemd：systemctl 的 is-active 与 is-enabled', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemctl.html' },
        { label: 'systemd：journalctl 的启动、单元、条数和权限范围', url: 'https://www.freedesktop.org/software/systemd/man/latest/journalctl.html' },
      ],
      questions: [
        {
          id: 'latest-unit', kind: 'command',
          stem: '交接单只要本次系统启动内、与 desk-clock.service 有关、当前账号可见的最后 20 条日志，不进入翻页器。选哪条？',
          choices: [
            ['journalctl -b -n 20 --no-pager', '限制了启动和条数，却没有限制单元；其他服务的日志可能占满这 20 条。'],
            ['journalctl -b -u desk-clock.service -n 20 --no-pager', '同时限定启动、单元和最后条数；--no-pager 直接输出，少于 20 条时只返回已有的。'],
            ['journalctl -b -1 -u desk-clock.service -n 20 --no-pager', '-b -1 指上一次启动；即使保留有旧日志，也不是题目要求的这次启动。'],
            ['journalctl -u desk-clock.service -n 20 --no-pager', '缺少本次启动条件；如果这次记录太少，仍可能读到之前启动的日志。'],
          ], answer: 1,
        },
        {
          id: 'active-not-enabled', kind: 'output',
          stem: '对同一个合成单元得到下面的状态。哪项交接记录没有把这两种状态混为一谈？',
          evidence: '$ systemctl is-active desk-clock.service\nactive\n$ systemctl is-enabled desk-clock.service\ndisabled',
          choices: [
            ['单元现在未运行，因为它是 disabled', 'disabled 说的是单元文件未启用，不是活动状态；第一条已返回 active。'],
            ['单元已启用，因为当前是 active', 'active 是当前管理器状态，不会把启用状态自动改成 enabled。'],
            ['本次业务已成功，且下次开机会成功', '两项都未检查业务结果，当前活动状态也不是对下一次启动的预测。'],
            ['单元当前活动，但未启用；仍可能被手动或作为依赖启动', '是否活动和是否启用是两个问题。disabled 不是 masked，也不等于任何时候都无法启动。'],
          ], answer: 3,
        },
        {
          id: 'empty-journal', kind: 'case',
          stem: '新值班员只有普通账号。她执行下列只读查询，准备写一句结论。哪句能由当前结果支持？',
          evidence: '$ journalctl -b -u desk-clock.service -n 20 --no-pager\n-- No entries --',
          choices: [
            ['当前账号在本次启动可查询的日志里没有该单元的匹配条目', '空集只描述此次查询；可见范围、保留策略和启动范围都可能影响结果。'],
            ['这个服务在所有启动中都没产生过日志', '-b 排除了其他启动；即便去掉它，也不能代表未保留或无权查看的历史。'],
            ['系统当前没有这个服务单元', '日志查询没有装载状态字段；空结果不能替代查询该单元当前状态。'],
            ['服务在本次启动内从未出过错', '没有可见记录不等于运行无错，服务也可能不向 journal 记录相关事件。'],
          ], answer: 0,
        },
      ],
    },
  ],
} satisfies Course;
