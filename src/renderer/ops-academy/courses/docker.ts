import type { Course } from '../types.js';

export default {
  id: 'docker',
  title: 'Docker：读懂一台主机上的应用',
  intro: '交接一台隔离的 Linux 练习机：Docker CLI 已指向本机引擎，你获准只读查看本机的练习容器、镜像、卷、网络及脱敏日志。最后一关另有已选定的 Compose v2 项目。以下都是纸上诊断，输出均为模拟节选，不连接引擎。',
  lessons: [
    {
      id: 'inventory',
      title: '分清退出的容器和留下的镜像',
      goal: '用 ps 回答“实例是什么状态”，用 images 回答“本机有什么镜像”，不把标签数当作实例数。',
      notes: [
        '容器是从镜像创建的实例。docker ps 默认只列运行中的容器；加 --all 才把已经退出的实例也纳入范围。',
        '镜像的仓库名和标签是引用。同一个 IMAGE ID 可以有多个标签；镜像列表不记录容器是否正在运行。',
      ],
      sources: [
        { label: 'Docker：容器列表及状态过滤', url: 'https://docs.docker.com/reference/cli/docker/container/ls/' },
        { label: 'Docker：本地镜像、仓库与标签', url: 'https://docs.docker.com/reference/cli/docker/image/ls/' },
      ],
      questions: [
        {
          id: 'exited-only', kind: 'command',
          stem: '值班记录只要本机当前状态为 exited 的容器，既不要运行中的实例，也不要镜像。哪条命令直接给出这个集合？',
          choices: [
            ['docker ps', '默认只列运行中的容器，恰好会漏掉要找的退出实例。'],
            ['docker ps --all --filter status=exited', '--all 纳入停止的容器，再按当前状态筛到 exited。'],
            ['docker images', '列出本地镜像引用，不按容器状态列实例。'],
            ['docker ps --all', '退出的实例在其中，但运行中和其他状态也在，不能直接作为所需清单。'],
          ], answer: 1,
        },
        {
          id: 'shared-image', kind: 'output',
          stem: '这两行能支持哪条交接记录？',
          evidence: '模拟输出：docker images（节选）\nREPOSITORY   TAG       IMAGE ID\nledger-api   stable    6dcd4ce23d88\nledger-api   v2        6dcd4ce23d88',
          choices: [
            ['本机正运行两个 API 容器', '行代表镜像引用；有多少容器在运行得看容器列表。'],
            ['stable 一定比 v2 更新', '标签名不是先后顺序，表中也没有标签更新时间。'],
            ['这两个标签指向同一个本地镜像 ID', '仓库和标签列给出两个引用，而 IMAGE ID 相同；这不是两份独立镜像的证据。'],
            ['有一个名叫 stable 的容器退出了', 'stable 在 TAG 列，不是容器名；表中没有容器状态。'],
          ], answer: 2,
        },
        {
          id: 'missing-instance', kind: 'case',
          stem: '同事说“镜像还在，报表任务肯定还在跑”。按这次盘点，哪条回复最准确？',
          evidence: '模拟盘点（同一时刻）\ndocker images：report-job:nightly 在本地镜像列表中\ndocker ps --all：名为 report-nightly 的容器使用 report-job:nightly，STATUS 为 Exited (0) 2 hours ago',
          choices: [
            ['镜像引用还在，但这个容器已退出，不能算作运行中的任务', '两个列表描述不同对象；退出码 0 是上次进程的退出状态，不是当前运行标记。'],
            ['标签 nightly 表示容器必定会在今晚再运行', '标签标识镜像引用，不描述定时任务。'],
            ['退出码 0 表示该容器正在健康运行', '退出码描述已结束的进程，容器状态仍是 Exited。'],
            ['report-job:nightly 是这个容器的唯一实例', '给出的只是一个已命名容器的记录，不能排除别的实例使用同一镜像。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'inspect',
      title: '从容器详情还原运行配置',
      goal: '定位容器的镜像引用、挂载目标和已发布端口，读出每个值属于容器侧还是主机侧。',
      notes: [
        'inspect 返回结构化详情。用 --format 只取工单需要的字段，例如 .Config.Image；不需要抄录整份配置。',
        '挂载的 Destination 是容器内路径；端口映射的键是容器端口/协议，HostIp 和 HostPort 才是主机侧绑定。',
      ],
      sources: [
        { label: 'Docker：inspect 的字段与格式模板', url: 'https://docs.docker.com/reference/cli/docker/inspect/' },
        { label: 'Docker：用 Mounts 核对卷挂载', url: 'https://docs.docker.com/engine/storage/volumes/' },
        { label: 'Docker：端口发布与地址绑定', url: 'https://docs.docker.com/engine/network/port-publishing/' },
      ],
      questions: [
        {
          id: 'image-ref', kind: 'command',
          stem: '只取容器 ledger-api 创建时配置的镜像引用（例如 ledger-api:v2），不要镜像 ID、状态或端口。选哪条？',
          choices: [
            ["docker inspect --type container --format '{{.Image}}' ledger-api", '容器顶层 Image 是镜像 ID，不是创建时传入的名称或标签。'],
            ["docker inspect --type container --format '{{.State.Status}}' ledger-api", 'State.Status 取容器状态，例如 running，而非镜像引用。'],
            ['docker port ledger-api', '查看容器端口发布情况，不读取镜像配置字段。'],
            ["docker inspect --type container --format '{{.Config.Image}}' ledger-api", 'Config.Image 保存创建时指定的镜像引用，模板只打印这一项。'],
          ], answer: 3,
        },
        {
          id: 'mount-side', kind: 'output',
          stem: '从 ledger-api 的这项挂载记录，能确定什么？',
          evidence: '模拟输出：docker inspect 的 Mounts 数组中的一项（节选）\n{"Type":"volume","Name":"ledger-data","Source":"/var/lib/docker/volumes/ledger-data/_data","Destination":"/var/lib/ledger","RW":false}',
          choices: [
            ['容器通过 /var/lib/ledger 只读使用命名卷 ledger-data', 'Name 标识卷，Destination 是容器内目标；RW 为 false 说明这个挂载不是读写挂载。'],
            ['容器应把 Source 当作自己的挂载目标路径', 'Source 是示例中主机侧的卷数据位置，不能和容器内的 Destination 对调。'],
            ['这是把主机目录直接绑定进去的 bind mount', 'Source 虽是路径，但 Type 明确为 volume，不是 bind。'],
            ['所有使用 ledger-data 的容器都只能读', 'RW 描述本容器的这项挂载，不能代表卷在别的容器中的挂载模式。'],
          ], answer: 0,
        },
        {
          id: 'published-side', kind: 'case',
          stem: '工单只问“这条 TCP 发布配置两端分别是什么”，不要求探测连通性。怎样填？',
          evidence: '模拟输出：ledger-api 的 NetworkSettings.Ports\n{"8080/tcp":[{"HostIp":"127.0.0.1","HostPort":"18080"}]}',
          choices: [
            ['主机 127.0.0.1:8080 → 容器 18080/tcp', '把端口方向写反了；HostPort 是主机端口。'],
            ['主机 127.0.0.1:18080 → 容器 8080/tcp', '主机侧取 HostIp 和 HostPort，容器侧取键 8080/tcp；这条记录本身不证明应用已就绪。'],
            ['主机所有 IPv4 地址:18080 → 容器 8080/tcp', '这项绑定明确给出回环地址，不是表示所有接口的 0.0.0.0。'],
            ['主机 127.0.0.1:18080 → 容器 8080/udp', '协议也是键的一部分，本项标的是 tcp。'],
          ], answer: 1,
        },
      ],
    },
    {
      id: 'logs',
      title: '截取交接所需的容器日志',
      goal: '区分一次性尾部快照和持续跟随，避免把少量应用日志当作完整健康证明。',
      notes: [
        '本关 ledger-api 正在运行，应用把脱敏日志写到标准输出和标准错误，当前日志驱动支持 docker logs。--tail 的单位是行，不是秒。',
        '--follow（-f）会继续等新输出。它和 --tail 可以组合：后者控制开始时带多少历史行。',
      ],
      sources: [{ label: 'Docker：logs 的 tail、follow 和时间参数', url: 'https://docs.docker.com/reference/cli/docker/container/logs/' }],
      questions: [
        {
          id: 'last-lines', kind: 'command',
          stem: '只取 ledger-api 现有日志的最后至多 20 行，读完立即返回。哪条命令符合？',
          choices: [
            ['docker logs --since 20s ledger-api', '按最近 20 秒过滤；行数随输出频率而变。'],
            ['docker logs --tail 20 -f ledger-api', '起点正确，但 -f 会在历史行后继续等新日志。'],
            ['docker logs --tail 20 ledger-api', '取末尾至多 20 行，不加跟随选项，读取现有记录后返回。'],
            ['docker logs --timestamps ledger-api', '给日志加时间戳，不限制到末尾 20 行。'],
          ], answer: 2,
        },
        {
          id: 'retry-window', kind: 'output',
          stem: '交接时，哪条结论恰好落在这份证据的范围内？',
          evidence: '模拟输出：docker logs --tail 2 ledger-api\n10:14:05 job=rollup attempt=1 result=timeout\n10:14:07 job=rollup attempt=2 result=ok',
          choices: [
            ['该容器自启动以来只处理过两次尝试', '--tail 2 截取末尾两行，不代表完整历史。'],
            ['这个容器以后不会再出现超时', '第二次尝试的结果只说明当时，不能预测后续。'],
            ['应用所在主机一定出现了网络故障', 'timeout 是应用记录的结果，没有指出根因发生在哪一层。'],
            ['这两行记录了 rollup 的一次超时，随后第二次尝试返回 ok', '两行的任务名、时间和尝试编号支持这个顺序，无需推断主机或其他任务的状态。'],
          ], answer: 3,
        },
        {
          id: 'new-lines', kind: 'case',
          stem: '同事已读过历史日志，接下来只想从订阅时起观察 ledger-api 的新输出，不先补任何旧行。选哪条？',
          choices: [
            ['docker logs --tail 0 -f ledger-api', '--tail 0 不回放已有行，-f 接着跟随容器的新输出。'],
            ['docker logs --tail 0 ledger-api', '不会回放旧行，但也不会等待新行。'],
            ['docker logs -f ledger-api', '会跟随新行，但未限制初始尾部，可能先返回可用历史。'],
            ['docker logs --tail 1 -f ledger-api', '也会跟随，但若有历史，会先带出最后一行。'],
          ], answer: 0,
        },
      ],
    },
    {
      id: 'resources',
      title: '区分当下用量和配置上限',
      goal: '给指定容器取一次资源样本，用正确的单位解释内存用量，不用单点快照推断历史峰值。',
      notes: [
        'stats 默认持续刷新；--no-stream 只取一份样本。MEM USAGE / LIMIT 分别是显示的用量和可用上限，右值本身不能证明容器显式配置过限制。',
        '内存硬上限是配置，不等于已经分配的内存。CPU 百分比、内存占比、网络和块设备 I/O 也是不同的量。',
      ],
      sources: [
        { label: 'Docker：stats 输出列与单次采样', url: 'https://docs.docker.com/reference/cli/docker/container/stats/' },
        { label: 'Docker：容器运行时资源约束', url: 'https://docs.docker.com/engine/containers/resource_constraints/' },
        { label: 'Docker：用 inspect 取指定字段', url: 'https://docs.docker.com/reference/cli/docker/inspect/' },
      ],
      questions: [
        {
          id: 'one-sample', kind: 'command',
          stem: 'ledger-api 正在运行。只为它采集一份含 CPU 和内存用量的样本，不保持刷新。选哪条？',
          choices: [
            ['docker stats ledger-api', '限定了容器，但默认会持续输出样本。'],
            ['docker ps --size --filter name=ledger-api', 'size 展示容器文件系统大小，不是 CPU 与内存样本。'],
            ['docker stats --no-stream ledger-api', '指定容器并关闭连续输出，第一份统计即可用于交接。'],
            ['docker logs --tail 1 ledger-api', '读到的是一行应用日志，而非引擎的资源采样。'],
          ], answer: 2,
        },
        {
          id: 'memory-ratio', kind: 'output',
          stem: '哪条记录正确解释这一次采样？',
          evidence: '模拟输出：docker stats --no-stream ledger-api（节选）\nNAME         CPU %   MEM USAGE / LIMIT   MEM %\nledger-api   2.50%   192MiB / 256MiB     75.00%',
          choices: [
            ['容器当前 CPU 使用率为 75%', '75% 位于 MEM % 列；CPU % 列这次是 2.50%。'],
            ['本次显示内存用量 192 MiB，约为所示上限的四分之三', '192 除以 256 等于 0.75，对应 MEM %；这不是历史平均值。'],
            ['过去一小时的内存峰值为 192 MiB', '单次采样没有给出过去一小时的时间序列或最大值。'],
            ['容器现在还可以再用 256 MiB', '256 MiB 是所示总上限，不是剩余量。'],
          ], answer: 1,
        },
        {
          id: 'configured-memory', kind: 'case',
          stem: '同事把 inspect 的数值记为“进程实际占了 256 MiB”。根据这两条记录，应该怎样更正？',
          evidence: '模拟摘录：ledger-api\ninspect 字段 HostConfig.Memory（字节）= 268435456\nstats 同时段的一次采样：MEM USAGE / LIMIT = 96MiB / 256MiB',
          choices: [
            ['容器已经用满内存，因为 268435456 字节等于 256 MiB', '换算正确，但这是显式配置的硬上限，不是用量。'],
            ['容器保留了 96 MiB，运行时一定不会超过它', '96 MiB 是一次用量采样，不是预留或限制。'],
            ['之前一定发生过内存不足终止', '配置与采样均未记录终止事件，推不出此前的 OOM。'],
            ['容器配置的内存硬上限为 256 MiB；采样时显示用量为 96 MiB', 'inspect 说明设置了什么；stats 说明当时用到多少，两项并不矛盾。'],
          ], answer: 3,
        },
      ],
    },
    {
      id: 'volume-network',
      title: '核对两个容器共享了什么',
      goal: '分别从命名卷、网络成员和容器挂载取证，区分共享存储与共享网络。',
      notes: [
        'volume inspect 显示卷本身的驱动和挂载点。要知道哪个容器把卷挂在哪里，读该容器的 Mounts，而不是把主机挂载点当作容器内路径。',
        '用户自定义 bridge 网络支持同网容器按名称解析。网络成员关系不能代替应用连通性检查，也不代表两个容器共享磁盘。',
      ],
      sources: [
        { label: 'Docker：查看指定卷', url: 'https://docs.docker.com/reference/cli/docker/volume/inspect/' },
        { label: 'Docker：查看指定网络', url: 'https://docs.docker.com/reference/cli/docker/network/inspect/' },
        { label: 'Docker：用户自定义 bridge 网络', url: 'https://docs.docker.com/engine/network/drivers/bridge/' },
        { label: 'Docker：卷和容器挂载的关系', url: 'https://docs.docker.com/engine/storage/volumes/' },
      ],
      questions: [
        {
          id: 'volume-driver', kind: 'command',
          stem: '已知卷名 ledger-data，交接表只缺“卷驱动”。哪条命令只返回这个卷的驱动名？',
          choices: [
            ["docker volume inspect --format '{{.Name}}' ledger-data", '返回卷名，不能区分驱动。'],
            ["docker network inspect --format '{{.Driver}}' ledger-net", '返回指定网络的驱动，和卷驱动是两类属性。'],
            ["docker volume inspect --format '{{.Mountpoint}}' ledger-data", '返回主机侧挂载点，不是驱动名。'],
            ["docker volume inspect --format '{{.Driver}}' ledger-data", '限定到已知卷，并从卷详情只取 Driver。'],
          ], answer: 3,
        },
        {
          id: 'network-members', kind: 'output',
          stem: '工单只允许依据当前快照。哪条判断成立？',
          evidence: '模拟输出：docker network inspect ledger-net（字段节选；Containers 的键已缩写）\n{"Name":"ledger-net","Driver":"bridge","Containers":{"8f2a…":{"Name":"ledger-api"},"4bc1…":{"Name":"ledger-worker"}}}',
          choices: [
            ['两个具名容器都是 ledger-net 的成员', '两项都出现在该网络的 Containers 中；快照没有测试它们的应用端口。'],
            ['ledger-worker 的应用一定能成功处理来自 ledger-api 的请求', '网络成员关系不证明进程在监听或请求能成功。'],
            ['ledger-net 是两个容器共用的卷名', '被查看的对象是 network，Driver 为 bridge，不是存储卷。'],
            ['ledger-api 只连接了这一个网络', '这是一个网络的视图，没有展示该容器的全部网络。'],
          ], answer: 0,
        },
        {
          id: 'data-sharing', kind: 'case',
          stem: '交接说“API 和 worker 同网，所以看到的报表文件相同”。两者都是本机 Linux 容器；下列哪份额外证据能确认它们把同一个命名卷的根挂到了报表目录？',
          choices: [
            ['两个容器都能按名称解析到对方', '这是网络名称解析的证据，不涉及文件系统。'],
            ['两者都有容器内目录 /reports', '路径同名并不代表背后是同一个存储对象。'],
            ['两者 Mounts 均为 Type=volume、Name=ledger-reports、Destination=/reports，且都未选择卷内子目录', '同一引擎上的同名卷、同一挂载目标且未选子目录，正好对应本题要核对的共享挂载。'],
            ['两个容器都使用 local 驱动的卷', '不同卷可以使用同一驱动；还需要核对卷名和容器内目标。'],
          ], answer: 2,
        },
      ],
    },
    {
      id: 'compose-services',
      title: '按 Compose 服务交接实例与日志',
      goal: '把 Compose v2 项目的服务定义、当前实例和分服务日志对上号。',
      notes: [
        '本关位于受权的 ledger 项目目录，Compose v2 已选中正确的项目和文件，无额外 profile。服务名来自配置；同一服务可以有零个或多个容器。',
        'compose ps 的 SERVICE 是定义名，NAME 是实例名。compose logs 接受服务名，--tail 的行数按该服务的每个容器计算。',
      ],
      sources: [
        { label: 'Docker Compose：config --services', url: 'https://docs.docker.com/reference/cli/docker/compose/config/' },
        { label: 'Docker Compose：ps 的实例与服务列', url: 'https://docs.docker.com/reference/cli/docker/compose/ps/' },
        { label: 'Docker Compose：按服务取日志', url: 'https://docs.docker.com/reference/cli/docker/compose/logs/' },
      ],
      questions: [
        {
          id: 'defined-services', kind: 'command',
          stem: '交接需要配置中定义的所有服务名，每行一个；某服务尚无容器也要列出。哪条命令合适？',
          choices: [
            ['docker compose ps --all', '能显示已创建但已退出的容器，不能列出从未创建实例的服务定义。'],
            ['docker compose config --services', '根据项目配置输出服务名，不要求服务已有运行实例。'],
            ['docker compose ps --services', '从项目容器状态取服务名，与配置中全部定义不是一回事。'],
            ['docker compose config --volumes', '从同一份配置取卷名，不是服务名。'],
          ], answer: 1,
        },
        {
          id: 'service-instance', kind: 'output',
          stem: '仅根据这次项目状态，哪条交接说明是准确的？',
          evidence: '模拟输出：docker compose ps --all（节选）\nNAME              SERVICE   STATUS\nledger-api-1      api       Up 4 minutes\nledger-api-2      api       Up 4 minutes\nledger-worker-1   worker    Exited (0) 1 minute ago',
          choices: [
            ['api-1 和 api-2 是两个不同的服务定义', '两行的 SERVICE 都是 api，变化的是实例名。'],
            ['worker 的服务定义已不存在', 'Exited 说明容器已退出，不能据此推断配置中移除了服务。'],
            ['项目的 API 一定能正常响应用户请求', 'Up 说明容器在运行，并未证明应用层请求成功。'],
            ['表中 api 有两个运行实例，worker 有一个已退出实例', '按 SERVICE 分组并分别读各行 STATUS，即可得到这份实例记录。'],
          ], answer: 3,
        },
        {
          id: 'service-tail', kind: 'case',
          stem: 'api 服务有两个运行实例，worker 也在产生日志。只要每个 api 实例最后至多 5 行，取完即返回。如何读？',
          choices: [
            ['docker compose logs --tail 5 api', '服务参数限制到 api；--tail 5 对每个容器生效，未跟随，不是两个实例合计最多 5 行。'],
            ['docker compose logs --tail 5', '没指定服务，worker 的日志也可能被包含。'],
            ['docker logs --tail 5 ledger-api-1', '只读一个具体容器，会漏掉 api 的另一实例。'],
            ['docker compose logs -f --tail 5 api', '服务和初始行数都对，但会继续跟随而不是返回。'],
          ], answer: 0,
        },
      ],
    },
  ],
} satisfies Course;
