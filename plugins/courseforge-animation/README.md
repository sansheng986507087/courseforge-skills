# 课件工坊 动画演示

用可回拖的时间轴、观察定格和半速回看讲清变化过程与因果。

[复制给任意 AI 的完整说明](../../prompts/animation.md) · [原稿格式](skills/courseforge-animation/references/authoring.md) · [Skill](skills/courseforge-animation/SKILL.md)

用 `steps[].observeAt` 定格在转折处，`camera` 让观察区域和图层共用一条时间轴。需要辨析错误时，`question.replay` 从变化前半速播到证据帧并停住。旧原稿仍按原有步骤播放。内置工具输出无声动画。

## 只改规则或只审稿

只改规则时不制作作品。只审稿时可把这句话附在复制版后。

> 只审我的动画原稿，指出哪个时刻看不清关键变化，建议如何调整镜头和回看片段。

有现成原稿时可在本目录用 Python 3.10 或更高版本运行以下命令。只读原稿，不加载模板、不写文件，不接受输出路径。

```sh
python -B -X utf8 skills/courseforge-animation/scripts/build.py --check work.json
```

检查阶段边界、取景框与回看片段。仍要人工确认轨迹、遮挡和解释能否支撑结论。 校验通过不代表浏览器已经实测。

## 正式制作

> 演示正方形纸沿中线对折、剪出半颗心再展开，学生可以暂停、分步观察对称。

使用 Python 标准库。输出路径应指向尚未存在的文件，保留原稿方便修改。

```sh
python -B -X utf8 skills/courseforge-animation/scripts/build.py work.json lesson.html
```
