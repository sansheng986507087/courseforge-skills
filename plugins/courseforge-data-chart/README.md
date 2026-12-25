# 课件工坊数据图表

将真实数据转换成可读数、可筛选、可追溯到同源表格的交互图表。

[复制给任意 AI 的完整说明](../../prompts/data-chart.md) · [原稿格式](skills/courseforge-data-chart/references/authoring.md) · [Skill](skills/courseforge-data-chart/SKILL.md)

可以把这句话附在制作说明后面。

> 把我上传的每周借阅表做成可筛选图表，保留缺失值和原始单位，比较各年级。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-data-chart/scripts/build.py work.json lesson.html
```

先把主键和维度标清，保留原始值与必要的转换依据。没有真实数据时可以交空表与说明，但不能把样例数据放进实测结论。
