import type { CommandCard } from '../kubectl-reference.js';
const docker = 'https://docs.docker.com/reference/cli/docker/';
export const dockerWorkflow: CommandCard[] = [
  {id:'docker-pull-sample',group:'本地交付流程',task:'把指定标签的示例镜像下载到本机',command:'docker pull hello-world:latest',effect:'change',detail:'会联系 Docker Hub 并写入本机镜像存储，不启动容器。latest 是可移动标签，实际发布应核对批准的不可变摘要。',source:docker+'image/pull/'},
  {id:'docker-build-sample',group:'本地交付流程',task:'用可信教学 Dockerfile 构建新镜像',command:'docker build -t academy-web:lesson ./academy-web',effect:'change',detail:'最后一个参数是构建上下文，不是容器名；排除凭据等不该进入上下文的文件。构建会执行 Dockerfile 的指令并可能联网，不等同于只读检查。',source:docker+'buildx/build/'},
  {id:'docker-run-sample',group:'本地交付流程',task:'从已有示例镜像创建一个隔离的演示进程',command:'docker run --pull=never --network=none --name academy-hello hello-world:latest',effect:'change',detail:'要求本机已有该可信镜像且名字未被占用。run 创建并启动新容器；演示程序输出说明后退出，容器记录仍可在 ps -a 看到。',source:docker+'container/run/'},
  {id:'docker-exec-date',group:'本地交付流程',task:'在运行中的教学容器里查看 UTC 时间',command:'docker exec academy-web date -u',effect:'read',detail:'假设获准查看的教学容器已运行且含 date。exec 新起一个进程，这条命令只读取时间；它不能用于已退出的容器。不要把任意 exec 都当作只读。',source:docker+'container/exec/'},
  {id:'docker-compose-up',group:'本地交付流程',task:'在获批项目中按配置启动本地 Web 服务',command:'docker compose -p lesson -f compose.yaml up -d web',effect:'change',detail:'限已检查过的教学项目。默认可能连同依赖一起启动，并按配置创建或重建容器和网络。-d 是后台运行，不等于业务检查通过。',source:docker+'compose/up/'},
];
const sql='https://dev.mysql.com/doc/refman/8.4/en/';
export const mysqlWorkflow: CommandCard[] = [
  {id:'mysql-insert-teaching',group:'专用教学表的小范围写入',task:'在空的教学表添加一条记录',command:"INSERT INTO lab.learning_notes (note_id, title) VALUES (701, 'first review');",effect:'change',detail:'仅用于自己的隔离练习表，假设 note_id 为主键、701 未被使用。显式写列名；这是实际写入，autocommit 开启且未显式开始事务时成功即提交。主键冲突时应先核对已有数据。',source:sql+'insert.html'},
  {id:'mysql-update-teaching',group:'专用教学表的小范围写入',task:'按唯一主键与预期旧值修改一行',command:"UPDATE lab.learning_notes SET title = 'second review' WHERE note_id = 701 AND title = 'first review';",effect:'change',detail:'仅用于获准的隔离练习表，先 SELECT 核实主键和旧值。条件不满足可能影响零行；不要去掉 WHERE 来处理零行。是否已提交取决于当前事务。',source:sql+'update.html'},
  {id:'mysql-rollback-teaching',group:'专用教学表的小范围写入',task:'在专用连接演练事务撤销',command:"START TRANSACTION;\nUPDATE lab.learning_notes SET title = 'draft' WHERE note_id = 701 AND title = 'first review';\nROLLBACK;",effect:'change',detail:'限空闲连接上的 InnoDB 教学表，无触发器或外部副作用，不含 DDL。事务中 UPDATE 是真实写入，可持锁；ROLLBACK 只撤销本事务未提交的修改，不能撤销其他会话或已经提交的语句。',source:sql+'commit.html'},
];
