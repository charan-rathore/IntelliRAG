"""Takes every screen in the README from the running app, so none can go stale.

    cd web && npm run dev          # in one terminal
    python3 docs/images/readme/shoot.py [home|practice|check]   # needs Playwright, Chrome, Pillow
"""
import io, pathlib, sys
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
URL = "http://127.0.0.1:8080"


def save(png, name):
    im = Image.open(io.BytesIO(png)).convert("RGB")
    im = im.resize((1800, round(im.height * 1800 / im.width)), Image.LANCZOS)
    im.save(HERE / name, quality=88)
    print(name, im.size, (HERE / name).stat().st_size // 1024, "KB")


def home(page):
    """A question typed the way people type, and the line that answers it."""
    page.goto(URL)
    page.wait_for_selector(".ask")
    page.wait_for_timeout(2500)
    page.fill("#ask-q", "hey, how do I cancel a task? thanks!")
    page.click(".ask-go")
    page.wait_for_timeout(4000)
    save(page.screenshot(), "home.jpg")


def practice(page):
    """The second bug, after one wrong guess and one hint."""
    page.goto(f"{URL}/practice?bug=pytest-14492")
    page.wait_for_selector("button.ln")
    page.click("button.ln[aria-label^='Line 126']")
    page.click("text=Give me a hint")
    page.wait_for_timeout(600)
    save(page.screenshot(clip={"x": 60, "y": 84, "width": 1320, "height": 800}), "practice.jpg")


def check(page):
    """An answer an AI wrote about Ollama from memory, marked against the repo."""
    page.goto(f"{URL}/check")
    page.wait_for_selector("textarea")
    page.wait_for_timeout(3000)
    save(page.screenshot(), "check.jpg")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for shot in sys.argv[1:] or ("home", "practice", "check"):
        page = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark", device_scale_factor=2)
        globals()[shot](page)
        page.close()
    b.close()
