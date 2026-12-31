# 课件工坊绘本

把一个故事做成带封面、逐页插画和正文的单文件 HTML。在浏览器中可以离线翻页，宽屏看跨页，窄屏看单页。

[可直接贴给 AI 的绘本说明](../../prompts/picture-book.md) · [画面试演与分层制作](skills/courseforge-picture-book/references/illustrated-motion.md)

想让自己的 AI 直接制作，请复制[通用课件说明](../../AI.md)或[绘本专用说明](../../prompts/picture-book.md)，再补一句自己的需求。没有插件、Blender 和现成模型也能从原创图形、分关节动作和浏览器时间轴开始。

## 翻页与跟读

- 按住页角慢慢掀起，折痕和阴影会跟着手指移动。松手可以翻过去，也能把纸页放回去。整本连播跨页时也沿用同一套 StPageFlip 卷页效果。
- 有声书可逐词跟读、点词回听、调整倍速。目录按缩略图找页，全文按段落跳转。正文和全文使用画布排版，限制直接选中和复制，同时保留读屏标签和答题框的正常编辑。
- 重新打开时可以从封面接着读。再读一次会保留答案。要删除这本书的阅读进度和页内答案，请从目录选择「清空阅读记录」并确认。

用原书稿重新装订即可使用新版播放器。播放选项和手机验收方法见[阅读器检查](skills/courseforge-picture-book/references/reader-checks.md)。

## 在故事后面练字

[卷末识字](skills/courseforge-picture-book/references/literacy.md)使用原文注音、笔顺示范、描红和独写。写错自动进书内复习卡。需要间隔复习时可同时生成独立卡组原稿。

## 让角色有自己的动作

默认按角色最难的动作选制作方式。简单角色用[二维分关节动画](skills/courseforge-picture-book/references/canvas-art.md)，复杂人物用 [Blender 骨骼动画](skills/courseforge-picture-book/references/blender-export.md)。也可以直接说“全部用二维”“人物用 Blender”或“先让我选”。两种方式都保留原来的翻页播放、配音字幕和互动。

先看[角色表演设计与制作](skills/courseforge-picture-book/references/character-motion.md)。人物要连续走跑、转身、搬物或登阶时，优先按[人物建模与动作复查](skills/courseforge-picture-book/references/character-motion.md#人物建模与动作复查)试演。制作者可用 Blender、独立 bpy、离线人物动作台或已有的授权模型，读者只需浏览器。二维方式支持步态差异、重心配合和连续衣袖。

用浏览器打开[离线人物动作台](skills/courseforge-picture-book/assets/actor/index.html)或[下载单文件版](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/actor-studio.html)。工具可复制角色制作说明、预览 AI 返回的数据、原速与半速检查、显示手脚挂点，导出可编辑的动作稿、模型和书稿配置。做整本书时，助手可以自动完成这些步骤。动作台本身不含角色和样书。

## 从一句故事开始

> 用 $courseforge-picture-book 做一本 6 页的剪纸绘本，讲小鼹鼠怎样把春天请进地洞。请你编完整故事，用两个连续跨页表现它回家的路，末页加一个排序游戏。

## 动画绘本

可在制作或修改时说明“让角色跟着故事表演，保留左右翻页”。使用相同的书稿和导出命令，给需要动画的页加 `motion`，用 `motionLibrary` 跨页复用角色与道具。动画在浏览器中实时绘制，可暂停和倒拖。保留封面、单页和双页卷页、观察题与阅读记录。

[动作稿格式与可运行示例](skills/courseforge-picture-book/references/animation.md) 包含双人抓取与传递、跨页联动场景（`spread` + `continues` 让左右两页共用同一舞台）、关节动画、录音跟读和无声编排。跨页全景插画可用 `scripts/split_spread.py` 一键裁成左右两页。跨平台配音可使用 `scripts/narrate.py`（本机 Qwen3-TTS 可用 `--list-voices` 查看已安装的音色，按编号或已登记的中文名选声，如 `F3` 故事女声、`MOM_SOFT` 睡前妈妈。另支持小米 MiMo TTS），Windows 系统自带语音也保留 `scripts/narrate.ps1`。从动作稿自动绘制备用图时，`scripts/render_posters.py` 需要 Python Playwright 和本地 Chromium、Edge 或 Chrome。已有完整插画可直接用 Python 与 Pillow 装订。

[播放时间轴](skills/courseforge-picture-book/assets/motion/transport.js) 直接按音频位置或浏览器本地时钟绘制。拖到更早的位置，会按该时刻的动作重新计算画面。

## 给孩子看的动作

先试一段最难的表演。静音时能看懂起因和结果，带声时能指出旁白提到的物件。看[儿童分镜和表演复查](skills/courseforge-picture-book/references/child-acting.md)和[完整姿势与掌心抓点](skills/courseforge-picture-book/references/pose-track.md)。

从技能目录运行以下命令。第一条只读书稿，不需要插画。第二条对照成书，按 `shot.moments` 抽查线索和掌心位置，保存宽窄屏复看图。报告可能包含书稿内容，保留在本地。

```sh
python scripts/storyboard.py "作品/book.json" "检查/儿童分镜.md" --child --strict
python scripts/audit_book.py "作品/book.json" --html "成书/试读.html" --acting "检查/动作" --strict --report "检查/验收.json"
```

打开 `检查/动作/index.html`。复看手臂遮脸、表情与情节不符、姿态突变或道具消失的时刻。即使数值没有报错，也要回到成书原速看完，核对字幕、音画和情绪。

## 可选的通用能力

- [画中线索](skills/courseforge-picture-book/references/trail.md) 让读者跟着旁白点图找物，把前后两页的同一处细节放大对照。用书稿里的 `trail` 安排停顿、圈画、提示和反馈，读者主动开启才会停下来。普通翻页和整本连播沿用原来的方式。

- [分镜与表演](skills/courseforge-picture-book/references/performance.md) 支持动作分解、逐肢抓取和交接、负重、延迟跟随、笔尖轨迹、前后景变化，以及从作品目录读取带动画的 GLB。素材、挂点和动作命名随书稿提供。纯 2D 书不会嵌入 3D 引擎。
- [播放、互动与验收](skills/courseforge-picture-book/references/reader-checks.md) 包含整本连播、按发音显隐的字幕、五类互动、低配显示和离线验收。保留现有书稿格式、单文件导出、翻页和阅读记录。
- `scripts/storyboard.py` 从早期正文生成分镜工作稿。`scripts/mesh_asset.py` 列出可用节点与动作。`scripts/audit_book.py` 用本机 Playwright 和 Chromium、Edge 或 Chrome 抽检动作、跨页、控制和字幕。命令从技能目录运行。
- 验收按每段行走检查可见腿脚、交替抬落与支撑，按原挂点核对松手前的抓点和落点。另查单页裁切、前景遮挡和空白录音。需要待复核项也阻止自动通过时，为验收命令加 `--strict`。连播和字幕开关可与备选插画一起使用，练习换图后重新计算本题进度版本。
- 跨页在窄屏下默认保留左右半幅。若动作需要跨过书脊，可以在联动左页写 `motion.narrowFocus`，指定需要跟随的角色和道具 ID。宽屏继续共用一幅全景。
- GLB 运行时已内嵌 [Three.js 0.180.0 的 MIT 许可](skills/courseforge-picture-book/assets/motion/THREE-LICENSE.txt)，构建入口见 [three-entry.mjs](skills/courseforge-picture-book/scripts/three-entry.mjs)。制作和阅读不需要安装 Node 或访问 CDN。关闭 WebGL 时使用简化材质，保留骨骼运动。

## 安装与制作

添加市场并安装绘本插件。已添加过市场时只需运行第二行。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-picture-book@courseforge
```

在新聊天中输入「用 $courseforge-picture-book 制作一本六页绘本」。只有一句话时，技能会先询问故事方向。尚未指定画风时，可在同一次提问中选择。根据画风使用原创矢量画、获准插画或当前环境可用的图像生成能力。导出脚本使用 Python 3.10+ 和 Pillow，阅读成品只需浏览器。

[技能说明](skills/courseforge-picture-book/SKILL.md) · [画风配方](skills/courseforge-picture-book/references/styles.md) · [书稿格式](skills/courseforge-picture-book/references/book-format.md) · [阅读器第三方声明](skills/courseforge-picture-book/assets/THIRD_PARTY_NOTICES.txt)

导出时指定新的 `.html` 文件名。同名文件已存在会停止，修订稿可以使用 `-v2.html` 后缀。装订会原样嵌入图片字节，包含原图已有的元数据。对外分享前检查图片和陪读说明是否适合公开。
