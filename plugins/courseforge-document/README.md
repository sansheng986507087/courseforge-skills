# 课件工坊知识文档

从学习证据倒推讲义、教案、观察单和复习笔记，核对课时与题解并分离学生版。

[复制给任意 AI 的完整说明](../../prompts/document.md) · [原稿格式](skills/courseforge-document/references/authoring.md) · [Skill](skills/courseforge-document/SKILL.md)

## 直接使用

把上面的完整说明、需求和已有材料一起发给 AI。无需安装。说“只改规则”只调整要求，说“只审稿”只检查已有内容，明确要正式制作后才生成文件。可以附上这样的要求。

> 把我给的课堂材料整理成可填写的观察单，区分记录和推断，教师判据独立保存。

0.2.0 的内置工具支持四种写法。讲义有可核验的推理示范，教案检查分钟合计和学习证据，观察单保留填写格，笔记说明误判的原因与修正。题解按编号匹配，支持生成不含独立答案区的学生版。

## 给使用本地工具的作者

在 `skills/courseforge-document` 目录运行，使用 Python 3.10 或更高版本的标准库。旧原稿仍可用。只检查数据时运行下列命令，无须输出路径，不会读模板或生成文件。

```sh
python -B -X utf8 scripts/build.py --check work.json
```

正式制作时另选尚未存在的输出路径。

```sh
python -B -X utf8 scripts/build.py work.json lesson.html
python -B -X utf8 scripts/build.py --student work.json student.html
```

第一条制作命令保留全部内容，若有答案只给教师。第二条在编排网页和 Word 前移除独立答案区。两者都保留正文，请再检查正文有无泄题。Word 在离线阅读页内下载。
