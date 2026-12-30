# 课件工坊 · 复制给 AI 就能开始

**[打开通用制作说明](AI.md)**，复制全文到你平时用的 AI 对话框，末尾加上想做的内容，再发送。有教材、表格或草稿时可以一起附上。也可以下载 [Markdown 原文](https://raw.githubusercontent.com/sansheng986507087/courseforge-skills/main/AI.md) 后直接上传。全程无需安装插件。

**[下载 9 件可操作的课堂作品和原稿](examples/README.md)**。跟小火车逛潮汐岛、拆开莲蓬、跟拍缆车、转动观星仪，或试试影子实验、荷塘送信、水循环、骰子图表和纸桥观察单。每个网页都能单独保存，断网后继续使用。

只想选型或审稿时，加一句「先说清学生要做什么、怎么判断他学会了，停在这一步，不生成课件」。需要成品时，可以这样提需求。

```text
给二年级做一节能亲手试的数学课。学生要能看出同样 12 个小方块，可以拼出哪些不同的长方形。其余你安排。
```

**想做精细 3D**，把[通用制作说明](prompts/scene-3d.md)和题目交给能生成网页的 AI。只有普通聊天 AI 也可以[下载离线 3D 制作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/scene-studio.html)，保存到本地后打开。输入题目，点“复制给 AI”，把 AI 返回的场景原稿粘回去检查、预览和导出。无需安装插件、Python 或 Blender。制作台开始时是空白的，每次按新题材构造模型。详见[3D 使用方法](plugins/courseforge-scene-3d/README.md)。

**想做动态绘本**，直接把[绘本专用说明](prompts/picture-book.md)和故事交给自己的 AI。简单角色用二维分关节动画，复杂人物优先用 Blender。支持自动选择和手动指定，读者用浏览器就能翻页播放。制作方法可以复用，角色的体态、动作习惯和具体反应则按故事设计。需要亲自检查三维表演时可以[下载离线人物动作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/actor-studio.html)，保存后用浏览器打开。工具里有可复制的角色稿说明，支持原速、半速、拖动检查和导出。它是可选的制作工具。

暂时不方便打开文档时，可以直接复制下一段。把最后一行换成你的需求即可。

```text
先读我的要求和资料。如果我只要选型、审稿或改规则，就在这一步停下。需要成品时，缺少主题才问“让谁学会什么”。我没有指定形式时，看学生最后要完成哪件事。
读故事选绘本，记牢后隔天再练选记忆卡。逐步推导一道数学题选数学讲解，亲手改一个条件再对照选动态课件，按规则找出可行解选玩一玩，回看关键瞬间选动画演示，换个角度查结构选 3D 演示，从已有记录判断差异选数据图表，需要填写、授课或批改选知识文档。
让操作和反馈体现这个知识点。模型给出改变前后的量，游戏让学生看出差在哪儿，动画停得准，3D 换视角后结构仍一致，图表说清单位和筛选口径，文档让目标对应到能检查的作答。
交互作品请做成离线单文件 HTML，内嵌样式、脚本和素材。电脑和手机都能用，操作有反馈，有复位或重播。数据、公式和图形保持一致。讲义请给可编辑 Word 或可直接复制的完整正文，答案分开。
能生成附件就直接给文件。只能发文字时，请将全部 HTML 放进一个完整的代码块，说明用纯文本以 UTF-8 另存为 index.html。不要只列方案。不能运行或无法配音时说明限制，给出两步检查方法。不要虚构数据或测试结果。
儿童动态绘本由你根据角色体态和性格编排动作，不要求我安装建模软件或准备现成模型。先试最难的跨页，把眼神、接触、反应和线索交接画清楚。先静音看懂，再核对手机和电脑，发现惊悚或僵硬的画面先修改。缺少合适角色原画时交代缺图，别用拼装人偶充数。
我的需求是给 5 岁孩子讲风把帽子吹走的故事。做一本可翻页的动态绘本，让人看出兔子先发现帽子飞走，再追上去，最后用双手接住。其余你安排。
```

## 同一主题该选哪一种

拿「影子」来说，先确定学生最后要做的事。题材相同，适合的课件也会不同。

| 学生要解决的问题 | 选择 | 怎么检查学会了 |
| --- | --- | --- |
| 保持物体和屏幕不动，移动灯会怎样？ | [动态课件](prompts/courseware.md) | 保留两次投影，指出改变了哪个条件，比较影长 |
| 灯只能移两次，怎样让影子盖住指定区域？ | [玩一玩](prompts/game.md) | 根据还差多少调整下一次移动，换个目标仍能过关 |
| 物体经过灯前，影子从哪一刻开始出现？ | [动画演示](prompts/animation.md) | 回到刚开始遮光的瞬间，用前后两帧说明原因 |
| 从光源看去，两个物体重叠了，哪一个更靠近光源？ | [3D 演示](prompts/scene-3d.md) | 换到侧面核对深度，再从原视角指认同一物体 |
| 现有记录中，哪个时段影长变化最大？ | [数据图表](prompts/data-chart.md) | 从表中找出可比较的时间段和读数，指出缺测影响 |
| 怎样让另一组同学能复查自己的观察？ | [知识文档](prompts/document.md) | 留下时间、条件、带单位的记录和有依据的解释 |

如果要跟着主角经历一次发现，选[绘本](prompts/picture-book.md)。学过后要间隔复习概念，选[记忆卡](prompts/study-cards.md)。

## 已经知道要做哪一种

下表每份说明都可以单独复制。它们包含制作顺序、交付格式和检查办法，不需要再贴通用版。即使 AI 无法打开 GitHub 链接，也可以把原文发给它。

| 完整制作说明 | 适合做什么 | 追加一句需求 |
| --- | --- | --- |
| [绘本](prompts/picture-book.md) | 把原创故事做成有封面、跨页插图、朗读或角色表演的翻页绘本 | 给 5 岁孩子讲小刺猬第一次去寄信的故事，我想要水彩动画，故事细节你来安排。 |
| [记忆卡](prompts/study-cards.md) | 把一个知识难点拆成能作答、看解析、标记掌握度和复练的卡组 | 给三年级做 8 张长度单位换算记忆卡，练习厘米、分米和米，做错的题可以再来。 |
| [数学讲解](prompts/math-tutor.md) | 从题干到动态板书、分步推导、重听、验证与追问 | 按我给的题讲清等式两边为什么要做同样的运算，再代回验算。 |
| [动态课件](prompts/courseware.md) | 做可变条件的数学画板或科学实验，可跟讲解观察、自己操作再对照 | 做一节杠杆平衡实验，先猜哪边沉，再移动挂点验证。 |
| [玩一玩](prompts/game.md) | 围绕知识目标设计能直接操作、反馈原因、过关和重新挑战的小游戏 | 做一个一年级凑十小游戏，用不同长度的木板把桥补到十格，支持拖放和点选。 |
| [动画演示](prompts/animation.md) | 用一条可暂停、分步、回拖和重播的时间轴讲清变化过程和因果 | 演示正方形纸沿中线对折、剪出半颗心再展开，学生可以暂停、分步观察对称。 |
| [3D 演示](prompts/scene-3d.md) | 按题材制作精细场景、运动与跟拍导览，或用轻量几何验证空间关系 | 给小学高年级做一个精细的 3D 机械钟，让我能跟着动力传递看相邻齿轮如何转动，暂停后从背面查结构。 |
| [数据图表](prompts/data-chart.md) | 将真实数据转换成可读数、可筛选、可追溯到同源表格的交互图表 | 把我上传的每周借阅表做成可筛选图表，保留缺失值和原始单位，比较各年级。 |
| [知识文档](prompts/document.md) | 按学习目标编写讲义、教案、观察记录或笔记，生成可阅读的文档和 Word | 给四年级写一份校园里的对称图形观察单，含示例、记录表和单独的参考答案。 |

审稿时，把原稿和已有截图或录屏一起发给 AI。只看到最后一帧时，可以核对这一帧的标注，动作是否连贯还需要过程证据。

各家 AI 可以使用的能力不同。能写代码的助手可以给完整 HTML，能生成文件的助手还可以给下载附件。插画、录音、真实浏览器验收和 Word 导出需要相应工具。先用已获准分享的材料，学生姓名等隐私信息请在粘贴前移除。

## 可选的本地工具

<details>
<summary>使用 Codex 的人可以安装一个或多个 Skill</summary>

先添加市场，再选择需要的安装命令。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-picture-book@courseforge
codex plugin add courseforge-study-cards@courseforge
codex plugin add courseforge-courseware@courseforge
codex plugin add courseforge-math-tutor@courseforge
codex plugin add courseforge-game@courseforge
codex plugin add courseforge-animation@courseforge
codex plugin add courseforge-scene-3d@courseforge
codex plugin add courseforge-data-chart@courseforge
codex plugin add courseforge-document@courseforge
```

技能包只包含制作说明、生成器、通用组件和必要的公共数据。仓库中的历史展示作品单独保存在 `examples/`，不参与插件安装。请把课稿、录音、导出的网页和截图保存在插件目录之外。

新建对话，说出想做的作品即可。例如「用 $courseforge-game 做一个凑十搭桥游戏，给一年级孩子玩」。每种插件都可以独立安装。

</details>

<details>
<summary>用 Python 检查原稿或生成作品</summary>

用 Python 3.10 或更高版本。本地绘本装订脚本需要 Pillow，单独使用人物动作台只需浏览器。其他八类生成器只使用标准库。选择下表对应的目录，按各自文档准备 UTF-8 原稿，在对应 Skill 目录中执行命令。输出文件使用新文件名。

**只检查原稿**时，数学讲解、动态课件、玩一玩、动画演示、3D 演示、数据图表和知识文档共用下面的命令。请在对应的 Skill 目录执行，不要加输出路径。

```sh
python -B -X utf8 scripts/build.py --check work.json
```

检查会按各自支持的模型核对原稿和约束，输出摘要或指出错误，不读取页面模板，也不生成课件。检查通过后仍需审阅知识内容，并在需要交付成品时实测画面、交互或打印效果。

**需要生成时**，请先确认原稿属于下表链接中的模型。表格上方的选型问题用来区分教学目标，超出内置模型的题材可直接用专用说明交给 AI 设计。

| 制作工具与原稿示例 | 生成命令 |
| --- | --- |
| [绘本](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/book-format.md) | `python scripts/build_book.py book.json lesson.html` |
| [记忆卡](plugins/courseforge-study-cards/skills/courseforge-study-cards/references/deck.md) | `python scripts/build_deck.py deck.json lesson.html` |
| [数学讲解](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/SKILL.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [动态课件](plugins/courseforge-courseware/skills/courseforge-courseware/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [玩一玩](plugins/courseforge-game/skills/courseforge-game/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [动画演示](plugins/courseforge-animation/skills/courseforge-animation/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [精细 3D](plugins/courseforge-scene-3d/skills/courseforge-scene-3d/references/stage.md) / [轻量 3D](plugins/courseforge-scene-3d/skills/courseforge-scene-3d/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [数据图表](plugins/courseforge-data-chart/skills/courseforge-data-chart/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |
| [知识文档](plugins/courseforge-document/skills/courseforge-document/references/authoring.md) | `python -B -X utf8 scripts/build.py work.json lesson.html` |

- 需要逐步讲解一道题时，用数学讲解。按[板书编写规范](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/authoring.md)输入题目，更新条件后重做推导、提示、验算和对应的讲解。需要自由调参探究时，选择[数学画板](plugins/courseforge-courseware/skills/courseforge-courseware/references/mathlab.md)。
- [杠杆实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/leverlab.md)能把支点、挂点与读数放在同一时间线上演示，再留给学生独立验证。[摩擦实验](plugins/courseforge-courseware/skills/courseforge-courseware/references/sciencelab.md)保留双轨对照与导出。
- 绘本里的画中线索只在读者选择后暂停。普通翻页与整本连播独立可用。数学和实验的[分段配音](plugins/courseforge-math-tutor/skills/courseforge-math-tutor/references/narration.md)可使用已有录音或本机可用的语音模型，读者离线播放无需模型。
- 儿童动态绘本可以先看[分镜和表演复查](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/child-acting.md)，再用[完整原画与逐姿势挂点](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/pose-track.md)编排换姿。验收会对照全景和手机单页。
- 绘本支持插画、分镜与录音。可查看[画风](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/styles.md)、[角色动画](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/animation.md)和[连播验收](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/reader-checks.md)。浏览器无法启动内嵌朗读时，动画会静音继续，建议用 Chrome 或 Edge 打开离线有声书。
- [记忆卡](plugins/courseforge-study-cards/skills/courseforge-study-cards/references/authoring-review.md)会保留答案与复习记录。为不同作品设置不同的 ID，检查保存在本机的答题和阅读记录。
- 知识文档需要学生版时，在生成命令末尾加 `--student`，阅读页和 Word 均移除独立答案区。单独复核正文、表格和提示，避免答案写在题干里。
- 导出前核对插画元数据、原稿引用、答案及个人信息。

</details>

## 开发与验证

只改 Skill、暂不生成课件时，在仓库根目录用 Python 和 Node.js 运行以下检查。它们核对说明、插件清单、原稿校验和计算规则，不构建作品。

```sh
python -B -X utf8 -m unittest tests.test_ai_guides tests.test_distribution tests.test_skill_preflight tests.test_inquiry_game_rules tests.test_spatial_contracts tests.test_chart_document_rules
```

完整测试会构建临时作品，使用 Python、Pillow 和 Node.js。浏览器验收还需要本机 Chrome 以及 Playwright 的 Chromium 和 WebKit。在 PowerShell 中按需运行以下命令。

```powershell
python -m pip install Pillow
python -B -X utf8 -m unittest discover -s tests -v

python -m pip install playwright
python -m playwright install chromium webkit
$env:TEST_COURSEFORGE = '1'
python -B -X utf8 -m unittest discover -s tests -v
```

其他命令行环境可设置环境变量 `TEST_COURSEFORGE=1` 后运行同一套测试。查看[动态绘本验收](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/reader-checks.md)或[记忆卡验收](plugins/courseforge-study-cards/skills/courseforge-study-cards/SKILL.md)了解单件作品的检查方法。

## 随附组件

浏览器端的动作时间轴由本项目实现。第三方组件保留各自的声明和许可，包括 [StPageFlip](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/THIRD_PARTY_NOTICES.txt)、[Three.js](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/THREE-LICENSE.txt) 和 [React](plugins/courseforge-study-cards/skills/courseforge-study-cards/assets/react-license.txt)。
