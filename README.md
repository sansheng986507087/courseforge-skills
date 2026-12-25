# 课件工坊 · CourseForge Skills

把故事装订成能翻页的绘本，把讲义做成能反复练习的记忆卡。两个插件可单独安装。每份成品都是一个可以离线打开的 HTML 文件，学生用浏览器就能阅读或练习。

| 从哪里开始 | 可以做什么 | 进一步了解 |
| --- | --- | --- |
| [课件工坊绘本](plugins/courseforge-picture-book/) | 静态绘本、跨页动画、角色表演、朗读跟随、整本连播、互动练习 | [画风](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/styles.md) · [书稿](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/book-format.md) · [动画](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/animation.md) |
| [课件工坊记忆卡](plugins/courseforge-study-cards/) | 翻面自评、单选、填空、错卡复练和间隔复习 | [如何出卡](plugins/courseforge-study-cards/skills/courseforge-study-cards/references/authoring-review.md) · [卡组格式](plugins/courseforge-study-cards/skills/courseforge-study-cards/references/deck.md) |

## 在 Codex 里安装

在终端添加课件工坊市场，再运行需要的插件安装命令。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-picture-book@courseforge
codex plugin add courseforge-study-cards@courseforge
```

新开一个会话试试。下列两段指令可以分别使用。

> 用 $courseforge-picture-book 给 5–7 岁的孩子做一本 6 页蜡笔绘本。小鼹鼠想把春天请进地洞，请你续写故事。让孩子翻到最后一页时能找到三处春天的线索，导出离线 HTML。

> 用 $courseforge-study-cards 给三年级学生做一套 8 张的时间计算记忆卡。从读整点开始，到计算一趟车经过的时间结束。安排 2 张翻面、4 张单选和 2 张选词填空，每题解释怎么算。

## 自己装订

制作端使用 Python 3.10 或更新版本。绘本装订需要 Pillow，记忆卡只用 Python 标准库。准备好自己的书稿、插画或卡组后，可在仓库根目录运行以下命令。把 `work` 换成作品目录，输出文件使用新文件名。

```sh
python -m pip install Pillow
python plugins/courseforge-picture-book/skills/courseforge-picture-book/scripts/build_book.py work/book.json work/book.html
python plugins/courseforge-study-cards/skills/courseforge-study-cards/scripts/build_deck.py work/deck.json work/deck.html
```

- 可以带自己的插画和录音。生成新插画、合成语音需另备相应能力。所有离线作品在打开时均无需调用模型。
- 有声绘本推荐用 Chrome 或 Edge 打开。浏览器无法启动内嵌音频时，动画会静音继续。允许声音后可以点扬声器图标重试。
- 导出的绘本保留图片原有的元数据与陪读说明。卡组包含答案，适合自测。请在分享前核对作品内容。
- 进度保存在允许本地存储的浏览器中。用不同的作品 ID 隔开不同的学习记录。保留原稿和素材，以便更换插图、配音或单道题。

## 开发与验证

先安装 Pillow。浏览器验收另需 Python Playwright、本机 Chrome 与 Node.js。WebKit 试练可按需安装。下面第一条命令执行常规检查。在 PowerShell 中再运行后两条即可加入浏览器实测。

```powershell
python -B -X utf8 -m unittest discover -s tests -v
$env:TEST_COURSEFORGE = '1'
python -B -X utf8 -m unittest discover -s tests -v
```

其他命令行环境可设置环境变量 `TEST_COURSEFORGE=1` 后运行同一套测试。查看[动态绘本验收](plugins/courseforge-picture-book/skills/courseforge-picture-book/references/reader-checks.md)或[记忆卡验收](plugins/courseforge-study-cards/skills/courseforge-study-cards/SKILL.md)了解单件作品的检查方法。

## 随附组件

浏览器端的动作时间轴由本项目实现。第三方组件保留各自的声明和许可，包括 [StPageFlip](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/THIRD_PARTY_NOTICES.txt)、[Three.js](plugins/courseforge-picture-book/skills/courseforge-picture-book/assets/motion/THREE-LICENSE.txt) 和 [React](plugins/courseforge-study-cards/skills/courseforge-study-cards/assets/react-license.txt)。
