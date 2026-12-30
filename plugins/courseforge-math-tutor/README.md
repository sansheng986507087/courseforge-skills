# 课件工坊数学讲解

根据提供的题目生成可回拖的离线数学板书。支持一元一次方程的精确推导、等长条、逐步圈画、自编推导和可拖动的垂直平分线。题目、讲解词和音频由制作者提供，播放器按课稿选用所需的绘图组件。

[技能说明](skills/courseforge-math-tutor/SKILL.md) · [课稿字段](skills/courseforge-math-tutor/references/authoring.md) · [分段配音](skills/courseforge-math-tutor/references/narration.md)

在插件目录使用 Python 3.9 以上版本。将命令中的路径替换为本次课稿和新的输出路径。

```sh
cd skills/courseforge-math-tutor
python3 scripts/build.py --check 作品目录/work.json
python3 scripts/build.py 作品目录/work.json 作品目录/讲解.html
```

装订使用标准库。播放时无需连接讲题服务。
