"""Package the optional browser-only authoring workspace, without a sample lesson."""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re

from build import ASSETS, page

ROOT = ASSETS / "studio"
BRIEF = ASSETS.parent / "references" / "stage.md"


def package():
    player = page("@@TITLE@@", "@@DATA@@", True)
    player_hash = re.search(r"script-src 'sha256-([^']+)'", player)[1]
    payload = json.dumps({"template": player, "guide": BRIEF.read_text(encoding="utf-8")},
                         separators=(",", ":"), ensure_ascii=False).replace("<", "\\u003c")
    script = "\n".join((ROOT / name).read_text(encoding="utf-8")
                       for name in ("validate.js", "studio.js"))
    digest = base64.b64encode(sha256(script.encode()).digest()).decode("ascii")
    return (ROOT / "index.html").read_text(encoding="utf-8").format(
        digest=digest, player_hash=player_hash, script=script, payload=payload,
        css=(ROOT / "style.css").read_text(encoding="utf-8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="打包可离线使用的精细 3D 制作台")
    parser.add_argument("target", type=Path, metavar="studio.html")
    args = parser.parse_args()
    if args.target.suffix.lower() != ".html":
        parser.error("请指定新的 HTML 文件")
    result = package().encode("utf-8")
    try:
        with args.target.open("xb") as out:
            out.write(result)
    except FileExistsError:
        parser.error("请使用尚未存在的文件名")
    print(args.target)
