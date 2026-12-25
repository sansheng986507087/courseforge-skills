# 课件工坊动画演示

用一条可暂停、分步、回拖和重播的时间轴讲清变化过程和因果。

[复制给任意 AI 的完整说明](../../prompts/animation.md) · [原稿格式](skills/courseforge-animation/references/authoring.md) · [Skill](skills/courseforge-animation/SKILL.md)

可以把这句话附在制作说明后面。

> 演示正方形纸沿中线对折、剪出半颗心再展开，学生可以暂停、分步观察对称。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-animation/scripts/build.py work.json lesson.html
```

确定关键状态、过渡时长、标签和操作提示。涉及投影或折叠时检查厚度、遮挡、前后层次与对称的方向。
