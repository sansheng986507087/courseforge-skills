# 动画制作与验收

可在原有 v2 稿上按需增加[语义动作、次级运动、场景层与 GLB](performance.md)，以及[连播、只显已读字幕、互动和验收](reader-checks.md)。原子动作、逐词定位和跨页继承继续使用本页格式。

## 从什么开始

1. 确定故事和画风后，先按跨页写正文、动作和交接状态。每个跨页按剧情节奏选择[跨页联动场景](#跨页联动场景)或左右独立分镜页，同一本书可以混用。每一页独立打开也要能从确定的状态开始，下一页把人物和物体放在上页交接的位置。镜头变化时保留人物朝向、持物关系和服饰。
2. 书稿仍用 [book-format.md](book-format.md)。保留 `id`、`text`、`image`、`alt` 等原有字段。普通页不用加任何东西。动画页添加 `motion`，值为 JSON 文件名或对象。书稿顶层可添加 `motionLibrary`，同样支持文件名或对象。所有新路径均相对 `book.json`，必须在该作品目录内。
3. 准备干净的场景、角色、独立活动的道具和必要的前景。先按[角色表演](character-motion.md)选择连续关节、三维蒙皮或充分绘制的[逐帧原画](pose-track.md)。每幅原画保留统一的脚底支点和相应的手部挂点。分件骨架要给肩颈和肘部留出遮挡余量。已有成熟模型时保留其自然表演。
4. 按下面格式写动作，先测最难的交接或抓取。需要配音时先取得实际录音和时间标记。生成完整备用插画，再使用技能原有的 `build_book.py` 命令。

## 双人交接的动作片段

将 `motionLibrary` 合并到自己的角色库，将 `pages[0].motion` 放入需要交接的正文页。下例只演示默认骨架、纯色道具和十个动作之间的时序。按实际的手部位置、道具尺寸、角色距离和停顿调整抓点与时刻。书名、正文、插画和页面信息按[书稿格式](book-format.md)填写。

```json
{
  "motionLibrary": {
    "actors": {
      "sender": {"rig":"biped", "palette":{"accent":"#3b775d"}},
      "friend": {"rig":"biped", "palette":{"head":"#819fc4","accent":"#bc5040"}}
    },
    "props": {
      "gift": {"size":[104,96],"radius":12,"fill":"#3a9482","grips":[[-42,-24],[42,-24]]}
    }
  },
  "pages": [{
    "motion": {
      "version":2, "duration_ms":9000, "paper":"#eee0c4", "poster_ms":5830,
      "actors":[
        {"id":"a","model":"sender","at":[250,838],"scale":1.4},
        {"id":"b","model":"friend","at":[1100,838],"scale":1.25,"facing":"left"}
      ],
      "props":[{"id":"box","model":"gift","at":[636,788]}],
      "actions":[
        {"action":"walkTo","actor":"a","to":[478,838],"cue":0,"duration_ms":1350},
        {"action":"bendDown","actor":"a","cue":1200,"duration_ms":750},
        {"action":"grab","actor":"a","target":"box","cue":1830,"duration_ms":740},
        {"action":"lift","actor":"a","target":"box","offset":[100,-164],"cue":2600,"duration_ms":860},
        {"action":"carry","actor":"a","target":"box","to":[810,838],"cue":3500,"duration_ms":1850},
        {"action":"give","actor":"a","target":"box","toActor":"b","cue":5400,"duration_ms":1070},
        {"action":"bendDown","actor":"b","cue":6720,"duration_ms":780},
        {"action":"place","actor":"b","target":"box","to":[939,788],"cue":6740,"duration_ms":920},
        {"action":"stand","actor":"b","cue":7700,"duration_ms":760},
        {"action":"wave","actor":"a","cue":7800,"duration_ms":1120}
      ]
    }
  }]
}
```

## 角色、道具与部件

- 新稿用 `version: 2`。画布 `size` 默认 `[1440,1080]`，宽高比与绘本一致。原点在左上，向右和向下为正，角度按顺时针度数。可设 `background` 为 PNG、JPEG、WebP 路径，留空时用 `paper` 底色。背景不应再次画上需要移动的物体。
- `actors`、`props` 分别是实例数组，可以为空。每项有唯一 `id` 和页面坐标 `at:[x,y]`，可填写 `model` 复用库中同组的模板。实例字段覆盖模板，调色板和身体参数按键合并，部件数组整体替换。可选 `facing` 为 `right` 或 `left`，`scale` 默认 1，`angle` 默认 0。角色的 `at` 是足底中心，道具的是枢轴。多人同页要在动作中指定 `actor`。
- `rig` 支持 `biped` 双足、`quadruped` 四足、`flyer` 飞行和 `free` 任意关节树。前三种提供基础姿势，默认角色面向右，朝左由引擎整体镜像。双足可调 `metrics`，默认 `hip:110` 为髋高、`body:105` 为躯干长度、`head:68` 为头半径、`arm:67` 和 `leg:57` 为单节肢长、`spread:25` 为站姿半宽。把道具放在手臂可及范围内。四足与飞行的默认造型用蹄和翅膀，衔起或叼住物体需按外观设置接触位置和自定义部件。
- `palette` 可设置 `head body belly limb far paw foot eye ink cheek accent wing mouth shadow` 等颜色。`hide` 是要隐藏的默认部位数组，可用 `body head face collar arm farArm hand farHand leg farLeg frontLeg farFrontLeg wing farWing tail shadow`。`custom:true` 隐藏基础造型但保留关节和动作。`free` 只给根挂点，需提供部件、原画或模型。内置二维角色可配置 [motionStyle 与连续肢体](character-motion.md#二维角色)。
- 道具可写 `image`、`size`、`pivot`，或用 `fill`、`radius` 画矩形。复杂道具用 `parts`。`grips` 是相对道具枢轴的抓点，依次对应近手和远手，随道具旋转缩放。一个抓点时两手共用。需要抬起时先 `grab`，放下、交接或松手后才能被再次抓起。每个角色同一时间持有一件道具。跨页时道具可用 `heldBy` 指定开场持物的角色 ID。写好双方的 `at`，使抓点在该角色手边。
- `z` 是绘制层偏移，数值越大越靠前。主体默认从 -45 到 38，道具主图默认 50，近手 75。附加部件自己的 `z` 再加上实例偏移。用于装饰的远景或近景可作为道具设置较小或较大的 `z`。如需接触，保持双方图层能画在同一平面上。

### 自定义骨架与分层素材

`joints` 按父子顺序添加局部坐标系。角色的现有挂点包括 `root hip chest neck head face eye mouth tail shoulder elbow hand knee ankle foot wing`，以及 `farHand farShoulder farElbow farHip farFoot farKnee farAnkle farWing` 等远侧挂点。四足还有 `frontHip frontKnee frontFoot` 和对应的 `farFront…`。任意物品、自由骨架从 `root` 开始。

每个 `parts` 元素可以写 `on` 挂点、局部偏移 `at`、尺寸 `size`、归一化枢轴 `pivot`（默认中心）、`angle`、`scale`、`opacity` 和 `z`。用 `image` 加载透明部件。写 `end` 可让部件长轴沿两个挂点连接，素材默认从左端中心沿横向延伸。例如上臂用 `on:"shoulder"`、`end:"elbow"`，前臂从肘接到手。也可用 `shape` 为 `rect`、`ellipse` 或 `path`。路径的 `path` 是局部 SVG 路径数据。支持 `fill`、`stroke`、`strokeWidth`。颜色可用色值、`"$accent"` 或渐变，如 `{"linear":[0,-36,0,36],"stops":[[0,"#fff4ad"],[1,"#e08a41"]]}`，径向渐变用 `radial:[x,y,半径]`。

抓取点也能由任意关节驱动。给 `grab` 加 `joint`，道具的第一个抓点会跟随这个挂点，可设关节局部的 `offset`。例如 `{"action":"grab","actor":"crane","target":"bucket","joint":"hook","offset":[-15,58],"cue":600,"duration_ms":400}`。先把挂点移到物品附近，再抓取并驱动上级关节，然后用 `release` 在当前位置松开。小鸟可指定自定义的喙尖挂点。开场已拿着物品时，将 `heldBy`、`joint` 和 `offset` 写在道具上。

一个能摆动两节臂的例子如下。动作中对 `joint:"arm"` 设置关键帧，末端的钩子会一起移动。

```json
{
  "id":"crane", "at":[620,805], "rig":"free", "shadow":false,
  "joints":[{"id":"arm","parent":"root","at":[0,-220]}, {"id":"hook","parent":"arm","at":[172,0]}],
  "parts":[
    {"shape":"rect","at":[0,-110],"size":[40,220],"fill":"#31545c"},
    {"on":"arm","shape":"rect","at":[86,0],"size":[184,27],"fill":"#de8b35"},
    {"on":"hook","shape":"path","path":"M0 0V50 Q-20 85 -30 49","fill":"none","stroke":"#35384a","strokeWidth":12}
  ]
}
```

## 动作编排

`actions` 是动作数组。每项写 `action`、`cue`，以及 `duration_ms`、`until` 二选一。可选的 `id` 在页内唯一。只有一个角色时可以省略 `actor`。同一角色可以边走边说话、边弯腰边伸手。不要重叠两个行走动作或两个占用同一物品的动作。

| 要做的事 | 动作和参数 |
| --- | --- |
| 行走、搬运、移动 | `walkTo runTo hopTo flyTo moveTo` 用页面坐标 `to:[x,y]`。行走也可指定 `target` 加停步距离 `stop`，可调 `steps height`。先转到目标方向。单独移动道具用 `moveTo` 只给 `target`，可加 `arc` 和终点 `angle`。手中有物品时用 `carry` 加 `to` |
| 眨眼、表情、招手 | `blink smile nod look wave speak`。可调 `amount`、点头或招手的 `cycles`、说话的 `syllables`。发光用 `glint` 加对象 ID |
| 姿态 | `turn` 加 `facing`，`jump` 加 `height`，`bendDown sit stand` 控制俯身、坐下和起身，`fallBack` 可调 `distance` 和 `height` |
| 接触 | `reach` 伸向 `to` 或 `target`。`grab` 抓住 `target`，`hands` 默认 2。一只手用 1。抓住后 `lift hug pull` 的 `offset:[前方,向下]` 是相对角色足底的局部坐标，抬高时第二个数为负。使用 `pull` 时，力度 `strength` 达到道具的 `resistance` 才会拔动，默认均为 1 |
| 放下与交接 | `place` 给道具落点 `to`，`release` 在当前位置松手，`give` 加接收方 `toActor` 和可选的接收方局部 `offset`。`throw drop` 给终点 `to` 和可选的弧高 `arc`。`push` 在未持物时推到指定 `to`，距离较远要另配 `walkTo` |
| 任意补充动作 | `keyframes` 指定 `actor` 或道具 `target` 和 `joint`（默认 `root`）。`keys` 中的 `t` 从 0 严格递增到 1。字段为相对原挂点的 `x y angle sx sy opacity`，默认依次为 0、0、0、1、1、1。可指定 `cycles` 重复。`interpolation` 默认为 `smooth`，`step` 会保持当前帧，直到下个时刻直接换到该帧。只控制该关节和后代，结束后保留末帧 |

例如机械臂摆动一次可写成以下动作。

```json
{"action":"keyframes","actor":"crane","joint":"arm","cue":100,"duration_ms":1600,"keys":[{"t":0},{"t":0.48,"angle":-32},{"t":1}]}
```

手工写换姿时，把 `interpolation` 和 `keys` 放在同一个动作里。各幅原画的显隐轨共享切换时刻，手在不同图上的位置也要同刻切换。只有一张头图时，旋转头图无法让嘴角或视线单独改变。相同的低层写法适合替换已经对齐的一组表情。整身原画优先用 `poses` 和 `poseTrack`，可自动安排显隐与抓点。

```json
{"action":"keyframes","actor":"kid","joint":"brows","cue":0,"duration_ms":1200,"interpolation":"step","keys":[{"t":0,"opacity":0},{"t":0.4,"opacity":1},{"t":1,"opacity":1}]}
```

### 声音和时刻

给现有插画配音时，动作稿只写 `audio` 和 `track` 即可，阅读器保留原页插画。这类页无需另生成备用图。无声时在页的动作稿中写 `duration_ms` 和数字毫秒 `cue`。有声时写 `"audio":"配音/p1.wav", "track":"配音/p1.json"`。可用 WAV、MP3、OGG、M4A，优先选择本地浏览器可解码的格式。计时 JSON 含 `text`、`duration` 和 `words`。例如 `{"text":"嘿，嘿！","duration":1600,"words":[{"text":"嘿","ms":130},{"text":"嘿","ms":820}]}`。起止位置可省略，提供时使用 UTF-16 下标，含头不含尾。顺序、正文和录音必须一致。可用 `lines` 按原文分句，合并后要与删去换行的原文逐字一致。默认分句模式缺少词标记时显示全文。使用 `spoken` 时缺少标记会隐藏正文，需先校准每个发音区间。

数字 800 表示第 800 毫秒，字符串 `"抓住"` 表示第一次读到它，`{"word":"嘿","nth":2,"offset_ms":-210}` 表示第二个“嘿”前 210 毫秒，`until` 也使用这一规则。本地时间轴按动作稿标记调度，第二版从指定时刻开始执行。用接触帧对齐关键声音，伸手要提前。旧试验稿的 `version:1` 只作兼容读取。

## 跨页联动场景

宽屏时封面之后的第 1–2、3–4… 页成对展示。一本书可以按剧情节奏在两种模式间混用：**同一时空、大场景或需要跨书脊互动**的跨页做成跨页联动场景（共用同一舞台）；**需要切景别、跳时间、做前后对比或分镜特写**的跨页保持左右独立单页。需要跨页联动时按以下写法：

- 左页（第 1、3、5… 页）在动作稿写 `"spread": true`。舞台宽度为两页之和，省略 `size` 时按书的宽高比取 `[2160×宽高比, 1080]`，4∶3 的书就是 `[2880,1080]`。书脊在 `x = 宽度/2`。`background` 用整幅全景，角色、道具和坐标都写在这个宽舞台里。
- 右页紧跟其后，动作稿写 `"continues": "<左页 ID>"`，只写自己的 `audio`、`track`、`duration_ms`、`actions`、`lines`、`poster_ms`。不要再写 `actors`、`props`、`background`、`size`。右页从左页最后一帧的姿态、位置和持物关系开始，坐标仍用同一个宽舞台。左页最后拿着的东西，右页可直接 `carry`、`place`。
- 两页各有自己的正文和录音。左页读完自动接着读右页，整个跨页是连续的一场演出。正在播放的页同时绘制两个半幅，空闲时两半都停在左页当前的姿态。窄屏单页只显示各自的一半。
- 若跨过书脊时单页会切掉主体，可在联动左页的 `motion` 增加 `"narrowFocus":["actorId","itemId"]`，换成书内角色或道具的 ID。窄屏会把画面横向对准这些对象最左和最右枢轴的中点。可只指定一个角色。
- 主体很宽或道具伸出画面时，可在同一层增加 `"narrowFrame":{"scale":0.82,"anchorY":640,"panX":0}`。仅限已设置 `narrowFocus` 的联动左页。右页自动继承，不能重复设置。这个示例适用于 1200 × 800 的全景，单页宽 600，地面位于 y = 640。
- 必填的 `scale` 取 0.5 到 1，`anchorY` 取 0 到全景高度。可选的 `panX` 默认为 0，绝对值不得超过单页宽度的一半。所有值必须是有限数字，不接受其他字段。镜头先从焦点中点水平偏移，再限制在全景内。正数向右取景，负数向左取景。
- 单页动画的背景仍铺满画面。角色、道具、影子、场景图层和笔迹统一绕单页水平中心与 `anchorY` 的交点等比缩放。双页播放、静态备用图和未使用新参数的作品保持原样。
- 两页的 `image` 分别是全景的左半和右半，可用 `render_posters.py` 从动作稿生成，或用 `split_spread.py` 裁切已有全景插画。让跨过书脊的动作快越过中线，不要让角色长时间站在书脊上。

```json
{
  "pages": [
    {"id":"cross",
     "motion":{"version":2, "spread":true, "duration_ms":5200, "background":"插画/全景.webp",
       "actors":[{"id":"actor","at":[360,860],"scale":1.3}],
       "props":[{"id":"prop","at":[560,820],"fill":"#c8493b","size":[40,150],"radius":18,"grips":[[0,-40]]}],
       "actions":[
         {"action":"walkTo","actor":"actor","to":[470,860],"cue":0,"duration_ms":900},
         {"action":"grab","actor":"actor","target":"prop","hands":1,"cue":950,"duration_ms":600},
         {"action":"lift","actor":"actor","target":"prop","offset":[60,-170],"cue":1600,"duration_ms":700},
         {"action":"carry","actor":"actor","to":[1760,860],"cue":2400,"duration_ms":2700}
       ]}},
    {"id":"arrive",
     "motion":{"version":2, "continues":"cross", "duration_ms":4200,
       "actions":[
         {"action":"carry","actor":"actor","to":[2300,860],"cue":0,"duration_ms":1800},
         {"action":"place","actor":"actor","target":"prop","to":[2420,820],"cue":1900,"duration_ms":800},
         {"action":"wave","actor":"actor","cue":2900,"duration_ms":1100}
       ]}}
  ]
}
```

将片段中的标识和动作合并到现有的左右页，补全各页正文和插画，并保证左页位于奇数页。左页末尾角色已经带着道具走过书脊，右页继承相同的姿态和持物关系。右页要换场景或人物时，不写 `continues`，按普通动画页处理。

## 制作命令

普通装订只需要 Python 3.10+ 和 Pillow。

### 按书或按页选本机音色

使用 `scripts/narrate.py` 为绘本批量生成每页音频（`.wav` 或 `--format mp3`）与词级时间轴 `.json`，支持按绘本氛围挑选音色：

- `F3`（故事女声）适合有问答和转折的故事。
- `MOM_SOFT`（默认）：**温柔睡前妈妈** — 柔和温润、语速舒缓，适合睡前故事与抒情绘本。
- `MOM_CLEAR`：**知性陪读妈妈** — 清亮圆润、吐字利落，适合日间陪读与科普绘本。
- 用 `--list-voices` 查看本机已就绪的音色和用途。每套音色有同名的 `<编号>.wav` 和 `<编号>.txt`。如果本机还有 `voices/catalog.json`，可使用其中的中文名或别名。该文件为版本 1 的 JSON 对象，例如 `{"version":1,"voices":[{"id":"F3","name":"故事女声","aliases":["治愈故事女声"],"description":"故事旁白"}]}`。未登记的声音仍可按编号使用。

已有朗读录音时，把每页的 16 位 PCM WAV 按页 ID 命名，放在独立目录。用 `python scripts/narrate.py 书稿/book.json 书稿/配音 --recordings 书稿/录音 --all-pages` 保留原声，并根据发声区间与文字长度估算词级标记。正文要与原声一致，逐页抽听后校准关键动作时刻。

同一本书可以在 `book.json` 顶层或单页写入可选的 `"narrationVoice": "MOM_CLEAR"` 作为整本书或该页的默认音色。单页优先于全书，命令行 `--voice` 会统一覆盖各页选声。需要逐页分配角色时省略该参数。本机模式复用 `COURSEFORGE_TTS_HOME`（缺省为 `VOICE_CAPTION_HOME` 或 `~/.local/share/voice-caption-video`）中的本地 Qwen3-TTS Base 与参考音色，全程离线，不隐式请求在线服务。默认优先为带 `motion` 的页面配音（可用 `--all-pages` 朗读全书，或 `--page p1` 指定页），已有输出需换新目录或明确加 `--replace`。

```text
python3 "<技能目录>/scripts/narrate.py" --list-voices
python3 "<技能目录>/scripts/narrate.py" "<作品目录>/book.json" "<作品目录>/配音" --voice MOM_SOFT
python3 "<技能目录>/scripts/narrate.py" "<作品目录>/book.json" "<作品目录>/配音" --voice F3
```

如用户明确要求使用在线小米 MiMo-V2.5-TTS 并已配置环境变量 `MIMO_API_KEY`，可显式切换 `--engine mimo`（默认音色 `茉莉`，可用 `--style` 调整讲故事语气）：

```text
python3 "<技能目录>/scripts/narrate.py" "<作品目录>/book.json" "<作品目录>/配音" --engine mimo --voice 茉莉
```

### 可选 Windows 系统语音配音

Windows 环境也可继续使用系统自带离线语音（PowerShell 5.1）。省略 `-VoiceName` 自动选择已安装的同语言语音。默认只朗读有 `motion` 的页面，使用可作文件名的页面 ID，输出同名 WAV 和 JSON。需更新时选择新目录，或明确加 `-Replace`。已有录音时跳过这一步。

```powershell
powershell.exe -NoProfile -File "<技能目录>/scripts/narrate.ps1" -Book "<作品目录>/book.json" -Output "<作品目录>/配音" -Language zh-CN
```

已有完整备用图时直接装订。需要从当前动作稿生成备用图时，先指定每页 `image` 为新 PNG 或 WebP 路径。联动跨页默认用左页末帧与右页首帧，保证同一时刻拼合。独立页默认取 0 毫秒。可用 `poster_ms` 指定代表性姿势。使用[本书自绘层](canvas-art.md)时，首帧、装订、验收三次调用都要传同一个 `--canvas-art` 文件。运行首条命令需要 Python Playwright 和本地 Edge、Chrome 或 Chromium。已有备用图时需明确加 `--replace`，只重做指定页可用 `--page p1`。不要覆盖原插画。

```text
python "<技能目录>/scripts/render_posters.py" "<作品目录>/book.json"
python "<技能目录>/scripts/build_book.py" "<作品目录>/book.json" "<作品目录>/书名.html"
```

## 试读清单

- 断网打开，封面在右侧。阅读区宽度 840 CSS 像素及以上看跨页，低于 840 看单页。拖左右书角、点侧边按钮或缩略图。翻页暂停画面和声音，放弃翻页恢复之前状态。先读左页，再读右页，跨页之间等待用户翻页。跨页场景要看角色过书脊时左右两半是否无缝，左页读完切到右页时画面不跳。
- 点插画暂停和继续。点另一个动画页切换，拖进度条前进和倒退。左右页只有一条朗读声音。重看抓点、交接、表情、脚底、影子、文字遮挡与首尾姿势。只通过动作计数不算验收。不同尺寸的角色需要分别检查伸手范围，关节计算不会自动避开其他物体。
- 试读静态页、看插画、夜间和观察题，刷新后从封面开始，确认记录仍在。遇到单页素材问题要检查备用图和正文是否可读。保留可修改的书稿、素材库、动作、音频和词时刻，按用户要求交付。
