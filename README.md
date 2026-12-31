<p align="center">
  <a href="https://ai.yadong0920.chatgpt.site/"><img src=".github/courseforge.svg" width="100%" alt="课件工坊 · CourseForge"></a>
</p>

<p align="center"><strong>让学生翻开故事、转动图形、亲手做实验。</strong></p>

<p align="center">
  <a href="https://ai.yadong0920.chatgpt.site/"><strong>三生三世的小屋</strong></a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#九个教学技能">技能目录</a> ·
  <a href="#安装到-codex">安装</a>
</p>

**课件工坊（CourseForge）** 提供 9 个 AI 教学技能，帮老师和家长把题图、课文和实验数据做成互动课件。课件可以打包成**一个离线 HTML 文件**，用手机或电脑浏览器打开。教案、讲义和练习单可导出为**可编辑的 Word 文档**。

## 在线体验

- **[听一本绘本](https://mo-xiao-sheng-dong-tai-hui-ben.yadong0920.chatgpt.site/#books)**　翻开《一粒米走到餐桌前》，跟着墨小生去稻田里，看看碗里的米饭从哪里来。
- **[转动三角形](https://ai.yadong0920.chatgpt.site/article-math-board.html#rotation)**　从 90° 转到 180°，看三条对应点连线什么时候都经过旋转中心。
- **[展开立体图形](https://ai.yadong0920.chatgpt.site/article-math-board.html#solid-films)**　把圆柱展开一半，转到背面看切口。换成圆锥，猜猜侧面会变成什么形状。

想了解背后的做法？到作者网站 [三生三世的小屋](https://ai.yadong0920.chatgpt.site/) 读 [《欧拉讲题怎样让数学板书动起来》](https://ai.yadong0920.chatgpt.site/article-math-board.html)。

## 快速开始

**无需安装插件。** 把 [通用制作说明](AI.md) 复制给常用的 AI，或[下载原文](https://raw.githubusercontent.com/sansheng986507087/courseforge-skills/main/AI.md)作为附件上传。再写下年级、教学问题和希望学生完成的操作。下面这段可以直接试。

```text
给五年级做一个杠杆实验。
两边原本平衡，左边再加一个砝码。
只移动右边的挂点，怎样才能重新平衡？

先让学生猜方向，再让他们拖动挂点试一试。
保留前后两组读数，让学生用重量和距离解释原因。
做成手机和电脑都能打开的离线 HTML。
```

如果 AI 返回的是网页代码，把完整代码保存为 UTF-8 编码的 `index.html`，双击打开。上课前先试一次，把读数和手算结果对一对。

## 九个教学技能

点左侧的技能名，复制制作说明给 AI。用本地插件时，点右侧查看用法。

| 制作说明 | 学生能做什么 | 插件文档 |
| --- | --- | --- |
| [动态绘本](prompts/picture-book.md) | 手动翻页或整本连播，点生字看笔顺、练书写。 | [翻页配音](plugins/courseforge-picture-book/README.md) |
| [数学讲解](prompts/math-tutor.md) | 回看推导，转动几何体，拖动切面验证猜想。 | [分步讲题](plugins/courseforge-math-tutor/README.md) |
| [动态课件](prompts/courseware.md) | 暂停讲解，调节仪器，比较两组实验读数。 | [科学实验](plugins/courseforge-courseware/README.md) |
| [记忆卡](prompts/study-cards.md) | 翻卡自测，答错的题留到下一轮再练。 | [错题复习](plugins/courseforge-study-cards/README.md) |
| [玩一玩](prompts/game.md) | 用不同长度的木板搭桥凑十，再找第二种拼法。 | [关卡设计](plugins/courseforge-game/README.md) |
| [动画演示](prompts/animation.md) | 慢放剪纸过程，看缺口怎样变成对称图形。 | [动画播放](plugins/courseforge-animation/README.md) |
| [3D 演示](prompts/scene-3d.md) | 暂停齿轮传动，转到背面观察齿轮如何咬合。 | [三维场景](plugins/courseforge-scene-3d/README.md) |
| [数据图表](prompts/data-chart.md) | 把观察记录画成趋势图，区分零读数与缺测。 | [数据图表](plugins/courseforge-data-chart/README.md) |
| [知识文档](prompts/document.md) | 用练习单记录推理过程，完成后再对照解析。 | [文档导出](plugins/courseforge-document/README.md) |

<details>
<summary><strong>数学讲解、动态课件和 3D 演示怎么选？</strong></summary>

- **要讲清一道题的解法**，选数学讲解。AI 按题编排推导和配音。[三维讲题](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/solid.md)可同步显示截面、辅助线和板书。[分步判错](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/authoring.md#分步练习)目前适用于整数系数的 `ax + b = c`。
- **要学生亲手改变条件**，选动态课件。[科学实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/guidedlab.md)支持斜面受力、光的反射与折射、电阻串并联和弹簧平衡。学生可以中途接手，记录读数后从原处继续听。其他定量关系可用[自定义公式和曲线](plugins/courseforge-courseware/skills/courseforge-courseware/references/guided-formula.md)。
- **要看清物体内部或背面**，选 3D 演示。围绕装置旋转、拆开部件，观察它们怎样连接和运动。

</details>

<details>
<summary><strong>怎样把两种课件连成一节课？</strong></summary>

- **读完再练**　从[识字绘本](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/literacy.md)导出错字记录，导入配套的[记忆卡](plugins/courseforge-study-cards/README.md)，下次优先复习。
- **实验后读图**　在[双轨摩擦实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/sciencelab.md)中保留多次试验，导出图表原稿，用[数据图表](plugins/courseforge-data-chart/README.md)比较滑行距离。

</details>

## 安装到 Codex

经常制作同类课件，可以把对应技能装进 Codex。比如想做科学实验，先添加一次插件市场，再安装「动态课件」。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-courseware@courseforge
```

新建对话，直接输入下面这句话。

> 用 `$courseforge-courseware` 做一节初中光学课。保持入射角不变，交换空气和玻璃的位置。让我在讲解中拖动光源，记录两次折射角，再回到刚才的板书。

<details>
<summary><strong>其他八个技能的安装命令</strong></summary>

```sh
codex plugin add courseforge-picture-book@courseforge
codex plugin add courseforge-math-tutor@courseforge
codex plugin add courseforge-study-cards@courseforge
codex plugin add courseforge-game@courseforge
codex plugin add courseforge-animation@courseforge
codex plugin add courseforge-scene-3d@courseforge
codex plugin add courseforge-data-chart@courseforge
codex plugin add courseforge-document@courseforge
```

</details>

## 离线工具与开发

[下载 3D 制作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/scene-studio.html)　·　[下载人物动作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/actor-studio.html)

两个工具都从空白稿开始。保存 HTML 后用浏览器打开，粘贴 AI 生成的原稿，就能检查镜头、姿势和动作。工具本身无需安装 Python。

仓库只提供制作说明、插件、公共播放器和开发工具。请将课稿、素材、录音、学生记录和成品放在本地 `work/` 目录中，Git 默认忽略该目录。

<details>
<summary><strong>用 Python 校验原稿、构建离线课件</strong></summary>

建议使用 Python 3.10 或更高版本。把原稿和素材放在插件目录外，使用 UTF-8 编码。以下命令在仓库根目录执行，假设原稿位于本地的 `work/` 目录。每次构建请使用新的输出文件名。

以数学讲解为例，第一条命令只校验原稿，第二条生成网页。

```sh
python -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py --check work/work.json
python -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py work/work.json work/lesson.html
```

数学讲解、动态课件、玩一玩、动画演示、3D 演示、数据图表和知识文档共用这套命令格式。把路径中两处 `courseforge-math-tutor` 换成对应的插件名。结构校验通过后，仍需复核内容并在浏览器实测。

各技能的原稿字段见上方[技能目录](#九个教学技能)中的使用指南。需要配音时，按[数学讲解](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/narration.md)或[科学实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/narration.md)的说明准备本地分段录音。没有合适的录音时可以使用字幕。

[绘本](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/book-format.md)和[记忆卡](plugins/courseforge-study-cards/skills/courseforge-study-cards/references/deck.md)各有独立的装订脚本。绘本需要 Pillow，识字功能自动注音时还需要 Node.js。

```sh
python -m pip install Pillow
python -B -X utf8 plugins/courseforge-picture-book/skills/courseforge-picture-book/scripts/build_book.py work/book.json work/book.html
python -B -X utf8 plugins/courseforge-study-cards/skills/courseforge-study-cards/scripts/build_deck.py work/deck.json work/cards.html
```

制作动态绘本还可查看[画风选择](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/styles.md)、[分镜与表演](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/child-acting.md)、[角色动画](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/animation.md)和[连播验收](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/reader-checks.md)。

</details>

<details>
<summary><strong>运行仓库测试</strong></summary>

在仓库根目录使用 Python 和 Node.js 运行以下检查，核对说明链接、插件清单、发布内容、原稿校验和计算规则。

```sh
python -B -X utf8 -m unittest tests.test_ai_guides tests.test_distribution tests.test_public_skill_packages tests.test_skill_preflight tests.test_inquiry_game_rules tests.test_guidedlab tests.test_spatial_contracts tests.test_chart_document_rules tests.test_math_tutor tests.test_math_practice tests.test_math_section tests.test_math_solid
```

完整测试会在临时目录构建课件。浏览器测试还需要本机 Chrome，以及 Playwright 的 Chromium 和 WebKit。

```sh
python -m pip install Pillow playwright
python -m playwright install chromium webkit
python -B -X utf8 -m unittest discover -s tests -v
```

要包含浏览器交互验收，请在运行最后一条命令前设置环境变量 `TEST_COURSEFORGE=1`。在 macOS 或 Linux 使用 `export TEST_COURSEFORGE=1`，在 PowerShell 使用 `$env:TEST_COURSEFORGE = '1'`。

</details>

<details>
<summary>第三方组件与许可说明</summary>

- 绘本与复习卡　[StPageFlip](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/THIRD_PARTY_NOTICES.txt) · [Three.js](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/THREE-LICENSE.txt) · [React](plugins/courseforge-study-cards/skills/courseforge-study-cards/assets/react-license.txt)
- 识字与笔顺　[Hanzi Writer](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/hanzi-writer.LICENSE) · [pinyin-pro](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/pinyin-pro.LICENSE) · [文鼎公共授权书](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/ARPHICPL.TXT)
- 数学与实验　[JSXGraph](plugins/courseforge-courseware/skills/courseforge-courseware/assets/mathlab/vendor/LICENSE.MIT) · [Matter.js](plugins/courseforge-courseware/skills/courseforge-courseware/assets/sciencelab/MATTER-LICENSE.txt)

</details>
