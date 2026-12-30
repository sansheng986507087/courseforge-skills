#!/usr/bin/env python3
"""按页或讲解步骤生成旁白和时间标记，可使用本地录音。"""
from __future__ import annotations

import argparse
import base64
import contextlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple


DEFAULT_LOCAL_VOICE = "MOM_SOFT"
DEFAULT_MIMO_VOICE = "茉莉"
DEFAULT_MIMO_MODEL = "mimo-v2.5-tts"
DEFAULT_MIMO_STYLE = (
    "温柔、知性的年轻妈妈在灯下给孩子讲睡前绘本，语速舒缓自然，"
    "句子之间留出轻柔停顿，亲切克制，不要播音腔，也不要太甜腻。"
)

PRESET_DESCRIPTIONS: Dict[str, str] = {
    "MOM_SOFT": "温柔睡前妈妈（柔和温润、语速舒缓，适合睡前故事与抒情绘本）",
    "MOM_CLEAR": "知性陪读妈妈（清亮圆润、吐字利落，适合日间陪读与科普绘本）",
    "F3": "治愈故事女声（轻快柔和，适合轻松故事旁白）",
    "F2": "自然女声（清晰平实，适合日常叙述）",
    "M2": "沉稳科普男声（适合自然与历史科普）",
    "F1": "清亮广播女声（适合旁白提示或场景播报）",
}

PAGE_ID_RE = re.compile(r"^[\w-]+$")
TOKEN_RE = re.compile(r"[A-Za-z0-9]+(?:[._'/-][A-Za-z0-9]+)*|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]")
CLAUSE_SPLIT_RE = re.compile(r"[^。！？!?；;，,、：:\n]+[。！？!?；;，,、：:\n]*")


def tts_home(override: Optional[str] = None) -> Path:
    raw = (
        override
        or os.environ.get("COURSEFORGE_TTS_HOME")
        or os.environ.get("VOICE_CAPTION_HOME")
        or str(Path.home() / ".local" / "share" / "voice-caption-video")
    )
    return Path(raw).expanduser().resolve()


def discover_local_voices(home: Path):
    """按可选目录的顺序列出预设，另收录未登记的本地参考文件对。"""
    folder = (home / "voices").resolve()
    catalog = folder / "catalog.json"
    entries = {}
    if catalog.is_file():
        data = json.loads(catalog.read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("voices"), list):
            raise ValueError(f"音色目录格式错误：{catalog}")
        for row in data["voices"]:
            if not isinstance(row, dict):
                raise ValueError(f"音色条目应为对象：{catalog}")
            code, label = row.get("id"), row.get("name")
            desc, aliases = row.get("description", ""), row.get("aliases", [])
            if (not isinstance(code, str) or not re.fullmatch(r"[\w-]+", code) or code in entries
                    or not isinstance(aliases, list) or not isinstance(desc, str)
                    or not all(isinstance(s, str) and s.strip() for s in [label, *aliases])):
                raise ValueError(f"音色编号重复或条目无效：{code!r}（{catalog}）")
            entries[code] = ((label + "  " + desc).strip(), [label, *aliases])

    for code, desc in PRESET_DESCRIPTIONS.items():
        entries.setdefault(code, (desc, []))
    found = set()
    for wav in sorted(folder.glob("*.wav")):
        txt = wav.with_suffix(".txt")
        if not re.fullmatch(r"[\w-]+", wav.stem) or not wav.is_file() or not txt.is_file():
            continue
        entries.setdefault(wav.stem, ("自定义本机参考音色", []))
        try:
            if (wav.resolve().parent == txt.resolve().parent == folder
                    and wav.stat().st_size > 0 and txt.read_text(encoding="utf-8").strip()):
                found.add(wav.stem)
        except (OSError, UnicodeError):
            # 单个损坏的逐字稿不影响其他音色，真正使用时再报告具体错误。
            continue
    return [{"name": code, "installed": code in found, "description": desc, "aliases": aliases}
            for code, (desc, aliases) in entries.items()]


def voice_lookup(voices):
    """编号和中文名都只映射到已知编号，别名不会变成文件路径。"""
    lookup = {}
    for item in voices:
        code = item["name"]
        for label in [code, *item["aliases"]]:
            key = label.strip().casefold()
            if lookup.setdefault(key, code) != code:
                raise ValueError(f"音色名称冲突：{label} 同时指向 {lookup[key]} 和 {code}")
    return lookup


def utf16_boundaries(text: str) -> List[int]:
    bounds = [0]
    for ch in text:
        bounds.append(bounds[-1] + (2 if ord(ch) > 65535 else 1))
    return bounds


def token_weight(token: str) -> float:
    if len(token) == 1 and ord(token) >= 0x3400:
        return 1.0
    if token.isdigit():
        return max(0.9, len(token) * 0.65)
    return max(0.85, len(token) * 0.42)


def detect_wav_regions(wav_bytes: bytes) -> Tuple[int, List[Tuple[int, int]]]:
    """仅用标准库从 16-bit PCM WAV 计算精确毫秒时长和有声区间（10 ms 帧）。"""
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        rate = wf.getframerate()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)
    if rate <= 0 or nframes <= 0:
        raise ValueError("音频为空或采样率无效")
    duration_ms = round(1000 * nframes / rate)
    if sampwidth != 2:
        # 8-bit PCM is unsigned. All other integer WAV samples use zero.
        silent = b"\x80" if sampwidth == 1 else b"\0"
        return duration_ms, [(0, duration_ms)] if raw.strip(silent) else []

    import array

    pcm = array.array("h")
    pcm.frombytes(raw)
    if sys.byteorder != "little":
        pcm.byteswap()
    # Measure energy before mixing channels so opposite phases cannot cancel.
    frame_len = max(1, round(rate / 100)) * channels  # 10 ms
    rms_vals: List[float] = []
    for offset in range(0, len(pcm), frame_len):
        chunk = pcm[offset : offset + frame_len]
        if not chunk:
            continue
        mean_sq = sum(v * v for v in chunk) / len(chunk)
        rms_vals.append(math.sqrt(mean_sq) / 32768.0)

    if not rms_vals:
        return duration_ms, []

    peak = max(rms_vals)
    threshold = max(0.001, peak * 0.035)
    active = [idx for idx, val in enumerate(rms_vals) if val > threshold]
    if not active:
        return duration_ms, []

    runs: List[Tuple[int, int]] = []
    start = prev = active[0]
    for idx in active[1:]:
        if idx - prev > 12:  # 合并短于 120 ms 的字内间隙
            if prev - start + 1 >= 3:
                runs.append((start * 10, min(duration_ms, (prev + 1) * 10)))
            start = idx
        prev = idx
    if prev - start + 1 >= 3:
        runs.append((start * 10, min(duration_ms, (prev + 1) * 10)))
    return duration_ms, runs


def map_clauses_to_regions(
    clause_weights: Sequence[float],
    duration_ms: int,
    regions: Sequence[Tuple[int, int]],
) -> List[Tuple[int, int]]:
    """将各分句权重映射到真实有声区间，优先对齐音频中的自然停顿。"""
    if not clause_weights:
        return []
    spans = [(max(0, a), min(duration_ms, b)) for a, b in regions if 0 <= a < duration_ms and b > a]
    if not spans:
        spans = [(0, duration_ms)]

    if len(clause_weights) == 1:
        return [(spans[0][0], spans[-1][1])]

    remaining = float(sum(b - a for a, b in spans))
    units = float(sum(clause_weights))
    if remaining <= 0 or units <= 0:
        return [(0, duration_ms) for _ in clause_weights]

    result: List[Tuple[int, int]] = []
    offset = 0
    cursor = float(spans[0][0])
    for weight in clause_weights[:-1]:
        expected = remaining * weight / units
        tolerance = min(350.0, expected * 0.65, max(0.0, (remaining - expected) * 0.65))
        end = cursor + expected
        while offset + 1 < len(spans) and end > spans[offset][1] + tolerance:
            end += spans[offset + 1][0] - spans[offset][1]
            offset += 1
        gap = spans[offset][1] - end
        if offset + 1 < len(spans) and abs(gap) <= tolerance:
            seg_end = spans[offset][1]
            result.append((round(cursor), round(seg_end)))
            remaining = max(1.0, remaining - (expected + gap))
            offset += 1
            cursor = float(spans[offset][0])
        else:
            seg_end = min(float(spans[-1][1]), max(cursor, end))
            result.append((round(cursor), round(seg_end)))
            remaining = max(1.0, remaining - (expected + (seg_end - end)))
            cursor = seg_end
        units = max(1e-6, units - weight)

    final_start = min(round(cursor), spans[-1][1])
    result.append((final_start, spans[-1][1]))
    return result


def word_windows(weights, start, end, regions):
    """Split a clause at actual voiced runs, even when the manuscript lacks punctuation."""
    spans = [(max(start, a), min(end, b)) for a, b in regions if max(start, a) < min(end, b)]
    if not spans:
        spans = [(start, end)]
    total = sum(b - a for a, b in spans)
    # Multiple breaths inside one token cannot be represented by a single
    # interval. Assign it to one voiced run instead of spanning the gap.
    cumulative = [0.0]
    for weight in weights:
        cumulative.append(cumulative[-1] + weight)
    first = elapsed = 0
    for i, (a, b) in enumerate(spans):
        elapsed += b - a
        if i + 1 == len(spans):
            last = len(weights)
        else:
            target = elapsed * cumulative[-1] / max(1, total)
            remaining = len(spans) - i - 1
            low, high = first, len(weights)
            if high - first >= remaining + 1:
                low, high = first + 1, high - remaining
            last = min(range(low, high + 1), key=lambda j: abs(cumulative[j] - target))
        if last > first:
            scale = (b - a) / (cumulative[last] - cumulative[first])
            for index in range(first, last):
                yield (round(a + (cumulative[index] - cumulative[first]) * scale),
                       round(a + (cumulative[index + 1] - cumulative[first]) * scale))
        first = last


def build_track(
    text: str,
    duration_ms: int,
    regions: Optional[Sequence[Tuple[int, int]]] = None,
) -> Dict[str, object]:
    """构建符合 compile_motion.py 规范的逐词时间轴（UTF-16 下标、单调递增）。"""
    duration_ms = max(100, round(duration_ms))
    # None is an explicitly untimed demo. An empty detection result is
    # evidence of silence, never permission to invent a full-page utterance.
    if regions is not None and not regions:
        return {"text": text, "duration": duration_ms, "words": []}
    bounds = utf16_boundaries(text)
    clauses: List[List[Tuple[str, int, int, float]]] = []

    for clause_match in CLAUSE_SPLIT_RE.finditer(text):
        c_start = clause_match.start()
        c_text = clause_match.group(0)
        tokens: List[Tuple[str, int, int, float]] = []
        for tok in TOKEN_RE.finditer(c_text):
            s = c_start + tok.start()
            e = c_start + tok.end()
            tokens.append((tok.group(0), bounds[s], bounds[e], token_weight(tok.group(0))))
        if tokens:
            clauses.append(tokens)

    if not clauses:
        return {"text": text, "duration": duration_ms, "words": []}

    clause_weights = [sum(t[3] for t in tokens) for tokens in clauses]
    intervals = map_clauses_to_regions(clause_weights, duration_ms, regions or [(0, duration_ms)])

    words: List[Dict[str, object]] = []
    last_ms = 0
    max_ms = max(0, duration_ms - 1)
    for tokens, (seg_start, seg_end) in zip(clauses, intervals):
        seg_start = max(last_ms, min(max_ms, seg_start))
        seg_end = max(seg_start, min(duration_ms, seg_end))
        windows = word_windows([t[3] for t in tokens], seg_start, seg_end, regions or [])
        for (tok_text, u_start, u_end, _), (ms, stop) in zip(tokens, windows):
            ms = max(last_ms, min(max_ms, ms))
            marker = {"text": tok_text, "start": u_start, "end": u_end, "ms": ms}
            if stop > ms:
                marker["stop"] = stop
            words.append(marker)
            last_ms = ms

    for left, right in zip(words, words[1:]):
        if left.get("stop", 0) > right["ms"]:
            if left["ms"] < right["ms"]:
                left["stop"] = right["ms"]
            else:
                left.pop("stop", None)
    return {"text": text, "duration": duration_ms, "words": words}


def _run_local_worker() -> None:
    """隔离在本地 MLX 虚拟环境中执行的推理工作进程，模型只加载一次。"""
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["TOKENIZERS_PARALLELISM"] = "false"

    job = json.load(sys.stdin)
    with contextlib.redirect_stdout(sys.stderr):
        import mlx.core as mx
        import numpy as np
        import soundfile as sf
        from mlx_audio.tts.utils import load_model

        model = load_model(job["model"])
        if model.config.tts_model_type != "base" or not getattr(model.speech_tokenizer, "has_encoder", False):
            raise ValueError("本机固定音色需要 Qwen3-TTS Base 模型和完整语音编码器")

        rate = int(model.sample_rate)
        ref_cache: Dict[str, Tuple[object, str]] = {}
        results = []

        for item in job["items"]:
            wav_key = item["wav"]
            if wav_key not in ref_cache:
                ref, ref_rate = sf.read(wav_key, dtype="float32", always_2d=True)
                ref = ref.mean(axis=1)
                if ref_rate != rate or not ref.size or not np.isfinite(ref).all() or float(np.max(np.abs(ref))) < 0.001:
                    raise ValueError(f"参考音频无效或采样率不是 {rate} Hz：{wav_key}")
                ref_cache[wav_key] = (mx.array(ref), item["transcript"])

            reference, ref_text = ref_cache[wav_key]
            text = item["text"]
            mx.random.seed(int(item.get("seed", 42)))
            limit = max(240, 12 * len(text))
            parts = list(
                model.generate(
                    text=text,
                    lang_code="Chinese",
                    ref_audio=reference,
                    ref_text=ref_text,
                    temperature=float(item.get("temperature", 0.65)),
                    max_tokens=limit,
                )
            )
            if not parts or any(r.token_count >= limit for r in parts):
                raise ValueError(f"页面 {item['id']} 生成为空或达到上限，请缩短单页正文或分段重试")
            y = np.concatenate([np.asarray(r.audio).reshape(-1) for r in parts])
            if not y.size or not np.isfinite(y).all():
                raise ValueError(f"页面 {item['id']} 波形异常")

            # 轻量裁掉首尾过长静音，保留柔和起音与尾音
            frame_len = max(1, round(rate / 100))
            frames = np.pad(y, (0, -len(y) % frame_len)).reshape(-1, frame_len)
            rms = np.sqrt(np.mean(frames ** 2, axis=1))
            active = np.flatnonzero(rms > max(0.001, float(rms.max()) * 0.03))
            if not len(active):
                raise ValueError(f"页面 {item['id']} 生成了静音，请检查参考音色 {wav_key}")
            start_ms = max(0, int(active[0]) * 10 - 120)
            end_ms = min(round(len(y) * 1000 / rate), (int(active[-1]) + 1) * 10 + 220)
            y = y[round(start_ms * rate / 1000) : round(end_ms * rate / 1000)]

            peak = float(np.max(np.abs(y)))
            if peak > 0:
                y = y / max(1.0, peak / 0.94)
            out_wav = Path(item["out_wav"])
            sf.write(out_wav, y, rate, subtype="PCM_16")
            results.append({"id": item["id"], "wav": str(out_wav)})

    print(json.dumps(results, ensure_ascii=False))


def synthesize_local(
    items: Sequence[Dict[str, object]],
    home: Path,
    temperature: float,
    seed: int,
) -> None:
    model_dir = home / "base"
    for required in (model_dir / "config.json", model_dir / "speech_tokenizer" / "config.json"):
        if not required.is_file():
            raise ValueError(
                f"缺少本机 Qwen3-TTS Base 模型文件：{required}\n"
                f"请先配置 {home}（或通过 --tts-home / COURSEFORGE_TTS_HOME 指定路径）。未发送任何在线请求。"
            )
    config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    if not isinstance(config, dict) or config.get("tts_model_type") != "base":
        raise ValueError(f"本机固定音色需要 Qwen3-TTS Base 模型：{model_dir}")

    voices_root = (home / "voices").resolve()
    worker_items = []
    for item in items:
        voice = str(item["voice"])
        if not PAGE_ID_RE.fullmatch(voice):
            raise ValueError(f"本机音色名无效：{voice!r}")
        wav_ref = (voices_root / f"{voice}.wav").resolve()
        txt_ref = (voices_root / f"{voice}.txt").resolve()
        if (wav_ref.parent != voices_root or txt_ref.parent != voices_root
                or not wav_ref.is_file() or not txt_ref.is_file() or not wav_ref.stat().st_size):
            available = [v["name"] for v in discover_local_voices(home) if v["installed"]]
            hint = "、".join(available) if available else "（当前目录未找到可用音色）"
            raise ValueError(f"找不到本机音色 {voice}（需要 {wav_ref} 与 {txt_ref}）。已安装音色：{hint}")
        ref_text = txt_ref.read_text(encoding="utf-8").strip()
        if not ref_text:
            raise ValueError(f"参考音色逐字稿为空：{txt_ref}")
        worker_items.append(
            {
                "id": item["id"],
                "text": item["text"],
                "wav": str(wav_ref),
                "transcript": ref_text,
                "out_wav": str(item["tmp_wav"]),
                "temperature": temperature,
                "seed": seed,
            }
        )

    venv_python = home / ".venv" / "bin" / "python"
    python_bin = str(venv_python) if venv_python.is_file() else sys.executable
    job = {"model": str(model_dir), "items": worker_items}
    proc = subprocess.run(
        [python_bin, str(Path(__file__).resolve()), "--_local-worker"],
        input=json.dumps(job, ensure_ascii=False),
        capture_output=True,
        encoding="utf-8",
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()[-1000:]
        raise ValueError(detail or f"本机配音进程异常退出（退出码 {proc.returncode}）")


def synthesize_mimo(
    items: Sequence[Dict[str, object]],
    model: str,
    style: str,
    api_base: str,
) -> None:
    api_key = os.environ.get("MIMO_API_KEY", "").strip()
    if not api_key:
        raise ValueError("使用 --engine mimo 需要设置环境变量 MIMO_API_KEY（可在 platform.xiaomimimo.com 获取）")

    endpoint = api_base.rstrip("/") + "/chat/completions"
    for item in items:
        messages = []
        if style.strip():
            messages.append({"role": "user", "content": style.strip()})
        messages.append({"role": "assistant", "content": str(item["text"])})
        payload = {
            "model": model,
            "messages": messages,
            "audio": {
                "format": "wav",
                "voice": str(item["voice"]),
            },
        }
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")[:400]
            raise ValueError(f"小米 MiMo TTS 请求失败（HTTP {exc.code}）：{body}") from exc
        except urllib.error.URLError as exc:
            raise ValueError(f"无法连接小米 MiMo TTS（{exc.reason}）") from exc

        try:
            audio_b64 = data["choices"][0]["message"]["audio"]["data"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ValueError(f"小米 MiMo 返回缺少音频数据：{str(data)[:300]}") from exc
        Path(str(item["tmp_wav"])).write_bytes(base64.b64decode(audio_b64))


def convert_wav_to_mp3(src_wav: Path, dst_mp3: Path) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise ValueError("导出 MP3 需要安装 ffmpeg，或改用默认 --format wav")
    subprocess.run(
        [ffmpeg, "-y", "-v", "error", "-i", str(src_wav), "-c:a", "libmp3lame", "-b:a", "192k", str(dst_mp3)],
        check=True,
    )


def select_pages(story: Dict[str, object], page_ids: Optional[Sequence[str]], all_pages: bool) -> List[Dict[str, object]]:
    pages = story.get("pages")
    if not isinstance(pages, list) or not pages:
        raise ValueError("book.json 缺少有效的 pages 列表")

    if page_ids:
        wanted = set(page_ids)
        selected = [p for p in pages if isinstance(p, dict) and p.get("id") in wanted]
        missing = [pid for pid in page_ids if pid not in {p.get("id") for p in selected}]
        if missing:
            raise ValueError(f"book.json 中找不到指定页 ID：{', '.join(missing)}")
        return selected

    if all_pages:
        return [p for p in pages if isinstance(p, dict)]

    motion_pages = [p for p in pages if isinstance(p, dict) and p.get("motion") is not None]
    if motion_pages:
        return motion_pages
    return [p for p in pages if isinstance(p, dict)]


def narrate_book(args: argparse.Namespace) -> List[Dict[str, object]]:
    book_path = Path(args.book).expanduser().resolve()
    if not book_path.is_file():
        raise ValueError(f"找不到书稿文件：{book_path}")
    story = json.loads(book_path.read_text(encoding="utf-8-sig"))
    if not isinstance(story, dict):
        raise ValueError("book.json 顶层应为对象")

    pages = select_pages(story, args.page, args.all_pages)
    if not pages:
        raise ValueError("没有需要配音的页面")

    out_dir = Path(args.output).expanduser().resolve()
    audio_ext = ".mp3" if args.format == "mp3" else ".wav"
    default_voice = DEFAULT_LOCAL_VOICE if args.engine == "local" else DEFAULT_MIMO_VOICE
    book_voice = story.get("narrationVoice") if isinstance(story.get("narrationVoice"), str) else None

    local_names = {}
    if args.engine == "local" and not args.recordings:
        local_names = voice_lookup(discover_local_voices(tts_home(args.tts_home)))
    seen_ids = set()
    plan: List[Dict[str, object]] = []
    for idx, page in enumerate(pages, start=1):
        pid = page.get("id")
        text = page.get("text")
        if not isinstance(pid, str) or not PAGE_ID_RE.match(pid) or pid in seen_ids:
            raise ValueError(f"第 {idx} 页的 id 必须唯一且可作文件名：{pid!r}")
        if not isinstance(text, str) or not text.strip():
            raise ValueError(f"页面 {pid} 缺少正文 text")
        seen_ids.add(pid)

        page_voice = page.get("narrationVoice") if isinstance(page.get("narrationVoice"), str) else None
        voice = args.voice or page_voice or book_voice or default_voice
        if local_names:
            voice = local_names.get(voice.strip().casefold(), voice)

        audio_out = out_dir / f"{pid}{audio_ext}"
        json_out = out_dir / f"{pid}.json"
        if not args.replace:
            for existing in (audio_out, json_out):
                if existing.exists():
                    raise ValueError(f"输出文件已存在，请换新目录或加 --replace：{existing}")

        plan.append(
            {
                "id": pid,
                "text": text,
                "voice": voice,
                "audio_out": audio_out,
                "json_out": json_out,
            }
        )

    if args.format == "mp3" and not shutil.which("ffmpeg"):
        raise ValueError("导出 MP3 需要安装 ffmpeg，或改用默认 --format wav")

    with tempfile.TemporaryDirectory(prefix="courseforge-narrate-") as tmp:
        tmp_dir = Path(tmp)
        for item in plan:
            item["tmp_wav"] = tmp_dir / f"{item['id']}.wav"

        if getattr(args, "recordings", None) is not None:
            if args.engine != "local" or args.voice:
                raise ValueError("已有录音无需指定合成引擎或音色")
            folder = args.recordings.expanduser().resolve()
            if not folder.is_dir() or folder == out_dir:
                raise ValueError("录音目录须存在，且与输出目录不同")
            for item in plan:
                src = (folder / f"{item['id']}.wav").resolve()
                if src.parent != folder or not src.is_file():
                    raise ValueError(f"缺少录音 {item['id']}.wav")
                try:
                    with wave.open(str(src), "rb") as f:
                        if f.getsampwidth() != 2:
                            raise ValueError(f"{src.name} 需要 16 位 PCM WAV")
                        if len(f.readframes(f.getnframes())) != f.getnframes() * f.getnchannels() * 2:
                            raise ValueError(f"{src.name} 音频数据不完整")
                except (wave.Error, EOFError, OSError) as exc:
                    raise ValueError(f"{src.name} 无法作为 PCM WAV 读取") from exc
                shutil.copyfile(src, item["tmp_wav"])
                item["voice"] = "本地录音"
        elif args.engine == "local":
            synthesize_local(
                plan,
                home=tts_home(args.tts_home),
                temperature=args.temperature,
                seed=args.seed,
            )
        elif args.engine == "mimo":
            synthesize_mimo(
                plan,
                model=args.mimo_model,
                style=args.style,
                api_base=args.mimo_base_url,
            )
        else:
            raise ValueError(f"不支持的配音引擎：{args.engine}")

        # Check the complete batch before writing (or overwriting) any page.
        prepared = []
        for item in plan:
            tmp_wav = Path(str(item["tmp_wav"]))
            duration_ms, regions = detect_wav_regions(tmp_wav.read_bytes())
            if not regions:
                raise ValueError(f"{item['id']} 的配音未检测到有效声音，请检查音源后重试")
            track = build_track(str(item["text"]), duration_ms, regions)
            prepared.append((item, tmp_wav, track))

        out_dir.mkdir(parents=True, exist_ok=True)
        summary: List[Dict[str, object]] = []
        for item, tmp_wav, track in prepared:
            audio_out = Path(str(item["audio_out"]))
            json_out = Path(str(item["json_out"]))
            if args.format == "mp3":
                convert_wav_to_mp3(tmp_wav, audio_out)
            else:
                shutil.copyfile(tmp_wav, audio_out)
            json_out.write_text(json.dumps(track, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

            summary.append(
                {
                    "id": item["id"],
                    "voice": item["voice"],
                    "duration_ms": track["duration"],
                    "words": len(track["words"]),
                    "audio": str(audio_out),
                    "track": str(json_out),
                }
            )
    return summary


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="为绘本或讲解分段生成音频与词级时间轴，默认使用本机离线音色。"
    )
    parser.add_argument("book", nargs="?", help="书稿或含 pages 的旁白稿路径")
    parser.add_argument("--recordings", type=Path, help="使用按段 ID 命名的本地 PCM WAV，按文本和停顿估算字词时刻，跳过语音合成")
    parser.add_argument("output", nargs="?", help="配音输出目录（建议位于作品目录内，如 <作品目录>/配音）")
    parser.add_argument(
        "--engine",
        choices=("local", "mimo"),
        default="local",
        help="配音引擎：local（本机离线 Qwen3-TTS，默认）或 mimo（小米 MiMo-V2.5-TTS 在线 API）",
    )
    parser.add_argument(
        "--voice",
        help=f"音色编号或本机目录中的中文名。本机默认 {DEFAULT_LOCAL_VOICE}；mimo 默认 {DEFAULT_MIMO_VOICE}",
    )
    parser.add_argument("--list-voices", action="store_true", help="列出本机可用音色预设及安装状态")
    parser.add_argument("--page", action="append", help="只为指定页 ID 配音，可重复传入")
    parser.add_argument("--all-pages", action="store_true", help="为全部正文页配音（默认优先为含 motion 的页面配音）")
    parser.add_argument("--format", choices=("wav", "mp3"), default="wav", help="输出音频格式（默认 wav）")
    parser.add_argument("--replace", action="store_true", help="允许覆盖已有同名音频和时间轴文件")
    parser.add_argument("--tts-home", help="本机 Qwen3-TTS 数据目录（默认 ~/.local/share/voice-caption-video）")
    parser.add_argument("--temperature", type=float, default=0.65, help="本机 Qwen3-TTS 采样温度（默认 0.65）")
    parser.add_argument("--seed", type=int, default=42, help="本机 Qwen3-TTS 随机种子（默认 42）")
    parser.add_argument("--mimo-model", default=DEFAULT_MIMO_MODEL, help=f"小米 MiMo 模型名（默认 {DEFAULT_MIMO_MODEL}）")
    parser.add_argument("--style", default=DEFAULT_MIMO_STYLE, help="小米 MiMo 语气/风格导演提示词")
    parser.add_argument("--mimo-base-url", default="https://api.xiaomimimo.com/v1", help="小米 MiMo API Base URL")
    parser.add_argument("--_local-worker", action="store_true", help=argparse.SUPPRESS)
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args._local_worker:
        _run_local_worker()
        return 0

    if args.list_voices:
        home = tts_home(args.tts_home)
        print(f"本机音色目录：{home / 'voices'}")
        for item in discover_local_voices(home):
            status = "已就绪" if item["installed"] else "未安装"
            print(f"  {item['name']:10s} [{status}]  {item['description']}")
        return 0

    if not args.book or not args.output:
        parser.error("请提供 book.json 路径和输出目录，或使用 --list-voices 查看音色")

    summary = narrate_book(args)
    for row in summary:
        print(f"{row['id']}  {row['duration_ms']} ms  {row['words']} words  {row['voice']}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ValueError as exc:
        print(f"配音失败：{exc}", file=sys.stderr)
        raise SystemExit(1)
