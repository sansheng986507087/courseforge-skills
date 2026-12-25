"""Bundle the browser authoring tool and its existing offline runtime in one HTML file."""

import argparse
from pathlib import Path
import re


ASSETS = Path(__file__).resolve().parents[1] / "assets"


def bundle():
    root = ASSETS / "actor"
    page = (root / "index.html").read_text(encoding="utf-8")

    def inline(match):
        script = (root / match[1]).resolve()
        if not script.is_relative_to(ASSETS) or script.suffix != ".js":
            raise ValueError("只能打包工具自带的脚本")
        body = script.read_text(encoding="utf-8")
        if "</script" in body.lower():
            raise ValueError(f"脚本中有结束标签 {script.name}")
        if script.name == "three.min.js":
            body = "/*\n" + (script.parent / "THREE-LICENSE.txt").read_text(encoding="utf-8") + "*/\n" + body
        return "<script>\n" + body + "\n</script>"

    result = re.sub(r'<script src="([^"]+)"></script>', inline, page)
    if "script src=" in result or "Copyright © 2010-2025 three.js authors" not in result:
        raise ValueError("未完整打包离线组件及许可")
    return result.replace("script-src 'self' 'unsafe-inline'", "script-src 'unsafe-inline'")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="可独立分享的新 HTML 文件")
    target = parser.parse_args().output
    if target.suffix.lower() != ".html":
        parser.error("输出文件须以 .html 结尾")
    content = bundle()
    target.parent.mkdir(exist_ok=True, parents=True)
    with target.open("x", encoding="utf-8", newline="\n") as out:
        out.write(content)
