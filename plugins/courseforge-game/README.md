# 课件工坊玩一玩

围绕知识目标设计能直接操作、反馈原因、过关和重新挑战的小游戏。

[复制给任意 AI 的完整说明](../../prompts/game.md) · [原稿格式](skills/courseforge-game/references/authoring.md) · [Skill](skills/courseforge-game/SKILL.md)

可以把这句话附在制作说明后面。

> 做一个一年级凑十小游戏，用不同长度的木板把桥补到十格，支持拖放和点选。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-game/scripts/build.py work.json lesson.html
```

把目标、可用物品、反馈和重开写进规则。先找出能通关的组合，再验证可选物用完、重复点击、整局重开。
