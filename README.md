# 课件工坊 · CourseForge

**把一道题、一篇故事或一组实验记录，做成学生能动手探索的课件。**

课件工坊为教师、家长和课件制作者提供 **9 个 AI 教学技能**。把制作说明和教学材料一起发给 AI，就能按教学目标设计讲解、画面和互动。也可以把常用技能安装到 Codex。学生可以暂停光学讲解，亲手转动光源寻找全反射的临界角，也可以拖动切面看截面怎样变化，或一边翻绘本一边听故事。

交互课件可以导出为**单个离线 HTML 文件**，用电脑或手机浏览器打开。讲义、教案和练习单还可以下载为**可编辑的 Word 文档**。

[复制通用制作说明](AI.md) · [选择教学任务](#九个技能怎么选) · [数学讲解](#数学题怎样讲) · [科学实验](#科学实验怎样边讲边做) · [下载离线工具](#离线制作工具) · [安装与开发](#安装与开发)

## 第一次使用

1. 打开 [AI.md](AI.md)，复制全文到常用的 AI 对话框，或[下载原文](https://raw.githubusercontent.com/sansheng986507087/courseforge-skills/main/AI.md)作为附件上传。全程无需安装插件。
2. 在末尾补上**教谁、想让学生学会什么、怎样判断学会了**。有题图、教材或数据表时，可以一起附上。
3. 发送后，试一次学生会做的操作，检查画面、读数和反馈是否一致。如果 AI 只提供了完整网页代码，把代码块里的内容用 UTF-8 保存为 `index.html`，再用浏览器打开。

下面是一条可以直接复制的课堂需求。

```text
给五年级学生设计一节杠杆课。为什么轻的一边也能把重的一边抬起来？
先让他们猜哪边会沉，再让他们只移动一个挂点，试着把杠杆调平。
保留调整前后的重量和距离，最后请学生用两组读数解释原因。
做成一份断网也能用的 HTML，手机上可以拖动，也能点按调整。
```

只想先讨论教法，可以加一句「先说学生要做什么、我怎么判断他们学会了，先不生成课件」。分享材料前请去掉学生姓名等个人信息。

## 九个技能怎么选

已经知道要做什么时，直接复制下表第一列的专用说明，再附上自己的材料即可。每份说明都能单独使用。

| 复制给 AI | 课堂上可以这样用 | 本地使用指南 |
| --- | --- | --- |
| [动态绘本](prompts/picture-book.md) | 手动翻页或整本连播。孩子跟着原句听读，点开生字看笔顺、练书写。 | [绘本与朗读](plugins/courseforge-picture-book/README.md) |
| [数学讲解](prompts/math-tutor.md) | 逐步回看推导，自己写下一行等式，或转动立体图形、平移截面来验证猜想。 | [板书、练习与三维讲题](plugins/courseforge-math-tutor/README.md) |
| [动态课件](prompts/courseware.md) | 跟着板书看实验，暂停后拖动仪器，记录两组读数再比较。也能用数学画板拖点验证。 | [数学画板与科学实验](plugins/courseforge-courseware/README.md) |
| [记忆卡](prompts/study-cards.md) | 用翻面、填空和选择题练习，按掌握情况安排复习，答错的卡片可以重练。 | [卡组与复习](plugins/courseforge-study-cards/README.md) |
| [玩一玩](prompts/game.md) | 用不同长度的木板搭桥凑十，找出第二种拼法，再换一组材料挑战。 | [规则与关卡](plugins/courseforge-game/README.md) |
| [动画演示](prompts/animation.md) | 把纸对折、剪开、展开。学生可拖回剪下的瞬间，半速观察缺口怎样变成对称图形。 | [时间轴与定格](plugins/courseforge-animation/README.md) |
| [3D 演示](prompts/scene-3d.md) | 暂停齿轮传动，转到背面，看看哪些齿轮咬合在一起。 | [模型与镜头](plugins/courseforge-scene-3d/README.md) |
| [数据图表](prompts/data-chart.md) | 把观察记录画成趋势图，区分读数为零和当天没有测量。 | [数据与图表](plugins/courseforge-data-chart/README.md) |
| [知识文档](prompts/document.md) | 把观察任务做成可填写的记录单，分开导出学生版和带参考答案的教师版。 | [讲义与 Word](plugins/courseforge-document/README.md) |

### 数学题怎样讲

发来题目、题图，或让 AI 按年级和教学目标出题。AI 负责解题、编排[板书和讲解词](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/authoring.md)。备课时先复核解法和答案，再选择学生要做的事。

- **看懂推导**　逐步圈出变化的项，暂停或拖回关键一步，看看这一步用了什么条件。
- **自己写下一步**　[方程练习](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/authoring.md#分步练习)可自动推导并检查整数系数的 `ax + b = c`。学生能回看错因，改正后代回验算，再做配套变式或复练错题。
- **看清空间关系**　[三维讲题](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/solid.md)让凸多面体从试卷上立起来。学生可以点小问跳到相应讲解，跟着板书看辅助线和外接球，再拖动平行切面，观察交点、边数和面积怎样变化。

### 科学实验怎样边讲边做

科学实验在[动态课件](plugins/courseforge-courseware/README.md)里。把年级、想验证的关系和可用器材写进[制作要求](prompts/courseware.md)，就能让 AI 编排一节或多节实验。用 Codex 时选择 `$courseforge-courseware`。

**保持入射角不变，把空气和玻璃的位置交换，折射角会怎样变？** 学生可以跟着配音看光路和板书，暂停后交换介质，记下两次读数，再点「回到讲解」从原处继续听。点记录能恢复当时的条件，关闭页面前可导出 CSV。

| 想让学生观察什么 | 可以怎样操作 |
| --- | --- |
| 力与运动 | 拖动斜面，比较沿斜面分力与最大静摩擦力，再释放木块验证。也可以改变挂物质量，量取弹簧的伸长量。 |
| 光的反射与折射 | 拖动光源，观察入射角、反射角和折射角，找出折射光沿界面传播的条件。 |
| 直流电路 | 保持电源电压和两个电阻的阻值不变，切换串联与并联，比较总电流和各电阻中的电流。 |
| 其他定量关系 | 让 AI 根据问题写出变量、单位和公式，生成可拖动的曲线。比如保持液体密度不变，观察压强随深度怎样变化。 |

[同步讲解与仪器设置](plugins/courseforge-courseware/skills/courseforge-courseware/references/guidedlab.md) · [自定义公式与曲线](plugins/courseforge-courseware/skills/courseforge-courseware/references/guided-formula.md) · [实验配音](plugins/courseforge-courseware/skills/courseforge-courseware/references/narration.md)

### 把两次学习连起来

- **从故事到复习**　给[识字绘本](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/literacy.md)配一套记忆卡。孩子读完故事后，导出错字记录，再导入配套卡组，下一次优先练这些字。
- **从实验到读图**　在[双轨摩擦实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/sciencelab.md)中保留几次试验，导出图表原稿。用数据图表生成比较图，让学生根据读数解释最初的猜想。

### 动画和配音怎么选

绘本可以按角色选用二维分关节动画或 Blender 三维表演，也可以直接指定。绘本、[数学讲解](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/narration.md)、[科学实验同步讲解和杠杆实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/narration.md)都支持分段配音。可以使用已有录音，或在配好语音模型和音色的电脑上合成，已登记的本机音色可按中文名选择。学生播放时无需安装语音模型。

## 离线制作工具

下载 HTML 文件后，用浏览器直接打开。两个工具都从空白稿开始，无需安装插件或 Python。

| 下载 | 适合什么时候用 |
| --- | --- |
| [3D 制作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/scene-studio.html) | 输入题材，复制制作要求给 AI，把返回的场景原稿粘回来，检查模型、调整视角并导出。 |
| [人物动作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/actor-studio.html) | 粘贴角色动作稿，用原速、半速和拖动回看检查姿势与动作衔接。 |

## 安装与开发

<details>
<summary><strong>在 Codex 中安装技能</strong></summary>

首次使用先添加插件市场。比如只需要数学讲解，运行下面两条命令。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-math-tutor@courseforge
```

新建对话，附上题目或题图，输入「用 $courseforge-math-tutor 做一节立体几何课。先让学生猜截面形状，再按小问演示推导，最后让学生自己移动切面，比较面积。」

其他技能各自独立，按需选择安装命令。

```sh
codex plugin add courseforge-picture-book@courseforge
codex plugin add courseforge-study-cards@courseforge
codex plugin add courseforge-courseware@courseforge
codex plugin add courseforge-game@courseforge
codex plugin add courseforge-animation@courseforge
codex plugin add courseforge-scene-3d@courseforge
codex plugin add courseforge-data-chart@courseforge
codex plugin add courseforge-document@courseforge
```

</details>

<details>
<summary><strong>用 Python 校验原稿、构建离线课件</strong></summary>

建议使用 Python 3.10 或更高版本。把原稿和素材放在插件目录外，使用 UTF-8 编码。以下命令在仓库根目录执行，假设原稿位于本地的 `work/` 目录。每次构建请使用新的输出文件名。

以数学讲解为例，第一条命令只校验原稿，第二条生成网页。

```sh
python -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py --check work/work.json
python -B -X utf8 plugins/courseforge-math-tutor/skills/courseforge-math-tutor/scripts/build.py work/work.json work/lesson.html
```

数学讲解、动态课件、玩一玩、动画演示、3D 演示、数据图表和知识文档共用这套命令格式。把路径中两处 `courseforge-math-tutor` 换成对应的插件名。结构校验通过后，仍需复核内容并在浏览器实测。

- **原稿格式**　[数学讲解](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/authoring.md) · [动态课件](plugins/courseforge-courseware/skills/courseforge-courseware/references/authoring.md) · [玩一玩](plugins/courseforge-game/skills/courseforge-game/references/authoring.md) · [动画演示](plugins/courseforge-animation/skills/courseforge-animation/references/authoring.md) · [轻量 3D](plugins/courseforge-scene-3d/skills/courseforge-scene-3d/references/authoring.md) · [精细 3D](plugins/courseforge-scene-3d/skills/courseforge-scene-3d/references/stage.md) · [数据图表](plugins/courseforge-data-chart/skills/courseforge-data-chart/references/authoring.md) · [知识文档](plugins/courseforge-document/skills/courseforge-document/references/authoring.md)
- **互动模型**　[科学实验同步讲解](plugins/courseforge-courseware/skills/courseforge-courseware/references/guidedlab.md) · [公式曲线](plugins/courseforge-courseware/skills/courseforge-courseware/references/guided-formula.md) · [数学画板](plugins/courseforge-courseware/skills/courseforge-courseware/references/mathlab.md) · [杠杆平衡](plugins/courseforge-courseware/skills/courseforge-courseware/references/leverlab.md) · [双轨滑行](plugins/courseforge-courseware/skills/courseforge-courseware/references/sciencelab.md)
- **学生版文档**　在知识文档构建命令末尾添加 `--student`，网页和 Word 都会移除独立答案区。另请检查题干和表格中是否透露了答案。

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

## 仓库内容

[通用制作说明](AI.md)和[九份专项说明](prompts/)适合直接交给 AI。[插件目录](plugins/)包含技能、生成脚本、公共播放器和必要的公共数据。[工具目录](tools/)提供离线制作台。

仓库不收录生成的课件、学生记录或个人素材。课稿、图片、录音和成品可保存在本地 `work/` 目录，Git 默认忽略该目录。

<details>
<summary>第三方组件与许可说明</summary>

- 绘本与复习卡　[StPageFlip](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/THIRD_PARTY_NOTICES.txt) · [Three.js](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/THREE-LICENSE.txt) · [React](plugins/courseforge-study-cards/skills/courseforge-study-cards/assets/react-license.txt)
- 识字与笔顺　[Hanzi Writer](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/hanzi-writer.LICENSE) · [pinyin-pro](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/pinyin-pro.LICENSE) · [文鼎公共授权书](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/literacy/ARPHICPL.TXT)
- 数学与实验　[JSXGraph](plugins/courseforge-courseware/skills/courseforge-courseware/assets/mathlab/vendor/LICENSE.MIT) · [Matter.js](plugins/courseforge-courseware/skills/courseforge-courseware/assets/sciencelab/MATTER-LICENSE.txt)

</details>
