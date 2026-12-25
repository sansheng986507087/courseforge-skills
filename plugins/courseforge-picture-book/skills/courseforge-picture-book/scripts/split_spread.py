"""把一幅跨页全景插画裁成左右两页，保证两页画面在书脊处严丝合缝。"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageOps


def split(source: Path, left: Path, right: Path, replace: bool = False) -> tuple:
    source, left, right = source.resolve(), left.resolve(), right.resolve()
    if len({source, left, right}) != 3:
        raise ValueError("左右页输出需要是两个不同的新文件，且不能覆盖原图")
    for out in (left, right):
        if out.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
            raise ValueError(f"只支持输出 PNG、JPEG、WebP：{out.name}")
        if out.exists() and not replace:
            raise ValueError(f"{out} 已存在，请换新文件名或指定 --replace")
    with Image.open(source) as raw:
        image = ImageOps.exif_transpose(raw)
        image.load()
        width, height = image.size
        if width < 2 or width / height < 1:
            raise ValueError("跨页全景应为横幅，宽度为单页的两倍")
        half = width // 2
        halves = (image.crop((0, 0, half, height)), image.crop((width - half, 0, width, height)))
        for out, part in zip((left, right), halves):
            out.parent.mkdir(parents=True, exist_ok=True)
            if out.suffix.lower() in (".jpg", ".jpeg") and part.mode not in ("RGB", "L"):
                part = part.convert("RGB")
            part.save(out, quality=95) if out.suffix.lower() != ".png" else part.save(out)
    return half, height


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="跨页全景插画（宽度为单页的两倍）")
    parser.add_argument("left", type=Path, help="左页输出路径")
    parser.add_argument("right", type=Path, help="右页输出路径")
    parser.add_argument("--replace", action="store_true", help="允许覆盖已有的左右页文件")
    args = parser.parse_args()
    width, height = split(args.source, args.left, args.right, args.replace)
    print(f"{args.left.resolve()}\n{args.right.resolve()}\n单页 {width}×{height}")


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))
