# 二维分关节表演

目标和小螃蟹的横走、挥钳一样，先看得到意图，再看得清受力。用本书的角色比例和关节位置重新设计。

## 先选最少的绘制工作

普通双足角色先用[内置骨架](character-motion.md)，按需要配置 `walkTo`、`carry`、`motionStyle`、`reachAssist` 和 `shape:"limb"`。平地行走已有起步、换重心、支撑、抬脚和停稳。保留可见鞋底、脚尖和手腕。需要复杂人体转身、登阶或背负重物时优先[用 Blender](blender-export.md)。

多足、钳子、触角或特殊轮廓可以给这本书增加一个自绘层。分开绘制远侧肢体、躯干、近侧肢体和表情。先试最难的一步，再画全书。

- 脚的节奏由行进距离决定。多足分组错相，支撑脚停在地面的同一点，摆动脚抬起后才向前落。用两段固定长度求膝点，够不到时调步幅、站距或身体高度。
- 眼神先到落点，钳口接触后才合拢。用同一组关节坐标画钳尖、计算抓点、带动道具。松开后才改由道具自己的轨迹接手。
- 画面底图只含静止环境。脚印、接触影、会移动的道具和角色画在动态层。每次按时间重算位置、波浪和粒子，不依赖上一帧或随机值。

## 装订本书专用绘图

在 v2 单页或联动左页的 `motion` 里加 `"canvasArt":true`。联动右页通过 `continues` 自动继承。已有录音时保留本页的 `track` 和 `audio`。无声试演的两页动作稿可以这样写。

```json
[
  {"version":2,"spread":true,"size":[1920,720],"background":"海岸.webp","canvasArt":true,"duration_ms":4000},
  {"version":2,"continues":"shore1","duration_ms":4000}
]
```

左页 ID 为 `shore1`，左右页各用一个对象。每本书单独保存一份绘图 JS。以下片段演示按距离配足和窄屏跟随，正式成书时补齐造型和动作。示例用一组错相的点试验足迹，步长和高度用舞台坐标表示。

```js
function center(ms) {
  const u = Math.max(0, Math.min(1, ms / 8000));
  return 400 + 1120 * u * u * (3 - 2 * u);
}
function foot(distance, offset, stride, height) {
  const phase = distance / stride + offset;
  const q = phase - Math.floor(phase);
  const u = Math.max(0, Math.min(1, (q - .54) / .42));
  return [stride * (u*u*(3-2*u) - q + .25), -height * Math.sin(Math.PI*u)**2];
}
function drawPage(ctx, world, scene) {
  const x = center(world.ms);
  ctx.fillStyle = "#9e4126";
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = foot(x - 400, i % 2 / 2, 80, 28);
    ctx.beginPath();
    ctx.ellipse(x + (i - 3.5)*52 + dx, 540 + dy + 9 * (i % 2), 9, 5, 0, 0, Math.PI*2);
    ctx.fill();
  }
}
function focusX(world, scene) {
  return center(world.ms);
}
```

- 必须声明同步的 `function drawPage(ctx, world, scene)`。画布已按世界坐标缩放、裁切，并画好底图及标准角色和道具。自绘层在最上方。保留现有变换，不清空画布，局部变换成对恢复。需要遮挡时在同层内按前后顺序画。
- `world.ms` 是联动跨页累计毫秒，`world.time` 是当前页毫秒。用前者保证跨页连续，后者配合 `scene.id` 对齐本句配音。两半取同一姿势，右页开头与左页收尾的位置、表情、光影和取景要一致。
- 可选的 `focusX(world, scene)` 返回窄屏要跟随的世界横坐标，范围自动夹到画幅内。函数只做计算，不能依赖绘图是否已运行。省略时沿用 `narrowFocus` 或默认裁切。
- 只使用自己编写或逐行审阅过的本地绘图代码。它会在离线绘本中执行。书稿只接受布尔开关，不从书稿加载代码或脚本路径。不访问网络、DOM、外部库或独立计时器。不要修改阅读器、字幕和播放控制。

以下三个命令必须明确传入同一份绘图文件。先生成首帧，再装订和检查。

```sh
python scripts/render_posters.py 书稿/book.json --canvas-art 书稿/art.js
python scripts/build_book.py 书稿/book.json 新书.html --canvas-art 书稿/art.js
python scripts/audit_book.py 书稿/book.json --canvas-art 书稿/art.js --html 新书.html --acting 试演 --playthrough
```

跨页像素检查和字幕检查仍然生效。自绘的关节不会自动出现在内置骨架测量里，需另外复查支撑足、抓点和眼神。静音看动作，原速看节奏，跳转到相同时间比对画面，最后检查[翻页与窄屏](reader-checks.md)。
