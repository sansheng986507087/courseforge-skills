# 课件工坊 3D 演示

从正面、右面和上方观察模型，核对定位点重合、远近与距离。需要理解装配时再启用拆解。

[复制给任意 AI 的完整说明](../../prompts/scene-3d.md) · [原稿格式](skills/courseforge-scene-3d/references/authoring.md) · [Skill](skills/courseforge-scene-3d/SKILL.md)

正面、右面与俯视能显示不同的遮挡关系。“原视角”单独恢复镜头。`observations` 从组装定位点核对投影重合、远近与距离，`questions` 提供带线索的点选练习。两者均可省略。WebGL 和离线二维投影共用坐标与选择。

## 只改规则或只审稿

只改规则时不制作作品。只审稿时可把这句话附在复制版后。

> 只审我的结构原稿，核对切换正面、右面、俯视时的定位点关系和拆合后的读数。

有现成原稿时可在本目录用 Python 3.10 或更高版本运行以下命令。只读原稿，不加载模板、不写文件，不接受输出路径。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/build.py --check work.json
```

检查部件引用、几何参数和可选的 `expected` 预期值。仍要人工核对遮挡、贴合与题意。浏览器效果需另行实测。

## 正式制作

> 给三年级做可旋转、拆开的几何灯塔，找一找圆柱和圆锥，另提供二维正视图。

使用 Python 标准库。输出路径应指向尚未存在的文件，保留原稿方便修改。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/build.py work.json lesson.html
```
