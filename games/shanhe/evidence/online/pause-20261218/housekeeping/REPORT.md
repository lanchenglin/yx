# 山河起业（yx 仓库的 `feat/shanhe-pvp`）清理 — 2026-12-18

用户的要求：开发先停，文档写清楚、提交推送之后，清理这个仓库相关的缓存、镜像之类，腾磁盘空间。
提交与推送已在清理之前做完（8 个提交，到 `765a69e8`，已推到 origin 的 `feat/shanhe-pvp`）。

## 删了什么

| 对象 | 数量 | 文件 | 逻辑大小 | 依据 |
| --- | --- | --- | --- | --- |
| `D:\YXGames\Shanhe-*` 里的 `library` | 76 个文件夹 | 32,300 | 2.55 GiB | Creator 导入工程时自己生成的缓存 |
| `D:\YXGames\Shanhe-*` 里的 `temp` | 75 个文件夹 | 8,755 | 0.28 GiB | Creator 构建时自己生成的缓存（039 的留着，见下） |
| 合计 | 151 个文件夹 | 41,055 | 2.83 GiB | 见下 |
| docker 容器 `quizzical_poitras` | 1 个（Created 状态，从未启动，2026-12-11 一次测试留下的） | — | — | 挂的是 `/tmp/shanhe-space-057/mutations/511/game` |

- 依据：这个游戏每一版的 `build.sh` 新建 Windows 工程时，只从上一版拷 `settings`、`profiles`、`package.json`、`tsconfig.json`，原文是 “Creator makes library and temp itself”；151 个文件夹里没有软链接，每一个自它那一版构建之后都没有再被写过（清理前又问了一遍）。
- 删之前每个文件夹先改名（Windows 上里面只要有文件被别的程序打开，改名就失败）；当时 Cocos 编辑器开着（`CocosCreator.exe` 三个进程）。跳过的：0 个。
- D 盘可用空间：27.5 → 30.4 GiB（逻辑大小 2.83 GiB；`df` 看到的变化 2.91 GiB）。
- git 对象库：17.28 MiB 的垃圾包（`tmp_pack_OjZTKP`）和 1170 个松散对象不是这次删的——提交时 git 的自动整理清掉的（整理后：松散对象 13 个、垃圾 0，新提交的内容压缩后约 180 MiB）。

## 没动的，为什么

- `D:\YXGames\Shanhe-Online-067` 整个工程：当前版的工程，原样保留。
- `D:\YXGames\Shanhe-Online-039\temp`：057 起每一版的 strict 类型检查都读它里面的引擎声明（`dev-tests.sh`）。
- 77 份工程副本的源文件（`assets`、`settings`、`profiles`、`package.json`、`tsconfig.json`、`build-templates`）：每一版都能照原样重建，重建时 Creator 会重新生成 `library` 与 `temp`。
- `D:\YXBuilds` 下 78 份导出（270 MiB）：每一版的预览。
- `/tmp/shanhe-*`（471 项，3.96 GiB）：两个在用的身份数据目录（`shanhe-online-data-001`、`-002`，两个入口的容器挂着）、联机驱动用的恢复上下文、历次运行的完整输出与工作目录。WSL 里删东西不会让 D 盘变大（要先压缩虚拟盘），所以没动。
- docker 镜像：这个游戏用 `node:22.19.0-bookworm-slim`（两个入口在跑，另有别的项目三个容器在用）和 `yx-daemon`（strict 用的工具链，别的项目一个容器在用），都被运行中的容器占用，删不了；别的项目没在用的镜像（约 27 GB）和构建缓存（约 29 GB）不属于这次的范围，没碰。
- 别的项目的容器、工作树、端口：没碰。清理前后比对过容器清单：清理前在的每一个容器（除了上面那一个空壳）清理后都在；清单里多出来的 `cool_noether` 是清理期间别的会话自己起的临时容器（现在已不在），与这次清理无关。

## 还能再腾的（要用户定）

- **压缩 WSL 的虚拟盘**：`D:\wsl2\Ubuntu-22.04\ext4.vhdx` 现在 143.7 GiB，WSL 里面实际用 111.5 GiB，约 32 GiB 可以还给 D 盘。要先 `wsl --shutdown`（会停掉所有会话的容器）再 `wsl --manage Ubuntu-22.04-D --compact`；停 WSL 会清空 `/tmp`（山河的身份数据与工作目录、gprd、xjxt 的东西都在里面），停之前要先挪走。
- `/tmp/shanhe-space-046`–`067` 等历次运行目录共 3.96 GiB：确认不再需要完整运行、并且打算压缩虚拟盘时再清。
- docker：别的项目没在用的镜像与构建缓存。

## 文件

- `manifest.json`：总表（删了什么、多少、核对结果、留下了什么）。
- `deletions.jsonl`：每一个文件夹一行一行记（改名、删除、核对不在了、当时 D 盘可用空间）。
- `containers-before.txt` / `containers-after.txt`：清理前后的容器。
- `inventory-windows-sizes.txt`、`inventory-tmp-shanhe-sizes.txt`：动手前量的 Windows 侧与 `/tmp` 的占用。
- `dry-run-plan/`：预演（只看不删）的那一份。
