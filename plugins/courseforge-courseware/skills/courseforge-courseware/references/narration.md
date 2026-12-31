# 为讲解配音

每段对应一个教学动作。给段落一个不变的 ID，按说话的方式写出文字。保留题目原式或实验读数，朗读稿要把运算符、单位和数量读清。数字变了，检查讲解和反馈是否也需要换。

在作品目录创建 `旁白.json`，`pages` 中每项代表一段录音。段落的 `id` 用于音频文件名，`text` 是完整旁白文本。每段的文字与实验稿对应段的 `text` 保持一致。

从技能目录运行下列命令，将主目录下的 `课件作品` 换成插件目录外的实际作品路径。音频和字词时间稿都放在该作品内。

```sh
python scripts/narrate.py --list-voices
python scripts/narrate.py "$HOME/课件作品/旁白.json" "$HOME/课件作品/voice" --all-pages --voice MOM_CLEAR
```

用 `--list-voices` 核对本机已就绪的音色和用途，沿用原课的声音。可用编号或本机 `voices/catalog.json` 登记的中文名选声。各段需要不同声音时，分别给每段写入 `narrationVoice` 并省略全局 `--voice`。先试读含数字、单位或符号的句子，确认读音后再批量合成。

本地合成使用已准备好的 Qwen3-TTS 模型与本地音色。没有该环境时，可以使用已有的分段录音。把与文本相符的 16 位 PCM WAV 放在单独的目录中，文件名与 ID 相同，例如 `v1.wav`。各段都用同一采样率的单声道录音。

```sh
python scripts/narrate.py "$HOME/课件作品/旁白.json" "$HOME/课件作品/voice" --all-pages --recordings "$HOME/课件作品/录音"
```

这条命令直接沿用本地 WAV。根据有声区间和文字长度估算字词时间，不能用来识别录音内容。抽听关键动词和数字，按需校准同名 JSON 里的毫秒时间。不要把已有稿件或录音发往外部服务，除非用户明确选择并授权。没有合适的录音时保留无声演示。

[科学实验同步讲解](guidedlab.md)在各实验的 `steps` 每段填写 `source`，与旁白 ID 一一对应。多节同册时，给录音文件使用不重复的 ID。可用 `cue` 把演示起点对准实际读到的词。

杠杆课按 `pivot`、`add`、`slide`、`compare` 的顺序填写四段 `narration`。如果段落 ID 为 `v1`，对应的 `source` 就是 `voice/v1`。`source` 不带扩展名。具体限制见[杠杆实验](leverlab.md)。

装订后断网试播。跳步、回拖、切回自由操作和重播时，检查上一段的声音和圈画是否已经清掉。
