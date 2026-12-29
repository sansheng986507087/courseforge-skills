# 课件工坊数据图表

按教学问题设计基准比较、时序变化与占比练习，保留可追溯的原始数据。

[复制给任意 AI 的完整说明](../../prompts/data-chart.md) · [原稿格式](skills/courseforge-data-chart/references/authoring.md) · [Skill](skills/courseforge-data-chart/SKILL.md)

## 直接使用

把上面的完整说明、需求和已有材料一起发给 AI。无需安装。说“只改规则”只调整要求，说“只审稿”只检查已有内容，明确要正式制作后才生成文件。可以附上这样的要求。

> 根据我提供的表格设计一次基准比较，让学生选出相差最多的两项并核对读数。

0.2.0 的内置工具支持三种问题。类别图能固定参照项看差值，趋势图保留时间间隔并在缺测处断开，构成图区分全体和组内分母。三者的题目、读数与数据表使用同一份数据。

## 给使用本地工具的作者

在 `skills/courseforge-data-chart` 目录运行，使用 Python 3.10 或更高版本的标准库。旧原稿仍可用。只检查数据时运行下列命令，无须输出路径，不会读模板或生成文件。

```sh
python -B -X utf8 scripts/build.py --check work.json
```

正式制作时另选尚未存在的输出路径。

```sh
python -B -X utf8 scripts/build.py work.json lesson.html
```

数据校验无法判断来源是否真实或分组是否互斥。另行核对来源、缺失、换算、分母和筛选后的读数。
