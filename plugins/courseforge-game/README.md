# 课件工坊玩一玩 · 0.2.0

把知识变成通关所需的决定，验证每关可解，让玩家看懂后果并换策略。可只改规则、只审稿或正式制作。

[复制给任意 AI 的完整说明](../../prompts/game.md) · [玩法选择与验收](skills/courseforge-game/SKILL.md) · [原稿字段](skills/courseforge-game/references/authoring.md)

## 适合什么问题

当学生要运用知识来决定下一步时，按目标选择拼装、先试后分、精细调节、路径规划、情境表达或运算。失误能看出为什么，下一次操作可以验证另一种策略。

内置拼接支持每关寻找多种不同组合。四数运算支持非负整数、整除、一步提示和可解的随机练习。其他玩法或运算规则按目标另做。

## 校验已有原稿

在本插件目录使用 Python 3.10+ 标准库。下列命令检查每关实际可达的组合数或每组数字能否得到目标。不打开模板、不写文件，不能追加输出路径。是否好玩、画面和操作能否看懂仍需另外检查。

```sh
python -B -X utf8 skills/courseforge-game/scripts/build.py --check work.json
```

仅正式制作时指定尚不存在的输出文件。

```sh
python -B -X utf8 skills/courseforge-game/scripts/build.py work.json index.html
```
