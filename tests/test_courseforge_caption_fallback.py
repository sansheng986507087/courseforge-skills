"""Opt-in caption timing when a browser cannot start the embedded recording."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
import wave

from PIL import Image

SKILL = Path(__file__).resolve().parents[1] / "plugins/courseforge-picture-book/skills/courseforge-picture-book"
spec = importlib.util.spec_from_file_location("caption_builder", SKILL / "scripts/build_book.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def make_story(folder, captions="spoken", fallback=True, silent=False):
    """A blank illustration and a constant PCM test signal, never a song or a speech sample."""
    Image.new("RGB", (240, 320), "#c7deea").save(folder / "art.png")
    with wave.open(str(folder / "track.wav"), "wb") as f:
        f.setparams((1, 2, 24000, 0, "NONE", "NONE"))
        f.writeframes((b"\0\0" if silent else b"\x80\x00") * 24000 * 5)
    options = dict(captions=captions, continuous=True)
    if fallback is not None:
        options["fallbackCaptions"] = fallback
    track = dict(text="看云", duration=5000, words=[
        dict(text="看", ms=80, stop=1900), dict(text="云", ms=2600, stop=4600)])
    motion = dict(version=2, audio="track.wav", track=track)
    book = dict(id="story", title="看云", cover="art.png", aspectRatio=.75, playback=options,
                pages=[dict(id=key, title=key, text="看云", alt="浅蓝色", image="art.png", motion=motion)
                       for key in ("sky", "cloud")])
    path = folder / "book.json"
    path.write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
    return builder.read_book(path)


class CaptionOptions(unittest.TestCase):
    def test_only_boolean_and_no_implicit_opt_in(self):
        playback = builder.companion("book_options").playback
        self.assertNotIn("fallbackCaptions", playback({}))
        for mode in ("spoken", "off", "line"):
            for flag in (True, False):
                options = dict(captions=mode, fallbackCaptions=flag)
                self.assertIs(playback(options)["fallbackCaptions"], flag)
        for bad in ("false", "true", None, 0, 1, [], {}):
            with self.assertRaisesRegex(ValueError, "fallbackCaptions"):
                playback(dict(fallbackCaptions=bad))

    def test_export_preserves_silence_and_word_intervals(self):
        with tempfile.TemporaryDirectory() as temp:
            for silent in (False, True):
                motion = make_story(Path(temp), silent=silent)["motion"]
                self.assertTrue(motion["playback"]["fallbackCaptions"])
                for page in motion["pages"]:
                    self.assertIs(page["track"].get("silent", False), silent)
                    self.assertEqual([(w["ms"], w["stop"]) for w in page["track"]["words"]],
                                     [(80, 1900), (2600, 4600)])


@unittest.skipUnless(os.getenv("TEST_COURSEFORGE") == "1", "离线试读需要 Playwright、Chrome 和 WebKit")
class OfflineCaptionFallback(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright

        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.chrome = pw.chromium.launch(channel="chrome")
        cls.addClassCleanup(cls.chrome.close)
        cls.webkit = pw.webkit.launch()
        cls.addClassCleanup(cls.webkit.close)

    def reader(self, browser, width=320, **options):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        folder = Path(temp.name)
        html = folder / "story.html"
        html.write_text(builder.render(make_story(folder, **options)), encoding="utf-8")
        tab = browser.new_page(offline=True, has_touch=width < 600, viewport=dict(width=width, height=744))
        self.addCleanup(tab.close)
        tab.set_default_timeout(6000)
        tab.add_init_script(script="""
            window.forbidPlay = true;
            const original = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function() {
                this.muted = true;
                this.volume = 0;
                if (window.forbidPlay) return Promise.reject(new DOMException('blocked','NotAllowedError'));
                return original.apply(this, arguments);
            };
        """)
        tab.goto(html.as_uri())
        tab.click(".start-series")
        tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read();
          return s.active===1 && s.playing && s.wall && !s.folding && !s.waiting && s.ms>115}""")
        return tab

    def test_opt_in_and_retry_keep_normal_playback(self):
        for browser, width in [(self.chrome, 1280), (self.webkit, 320)]:
            with self.subTest(engine=browser.browser_type.name):
                tab = self.reader(browser, width)
                active = tab.locator(".caption.speaking .live-word:visible")
                self.assertEqual(active.count(), 1)
                self.assertEqual(active.get_attribute("data-word"), "看")
                self.assertEqual(active.evaluate("c => c.tagName"), "CANVAS")
                self.assertEqual(active.inner_text(), "")
                self.assertTrue(active.evaluate("""c=>c.getContext('2d').getImageData(
                    0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)"""))
                sound = tab.locator(".listen-sound")
                self.assertEqual(sound.get_attribute("aria-label"), "重试声音")
                self.assertEqual(sound.get_attribute("title"), "重试声音")
                self.assertLessEqual(sound.bounding_box()["width"], 40)
                self.assertFalse(tab.evaluate("document.documentElement.scrollWidth>innerWidth"))
                tab.evaluate("CourseForgeBookMotion.pause()")
                self.assertEqual(active.count(), 0)
                tab.evaluate("CourseForgeBookMotion.seek(2000,true)")
                tab.wait_for_function("()=>CourseForgeBookMotion.read().ms>2050")
                self.assertEqual(active.count(), 0)
                tab.evaluate("CourseForgeBookMotion.seek(2750,true)")
                active.wait_for()
                self.assertEqual(active.get_attribute("data-word"), "云")
                tab.click(".art-toggle")
                self.assertEqual(active.count(), 0)
                tab.click(".art-toggle")
                self.assertEqual(active.count(), 1)
                tab.evaluate("CourseForgeBookMotion.seek(300,true)")
                if browser is self.chrome:
                    tab.evaluate("window.forbidPlay=false")
                    sound.click()
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read();
                      return !s.wall && !s.waiting && s.playing && s.audioMs>350}""")
                    self.assertEqual(sound.get_attribute("aria-label"), "静音")
                    self.assertEqual(active.evaluate_all("nodes=>nodes.map(n=>n.dataset.word)"), ["看"])
                    sound.click()
                    self.assertEqual(sound.get_attribute("aria-label"), "打开声音")
                    self.assertEqual(active.evaluate_all("nodes=>nodes.map(n=>n.dataset.word)"), ["看"])
                else:
                    sound.click()
                    tab.wait_for_function("()=>CourseForgeBookMotion.read().wall")
                    self.assertEqual(sound.get_attribute("aria-label"), "重试声音")
                    tab.evaluate("CourseForgeBookReader.goTo('cloud')")
                    tab.wait_for_function("()=>CourseForgeBookMotion.read().folding")
                    self.assertEqual(active.count(), 0)
                    tab.wait_for_function("""()=>{const s=CourseForgeBookMotion.read();
                      return !s.folding && s.active===2 && s.ms>120}""")
                    self.assertEqual(active.evaluate_all("nodes=>nodes.map(n=>n.dataset.word)"), ["看"])
                self.assertEqual(tab.evaluate("CourseForgeBookMotion.read().errors"), [])
                tab.close()

    def test_no_fallback_for_legacy_settings_off_or_silence(self):
        for options in [dict(fallback=None), dict(fallback=False), dict(silent=True),
                        dict(captions="off"), dict(captions="line")]:
            with self.subTest(options=options):
                tab = self.reader(self.chrome, **options)
                self.assertEqual(tab.locator(".caption.speaking:visible").count(), 0)
                self.assertEqual(tab.locator(".listen-retry").count(), 0)
                if options.get("silent"):
                    self.assertTrue(tab.is_hidden(".listen-sound"))
                elif options.get("captions") == "line":
                    self.assertTrue(tab.locator(".story-text.phrase:visible").count())
                else:
                    self.assertEqual(tab.locator(".live-word:visible").count(), 0)
                tab.close()


if __name__ == "__main__":
    unittest.main()
