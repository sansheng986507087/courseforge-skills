# 课件工坊动态课件 · 0.4.1

从学生的猜想出发，改变条件、保留对照，用图形和读数解释变化。可以只改规则、只审稿，或正式制作一节互动课。

[复制给任意 AI 的完整说明](../../prompts/courseware.md) · [选型与验收](skills/courseforge-courseware/SKILL.md) · [原稿字段](skills/courseforge-courseware/references/authoring.md)

可直接制作[杠杆实验与分步讲解](skills/courseforge-courseware/references/leverlab.md)、[一次函数、几何与数轴画板](skills/courseforge-courseware/references/mathlab.md)和[双轨摩擦对照实验](skills/courseforge-courseware/references/sciencelab.md)。支持单文件断网操作，摩擦实验记录可导出为数据图表原稿。

杠杆课支持预测、语音和圈画同步、回拖重演、自由实验与记录对照。按[杠杆模型的字段](skills/courseforge-courseware/references/leverlab.md)新建原稿。需要声音时按[配音说明](skills/courseforge-courseware/references/narration.md)添加分段录音。数据在本地计算，可导出 CSV。

## 适合什么问题

当孩子对“哪个条件导致变化”有两种想法时，让他亲手改变其中一个，保留前后条件，再用证据解释。也可以根据主题采用结构拆合、过程干预、重复试验或语境比较。正式选型前先读材料和目标。

除上面三种探究课件外，原有模板仍可做等长路段、平行四边形单次剪拼。支持保存、回到对照和辨别多条件变化。选填 `investigation` 可核对改变一个条件后的预期，并在学生到达该状态时追问。其他模型需单独实现。

## 校验已有原稿

在本插件目录使用 Python 3.10+ 标准库。下列命令只读取原稿，报告初始读数与预设实验结果。校验不会打开模板或写入文件，不能再加输出路径。视觉、交互与提问是否合适仍需另外检查。

```sh
python -B -X utf8 skills/courseforge-courseware/scripts/build.py --check work.json
```

仅正式制作时指定尚不存在的输出文件。

```sh
python -B -X utf8 skills/courseforge-courseware/scripts/build.py work.json index.html
```
