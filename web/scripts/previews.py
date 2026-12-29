"""Takes the picture each link shows when it's shared: the page itself, as a visitor first sees it.

Start the site (npx vite dev --port 5199), then: python3 scripts/previews.py [http://localhost:5199]
Needs playwright and Google Chrome. Run it again whenever the top of a page changes.
"""
import pathlib, sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5199"
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "og"
PAGES = {"home": "/", **{p: f"/{p}" for p in ["ask", "check", "first-contribution", "git", "issues", "practice", "review", "trail"]}}

OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for name, path in PAGES.items():
        # A narrower window than the picture, so words are still readable in a phone's feed.
        page = browser.new_page(viewport={"width": 1040, "height": 546}, device_scale_factor=1200 / 1040, reduced_motion="reduce")
        page.goto(BASE + path, wait_until="load")
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(3000)
        page.screenshot(path=str(OUT / f"{name}.jpg"), type="jpeg", quality=88)
        page.close()
    browser.close()
