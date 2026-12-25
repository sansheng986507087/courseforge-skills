# 书稿格式

示例描述一张封面和一页正文。实际书稿按阅读顺序扩展 `pages`。脚本使用 Python 3 和 Pillow 读取图片，保留原图字节，将阅读器、插画和书稿一次写入 HTML。

```json
{
  "id": "seed-at-the-window",
  "title": "窗台上的小芽",
  "cover": "插画/封面.jpg",
  "pages": [
    {
      "id": "sprout",
      "title": "土里有了动静",
      "text": "昨天还是平平的泥土。\n今天，一小截绿芽顶开了它。",
      "image": "插画/绿芽.jpg",
      "alt": "两片嫩绿的子叶刚刚钻出褐色泥土。",
      "placement": "top",
      "observationLabel": "你在哪里看到了变化？"
    }
  ]
}
```

- 封面与每页主图可以是 PNG、JPEG 或 WebP，图片路径相对于书稿。默认按第一幅正文图的宽高比排版，也可在顶层设置数值 `aspectRatio`（0.5 至 2）；封面单独测量。正文默认叠在画面底部，`placement` 可取 `top`、`bottom`、`left`、`right`。
- 书名用于显示，`id` 用于识别本书的本地阅读记录。新作品使用新的书 ID。页 ID 在该书内唯一，保留 `cover` 给封面。修订时沿用内容对应的原 ID，让答案继续对应原页。
- `observationLabel` 和 `notes`（陪读说明或资料来源）均可省略。它们会出现在「陪读与观察」内。需要对照两幅图时，可在该页加 `alternatives` 数组，每项含 `label`、`image`、`alt`；将主图也列入，方便切回。

## 可选的分镜、播放和练习

`pages[].shot` 保存本书的分镜说明，供制作和验收使用，不出现在阅读页面。`pages[].motion` 可使用[动作组合、场景图层和模型](performance.md)。顶层 `playback` 与每页 `activity` 的格式见[播放、互动与验收](reader-checks.md)。未使用这些字段的书稿沿用原先行为。

## 可选的动画书稿

一本书可以混排静态页和动画页。保留原来的 `image` 与正文，在需要表演或朗读的页里增加 `"motion": "动作/本页.json"`，也可以直接写入动作对象。书稿顶层的 `"motionLibrary": "角色库.json"` 用于跨页复用角色和道具。新增数据与素材均使用相对于书稿文件的本地路径。具体示例见[动画制作与验收](animation.md)。

动画页的 `image` 要含角色和道具，用于缩略图及故障回退。用于实时绘制的 `background` 只含不动的场景。可用 `scripts/render_posters.py` 从动作稿生成整页备用图。无动作时不用加字段，原命令、尺寸和翻页规则不变。
