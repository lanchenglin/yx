# 历史游戏：在原分支，不在 main 当前目录

main 已整理为通用开发基线。删除的是当前树中的游戏文件，不是 Git 历史，也没有删除其他工作树或本机试玩服务。

| 分支                         | 已核验提交 | 内容                                                                                    |
| ---------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `feat/private-game-platform` | `62e7a08a` | 历史原生 Echo Gates、生成 Web 结果、Cocos 一站/三站证据、独立批次证据，以及当时平台基线 |
| `feat/cloud-haul`            | `7c7ec20b` | 《云港甩货员》完整源码、三个模式、抖音适配及验收记录                                    |
| `feat/magnet-yard`           | `e60e9223` | 《磁暴回收站》源码、班次/难度、侧边栏及当时发布记录                                     |

每个分支是否已推送要单独核对，不能把本地存在当成远端备份。查看文件无需切走现有工作树：

```bash
git show feat/private-game-platform:games/echo-gates-cocos/README.md
git show feat/private-game-platform:docs/yx/evidence/cocos-three-stations/acceptance.json
git show feat/cloud-haul:games/cloud-haul/README.md
git branch -vv
git worktree list
```

历史文档提到的 `games/echo-gates-cocos/`、`docs/yx/evidence/echo-gates-astra/`、`evidence/cocos-echo-gates/`、`evidence/cocos-three-stations/`、`evidence/isolated-batch/` 都应从 `feat/private-game-platform` 读取。不要为了修复旧链接把整款游戏恢复进 main。

若确需独立查看，可用不存在的目录创建 detached worktree：

```bash
git worktree add --detach ../yx-historical-inspection 62e7a08a
```

新游戏从 main 开始，流程见 [新游戏开发手册](new-game-workflow.zh-CN.md)。
