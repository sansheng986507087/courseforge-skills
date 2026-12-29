# 课件工坊 3D 演示

给出题材和希望学习者看懂的地方，就可以开始。精细作品从外形、受力或附着关系、材料和运动来设计镜头。轻量作品可只核对形体、遮挡和三视图。

> 给小学高年级做一个精细的 3D 机械钟，让我能跟着动力传递看相邻齿轮如何转动，暂停后从背面查结构。

## 选一种用法

- **普通聊天 AI**。下载[离线 3D 制作台](https://github.com/sansheng986507087/courseforge-skills/raw/refs/heads/main/tools/scene-studio.html)，保存为 HTML 后在浏览器打开。填题目，点“复制给 AI”，把完整说明发给自己的 AI。将回复的 JSON 粘回制作台，点“检查并预览”。报错时将原稿和错误提示交给 AI 修正。确认画面和操作，再分别保存原稿和导出 `index.html`。制作台没有样稿，不会自动保存或上传内容。可随时重新打开已有 JSON 继续改。
- **能直接写网页的 AI**。复制[跨平台完整说明](../../prompts/scene-3d.md)，附上题目与现有材料。只需做空间观察时可以指定轻量版。
- **安装技能的制作环境**。按 [Skill](skills/courseforge-scene-3d/SKILL.md) 选[精细场景](skills/courseforge-scene-3d/references/stage.md)或[轻量几何](skills/courseforge-scene-3d/references/authoring.md)。先阅读[造型、运动和镜头](skills/courseforge-scene-3d/references/production.md)，再用同一构建器生成单文件 HTML。

分享时只发 `index.html` 就能播放。想让别人继续编辑，附上 `work.json` 和用来生成数据的源文件。没有图形加速时兼容绘制使用同一模型、相机与深度关系，简化背景、反射和光晕。模型近似、几何约束和未测试的设备请另行说明。

## 只改规则或只审稿

只改规则时不制作作品。只审稿时可把这句话附在复制版后。

> 只审我的结构原稿，核对切换正面、右面、俯视时的定位点关系和拆合后的读数。

有现成原稿时可在本目录用 Python 3.10 或更高版本运行以下命令。只读原稿，不加载模板、不写文件，不接受输出路径。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/build.py --check work.json
```

检查部件引用、几何参数、运动、镜头和可选的 `expected` 预期值。仍要人工核对遮挡、贴合、题意与比例，浏览器画面需另行实测。

## 正式制作

仅命令行构建需要 Python 标准库。输出路径应指向尚未存在的文件。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/build.py work.json index.html
```

在原稿中声明 `stage` 启用精细版，省略则保持原有轻量格式。精细版支持多层截面、弧管、孔洞、网格、阵列、倒角、分组运动、照明切换、运动跟拍与时间轴。选择部件后可看局部。导览暂停后可“从此处探索”，也可退出并回到之前的状态。“原视角”只恢复相机，“复位”同时恢复组装。需要时用 `observations` 核对定位点和投影，用 `questions` 添加点选题。

## 维护内置工具

发布的 [制作台文件](../../tools/scene-studio.html) 由技能内的模板、校验与播放器打包。修改后可运行以下命令生成一个新文件，核验后再替换旧版本。

```sh
python -B -X utf8 skills/courseforge-scene-3d/scripts/package_studio.py new-studio.html
```

精细版内嵌 three 0.186.1，保留 MIT 许可。只有更新依赖时才需 Node.js。准备好仅安装 three@0.186.1 和 esbuild@0.28.2 的临时目录后，运行 `node skills/courseforge-scene-3d/scripts/bundle-three.mjs <依赖目录>` 重新打包。制作、播放和离线制作台均不需要下载依赖。
