# 课件工坊知识文档

按学习目标编写讲义、教案、观察记录或笔记，生成可阅读的文档和 Word。

[复制给任意 AI 的完整说明](../../prompts/document.md) · [原稿格式](skills/courseforge-document/references/authoring.md) · [Skill](skills/courseforge-document/SKILL.md)

可以把这句话附在制作说明后面。

> 给四年级写一份校园里的对称图形观察单，含示例、记录表和单独的参考答案。

## 从原稿生成

在本目录执行以下命令。使用 Python 3.10 或更高版本，生成时只用标准库。输出路径请指定尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-document/scripts/build.py work.json lesson.html
```

先检查正文、答题区、示范和参考答案的层次。纸面记录留出书写区域，单独验证 Word 包能解压并包含原生表格和段落。
