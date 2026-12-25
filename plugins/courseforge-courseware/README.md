# 课件工坊动态课件

通过操作变量、比较读数与复位，观察数学或科学模型中的变化。

[复制给任意 AI 的完整说明](../../prompts/courseware.md) · [原稿格式](skills/courseforge-courseware/references/authoring.md) · [Skill](skills/courseforge-courseware/SKILL.md)

可以把这句话附在制作说明后面。

> 做一节互动课，让五年级学生改变平行四边形的底、高和倾斜程度，比较面积。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-courseware/scripts/build.py work.json lesson.html
```

可视化的是同一数学对象。底和高固定时水平错切只改变位置，在剪拼动画中也要保持面积。
