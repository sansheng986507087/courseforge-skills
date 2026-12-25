# 从一张表制作离线比较图

先明确学生要比较哪些同量纲的类别，以及数值怎样取得。缺测写 `null`，不要把未知项补成零。需要原始数据时先取得数据，只有用户同意模拟时才使用明确标注的示例值。趋势、构成、负数或双单位数据不适合直接套用这个零起点条形图。

## 可以直接运行的原稿

以下是**模拟示例**，只用于检查生成器。把 JSON 保存为 UTF-8 的 `work.json`。

```json
{
  "id": "practice-height",
  "title": "哪盆豆苗长得高",
  "audience": "三年级",
  "measure": "高度",
  "unit": "厘米",
  "digits": 1,
  "itemName": "盆豆苗",
  "source": "模拟示例，供练习读图。",
  "period": "示例观测日为播种后第 7 天",
  "method": "从土面量到植株顶端。没有记录的盆栽标为缺测。",
  "rows": [
    {"label": "甲", "group": "窗边", "value": 5.6},
    {"label": "乙", "group": "窗边", "value": 7.2},
    {"label": "丙", "group": "走廊", "value": null}
  ]
}
```

在本技能目录内运行以下命令。只需要 Python 3.10 或更高版本的标准库。

```sh
python -B -X utf8 scripts/build.py work.json comparison.html
```

更改数据后换一个输出名。构建器拒绝覆盖文件。交付 `comparison.html` 和 `work.json`，使用者双击 HTML 就能离线阅读。

## 改作自己的图

- `id` 用小写英文字母开头，可含数字、下划线与短横线。替换 `title`、`audience`、`measure` 和 `unit`。可选的 `itemName` 接在“哪”之后，默认“一项”。
- `source` 说明可核对的数据来源，`period` 说明时间或测量范围，`method` 说明统计口径和限制。源数据有单位差异时先统一单位。不要用一次差异推断原因。
- `rows` 允许 2 至 60 个类别。每行有唯一的 `label` 和一个用于筛选的 `group`。同组放一起，初始顺序按原稿。普通测量填写数字 `value`，范围为 0 至 10 亿，不能用带单位的字符串。至少一项有实测值。
- `digits` 是显示的小数位数，默认 0，可选 0 至 4。每行先四舍五入再显示、排序、判断并列和计算差值。选好精度，避免把重要差异舍掉。缺测项排在数值之后。
- 比较录音时长时把单位设成“秒”，每行可用 `clips` 代替 `value`。每段填写 WAV 的实际采样帧数 `frames` 与每秒采样帧数 `rate`。不能同时给两种输入。录音行可省略 `group`，此时按录音段数自动分组。每行先把所有 `frames / rate` 精确相加，再按 `digits` 舍入一次。全表都是录音时，当前分组合计取表中各行显示值之和。写清是否包含静音、间隔或等待。

以下标准库片段读取选定文件的元数据。把输出数组放进对应行，保留原始录音供复核，生成的网页只包含数字。

```python
import json
import wave

clips = []
for path in ["part-1.wav", "part-2.wav"]:
    with wave.open(path, "rb") as audio:
        clips.append({"frames": audio.getnframes(), "rate": audio.getframerate()})
print(json.dumps(clips))
```

## 交付前

核对横轴从零开始，原始表和网页读数逐项一致。筛选后比较横条、差值、明细与答案，切换排序并复位。试一下并列、零值和只剩缺测的分组。在窄屏用手指点横条，在电脑用 Tab 和回车操作。
