"""Makes the picture each link shows when it's shared: the page itself, with only what can be read in a phone's feed.

A feed shows it about 500 pixels wide, so the menu and the buttons go (nobody can press them there), the words get
bigger, and nothing is cut through the middle. Nothing is drawn that the page doesn't have.

Start the site (npx vite dev --port 5199), then: python3 scripts/previews.py [http://localhost:5199]
Needs playwright and Google Chrome. Run it again whenever the top of a page changes.
"""
import pathlib, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5199"
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "og"
PAGES = {"home": "/", **{p: f"/{p}" for p in ["ask", "first-contribution", "issues"]}}
# A narrower window than the picture makes everything in it bigger.
WIDTH, HEIGHT = 800, 420

ALL = """
.sw, .bar-end, .going, .sr-only, [class^="lp-foot"], vercel-live-feedback { display: none !important; }
.bar-wrap { position: static !important; padding: 0 !important; } .bar.glass { display: flex !important; width: 100% !important; max-width: none !important; height: 52px !important; margin: 0 !important; padding: 0 36px !important; background: none !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
.bar.glass::before, .bar.glass::after { display: none !important; } .bar-brand { font-size: 20px !important; } .bar-brand > :not(svg) { display: inline !important; } .bar-mark { width: 32px !important; height: 32px !important; }
html, body { overflow: hidden !important; }
"""
HOME = """
.doors, .howto, .ask-modes, .win-lights, .ask-try, .ask-reply, .ask-src, .ask-row, .spine, .lp-hero .lp-lede { display: none !important; }
.lp-hero { padding: 10px 36px 0 !important; } .hero-head { display: block !important; } .lp-hero .lp-h1 { font-size: 50px !important; line-height: 1.06 !important; }
.ask { margin-top: 20px !important; } .ask-out { height: 190px !important; min-height: 0 !important; overflow: hidden !important; grid-template-columns: 0.9fr 1.1fr !important; } .ask-say { padding: 18px 20px !important; } .ask-a { font-size: 17px !important; line-height: 1.38 !important; }
.ask-file ol { margin-top: 0 !important; font-size: 13px !important; } .ask-file li:not([data-hit]):nth-child(-n+3) { display: none !important; } .ask-file figcaption { font-size: 14px !important; }
"""

# Three pages have a drawing of their own, so they get a picture: their headline, what it means, and the drawing.
REST = """
.pg-in > :not(header), .pg > :not(.bar-wrap, main, style) { display: none !important; }
.pg-in { padding: 0 36px !important; max-width: none !important; } .pg-in > header { display: block !important; padding: 0 !important; margin: 0 !important; height: 346px !important; }
.pg-in > header > div { max-width: none !important; height: 146px !important; }
.pg-in > header h1 { font-size: 44px !important; line-height: 1.06 !important; letter-spacing: -0.04em !important; } .pg-in > header p { max-width: 36em !important; margin-top: 4px !important; font-size: 17px !important; line-height: 1.4 !important; }
.pg-in > header form, .pg-in > header button { display: none !important; } .pg-in > header .pg-count { display: block !important; width: 100% !important; height: 210px !important; margin: 0 !important; }
"""

OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for name, path in PAGES.items():
        page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1200 / WIDTH, reduced_motion="reduce")
        page.goto(BASE + path, wait_until="load")
        page.add_style_tag(content=ALL + (HOME if name == "home" else REST))
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(3000)
        page.screenshot(path=str(OUT / f"{name}.jpg"), type="jpeg", quality=90, clip={"x": 0, "y": 0, "width": WIDTH, "height": HEIGHT})
        page.close()
    browser.close()
