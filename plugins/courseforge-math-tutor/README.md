# 课件工坊 · 数学讲解

把一道题做成能暂停、回拖、按步骤重听的离线课件。可以提供原题、题图，也可以让 AI 根据学段和教学目标出题、写推导并编排讲解。把生成的 HTML 发给学生，在手机或电脑浏览器里打开即可。

[复制给 AI 的制作说明](../../prompts/math-tutor.md) · [技能说明](skills/courseforge-math-tutor/SKILL.md) · [课稿字段](skills/courseforge-math-tutor/references/authoring.md) · [分段配音](skills/courseforge-math-tutor/references/narration.md)

## 按课堂任务选模式

| 想让学生做什么 | 课稿设置 | 学生可以怎样学 |
| --- | --- | --- |
| 跟着板书理解解法 | [自编推导](skills/courseforge-math-tutor/references/authoring.md#自编推导) `steps` | 回到任意一步，观察圈画、划线和式子中发生变化的部分。 |
| 看方程怎样变形 | [一元一次方程](skills/courseforge-math-tutor/references/authoring.md#一元一次方程) `linear` | 按整数系数自动推导 `ax + b = c`，用精确分数验算。符合条件的题还能用等长条演示。 |
| 尝试写下一行等式 | [分步练习](skills/courseforge-math-tutor/references/authoring.md#分步练习) `linear` 加 `"practice": true` | 观察天平、检查移项和除法，回听错因，改正后代回，再练同份课稿中的变式。 |
| 验证垂直平分线性质 | [平面几何](skills/courseforge-math-tutor/references/authoring.md#垂直平分线) `bisector` | 拖动一个点，同时比较它到线段两个端点的距离。 |
| 理解空间几何 | [三维讲题](skills/courseforge-math-tutor/references/solid.md) `solid` | 跟随讲解连辅助线、补截面、观察外接球。点小问定位板书，旋转模型或拖动切面核对面积。 |

## 三维讲题怎么用

安装数学讲解技能后，新建对话，附上题图，再告诉 AI 希望学生在哪一步动手。

> 用 $courseforge-math-tutor 讲这道立体几何题。按小问同步板书、讲解和模型。画出截面前，先让我猜它有几条边。最后保留切片滑块，让我验证自己的猜想。

课稿用同一组坐标定义模型、标记点和切面。播放器会计算平面与各条棱的交点，按顺序连接，显示当前截面面积。拖动切片会暂停讲解，点击「归零」回到原截面，点击「回到讲解」恢复原来的镜头和进度。

当前三维模式处理平面切凸多面体。每份三维课可以收录多道题，和二维板书分开导出。自编推导与几何证明需要备课者复核。错题记录保存在当前浏览器，换设备或清除存储后可能无法找回。

## 从课稿生成离线文件

在仓库根目录使用 Python 3.9 或更高版本。把课稿和音频放在本地 `work/` 目录，下面两条命令依次校验课稿、生成新的 HTML。

```sh
python3 -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py --check work/work.json
python3 -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py work/work.json work/lesson.html
```

构建器只需 Python 标准库。配音可选，已有录音可以随课稿装订。分享前试一次暂停、回拖、切题和断网播放，检查题意、推导、读数和声音是否一致。
