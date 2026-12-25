# 课件工坊3D 演示

创建可旋转、拆解与点选的三维模型，配套共用同一数据的二维观察。

[复制给任意 AI 的完整说明](../../prompts/scene-3d.md) · [原稿格式](skills/courseforge-scene-3d/references/authoring.md) · [Skill](skills/courseforge-scene-3d/SKILL.md)

可以把这句话附在制作说明后面。

> 给三年级做可旋转、拆开的几何灯塔，找一找圆柱和圆锥，另提供二维正视图。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/build.py work.json lesson.html
```

为每个部件记录中心、几何形状、方向和用途。检查透明部件、内部遮挡、投影方向以及降级视图。
