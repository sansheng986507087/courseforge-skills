"""在隔离的浏览器配置中断网试练 HTML。需要 Playwright 与对应浏览器。"""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def layout(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "页面横向溢出"
    assert page.locator("button:visible").evaluate_all(
        "bs => bs.every(b => b.offsetHeight >= 43)"
    ), "点击区域过矮"


def touch_swipe(session, card, right):
    box = card.bounding_box()
    x = box["x"] + box["width"] * (0.24 if right else 0.76)
    y = box["y"] + 40
    dx = box["width"] * (0.52 if right else -0.52)
    for event, distance in (("touchStart", 0), ("touchMove", 0.35), ("touchMove", 1)):
        session.send("Input.dispatchTouchEvent", {
            "type": event, "touchPoints": [{"x": x + distance * dx, "y": y}]
        })
    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


def answer(page, card, known, touch):
    if card.get("options"):
        correct = card["correctOption"]
        selected = correct if known else (correct + 1) % len(card["options"])
        page.locator(f"#study-option-{selected}").click()
        feedback = "答对了" if known else "答错了，已加入待复习"
        expect(page.get_by_role("status").filter(has_text=feedback)).to_be_visible()
    elif card["type"] == "cloze":
        page.locator("#study-fill").fill(card["answer"] if known else card["answer"] + "×")
        page.locator("#study-fill").press("Enter")
    else:
        flip = page.get_by_role("button", name="翻开答案")
        if touch:
            flip.tap()
        else:
            flip.focus()
            page.keyboard.press("Enter")
    expect(page.locator("#study-answer")).to_contain_text(card["answer"])


def run(browser, path, size, mobile, touch, chromium, dark):
    w, h = size
    context = browser.new_context(viewport={"width": w, "height": h}, offline=True,
                                  is_mobile=mobile, has_touch=touch, reduced_motion="reduce",
                                  color_scheme="dark" if dark else "light")
    try:
        page = context.new_page()
        errors, external = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        page.set_default_timeout(7000)
        page.goto(path.as_uri())
        deck = json.loads(page.locator("#deck-data").text_content())
        expect(page.locator("#study-home-title")).to_have_text(deck["title"])
        layout(page)
        page.locator("#study-start").click()
        first = deck["cards"][0]
        answer(page, first, False, touch)
        if first["type"] == "flip":
            page.locator("#study-again").click()
        # An incorrect graded answer is due even if the learner leaves before marking.
        page.reload()
        expect(page.locator("#study-due-count")).to_have_text("1 张")
        page.locator("#study-reset").click()
        page.locator("#study-start").click()
        session = context.new_cdp_session(page) if touch and chromium else None
        for offset in range(0, len(deck["cards"]), 10):
            cards = deck["cards"][offset:offset + 10]
            if len(cards) > 1:
                page.get_by_role("button", name="下一张").click()
                expect(page.locator("#study-prompt")).to_have_text(cards[1]["prompt"])
                page.get_by_role("button", name="上一张").click()
            review_count = 0
            for index, card in enumerate(cards):
                expect(page.locator("#study-prompt")).to_have_text(card["prompt"])
                layout(page)
                known = index % 2 == 1
                answer(page, card, known, touch)
                layout(page)
                if session and index < 2:
                    page.locator(".study-card").scroll_into_view_if_needed()
                    touch_swipe(session, page.locator(".study-card"), right=known)
                elif not known and (card.get("options") or card["type"] == "cloze"):
                    page.get_by_role("button", name="继续", exact=True).click()
                else:
                    page.locator("#study-known" if known else "#study-again").click()
                review_count += int(not known)
            expect(page.locator("#study-home-title")).to_have_text("本轮结束")
            expect(page.locator("#study-summary")).to_contain_text(f"需复习 {review_count} 张")
            page.locator("#study-review").click()
            for card in cards[::2]:
                expect(page.locator("#study-prompt")).to_have_text(card["prompt"])
                answer(page, card, True, touch)
                page.locator("#study-known").click()
            expect(page.locator("#study-summary")).to_contain_text("需复习 0 张")
            page.reload()
            remaining = len(deck["cards"]) - offset - len(cards)
            expect(page.locator("#study-due-count")).to_have_text("0 张")
            expect(page.locator("#study-fresh-count")).to_have_text(f"{remaining} 张")
            if remaining:
                page.locator("#study-start").click()
        expect(page.get_by_role("button", name="自由练习")).to_be_visible()
        page.locator("#study-reset").click()
        expect(page.locator("#study-fresh-count")).to_have_text(f"{len(deck['cards'])} 张")
        assert not errors and not external, (errors, external)
        print(f"{browser.browser_type.name} {w}x{h} · 全部 {len(deck['cards'])} 张及本轮错卡复练通过", flush=True)
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--channel", help="系统浏览器，例如 chrome 或 msedge；默认 Playwright Chromium")
    parser.add_argument("--webkit", action="store_true", help="额外运行 WebKit 的手机与平板视口")
    args = parser.parse_args()
    path = args.html.resolve(strict=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel)
        for size, mobile, touch in (((360, 640), True, True), ((844, 390), True, True),
                                    ((768, 1024), True, True), ((1366, 768), False, False)):
            run(browser, path, size, mobile, touch, True, dark=size[0] == 768)
        browser.close()
        if args.webkit:
            browser = pw.webkit.launch()
            for size in ((390, 844), (1024, 768)):
                run(browser, path, size, True, True, False, dark=size[0] == 390)
            browser.close()


if __name__ == "__main__":
    main()
