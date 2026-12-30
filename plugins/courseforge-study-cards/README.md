# 课件工坊记忆卡

[复制给 AI 的记忆卡说明](../../prompts/study-cards.md)

给出教学主题或讲义，生成可在浏览器里离线作答和复习的记忆卡。正式定制时，未指定整套张数会先询问；已经给了数量、范围或题型配比时直接沿用。只想看效果时会直接制作示例。

绘本生成的识字卡组也可以直接装订。学生在卡组首页导入绘本保存的错字记录，即可优先复习这些字。

## 试一套卡

> 用 $courseforge-study-cards 为三年级做一套 8 张的时间计算记忆卡。前两张用钟面读数做翻面自评，中间四张练单选，最后两张选词填空。讲清楚每张卡容易算错的地方。

## 安装与调用

添加市场并安装记忆卡插件。已添加过市场时只需运行第二行。

```sh
codex plugin marketplace add sansheng986507087/courseforge-skills
codex plugin add courseforge-study-cards@courseforge
```

在新聊天中输入「用 $courseforge-study-cards 给三年级做一套 8 张的时间计算记忆卡」。导出使用 Python 3.10+ 标准库，浏览器验收脚本使用 Playwright。

[技能入口](skills/courseforge-study-cards/SKILL.md) · [制作与审阅流程](skills/courseforge-study-cards/references/authoring-review.md) · [卡组格式](skills/courseforge-study-cards/references/deck.md)

导出时指定新的 `.html` 文件名。同名文件已存在会停止，修订稿可以使用 `-v2.html` 后缀。生成学生版时只写入题目、答案、解析、题型、选项、正确索引以及卡组与卡片标识和标题。来源编号、资料清单、备课蓝图和额外备注只留在原始书稿。页面包含答案，适合自测。
