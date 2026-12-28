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
    """The second bug, played through: a wrong guess, a hint, the right line, the real fix."""
    page.set_viewport_size({"width": 1180, "height": 1100})
    page.goto(f"{URL}/practice?bug=pytest-14492")
    page.wait_for_selector("button.ln")
    page.wait_for_timeout(1500)
    frames = []

    def keep(seconds):
        page.wait_for_timeout(700)
        frames.append((page.locator(".prac-win").screenshot(), seconds))

    keep(2.6)
    page.click("button.ln[aria-label^='Line 126']")
    keep(3.4)
    page.click("text=Give me a hint")
    keep(3.4)
    page.hover("button.ln[aria-label^='Line 124']")
    keep(1.0)
    page.click("button.ln[aria-label^='Line 124']")
    page.mouse.move(5, 5)
    keep(6.5)
    # The window grows as you go, so every frame gets the tallest one's height.
    pics = [Image.open(io.BytesIO(png)).convert("RGB") for png, _ in frames]
    w, h = 1400, max(round(i.height * 1400 / i.width) for i in pics)
    still = []
    for i in pics:
        i = i.resize((w, round(i.height * w / i.width)), Image.LANCZOS)
        full = Image.new("RGB", (w, h), "black")
        full.paste(i, (0, 0))
        still.append(full)
    # One palette for all of them. Small bright things (the window's three dots) need asking for by name, or black wins every slot.
    swatch = Image.new("RGB", (w, h * 2 + 90), "black")
    swatch.paste(still[-1], (0, 0))
    swatch.paste(still[1], (0, h))
    for n, colour in enumerate(("#ff5f57", "#febc2e", "#28c840")):
        swatch.paste(colour, (0, h * 2 + n * 30, w, h * 2 + n * 30 + 30))
    palette = swatch.quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    still = [i.quantize(palette=palette, dither=Image.Dither.NONE) for i in still]
    out = HERE / "practice.gif"
    still[0].save(out, save_all=True, append_images=still[1:], duration=[int(s * 1000) for _, s in frames], loop=0, optimize=False)
    print("practice.gif", (w, h), out.stat().st_size // 1024, "KB")


def check(page):
    """An answer an AI wrote about Ollama from memory, marked against the repo. Only the answer, not the form."""
    page.set_viewport_size({"width": 990, "height": 1500})  # one column, so the answer gets the full width
    page.goto(f"{URL}/check")
    page.wait_for_selector(".sheet mark")
    page.wait_for_timeout(3000)
    save(page.locator(".sheet").screenshot(), "check.jpg")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for shot in sys.argv[1:] or ("home", "practice", "check"):
        page = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark", device_scale_factor=2)
        globals()[shot](page)
        page.close()
    b.close()
