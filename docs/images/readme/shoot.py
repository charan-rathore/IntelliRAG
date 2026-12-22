"""Takes every UI image in the README from the running app, so none can go stale.

    cd web && npm run dev          # in one terminal
    python3 docs/images/readme/shoot.py [film|stills|lab]   # needs Playwright, Chrome, Pillow

The film steps the page's own clock 1/12 s at a time (Chrome's virtual time) and
photographs each step, so it is the real page at an even pace on any machine.
"""
import base64, io, pathlib, sys, tempfile
from PIL import Image
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
URL = "http://127.0.0.1:8080"
GPU = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
want = set(sys.argv[1:]) or {"film", "stills", "lab"}
FPS = 12


def save(png, name, width=None, quality=88):
    im = Image.open(io.BytesIO(png)).convert("RGB")
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(HERE / name, quality=quality)
    print(name, im.size, (HERE / name).stat().st_size // 1024, "KB")


def film(b):
    page = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    page.goto(URL)
    page.wait_for_selector('.ps')
    page.evaluate("document.fonts.ready")
    cdp = page.context.new_cdp_session(page)
    expired = []
    cdp.on("Emulation.virtualTimeBudgetExpired", lambda _: expired.append(1))
    js = lambda e: cdp.send("Runtime.evaluate", {"expression": e, "returnByValue": True})["result"].get("value")

    def step(ms):
        n = len(expired)
        cdp.send("Emulation.setVirtualTimePolicy", {"policy": "advance", "budget": ms})
        while len(expired) == n:
            js("1")

    state = lambda: js('document.querySelector(".ps").dataset.stage+" "+document.querySelector("#hx-q").placeholder')
    with tempfile.TemporaryDirectory() as tmp:
        # The cat, then the parking space it can't answer: from an empty box to the next empty box.
        while not js('document.querySelector("#hx-q").placeholder === "Can I have a cat?" && document.querySelector(".ps").dataset.stage === "idle"'):
            step(50)
        i, seen = 0, set()
        while i < FPS * 30:
            now = state()
            if len(seen) > 3 and now.startswith("idle") and "Can I have a cat" in now:
                break
            seen.add(now)
            shot = cdp.send("Page.captureScreenshot", {"format": "png"})["data"]
            pathlib.Path(tmp, f"{i:04}.png").write_bytes(base64.b64decode(shot))
            i += 1
            step(round(1000 / FPS))
        print(i, "frames")
        out = HERE / "landing-dark.webp"
        # Pillow, not ffmpeg: its encoder skipped slow frames and blocked up the dark.
        frames = [Image.open(f).convert("RGB").resize((960, 600), Image.LANCZOS) for f in sorted(pathlib.Path(tmp).glob("*.png"))]
        frames[0].save(out, save_all=True, append_images=frames[1:], duration=round(1000 / FPS), loop=0, quality=66, method=4)
        print(out.name, out.stat().st_size // 1024, "KB")
    page.close()


def stills(b):
    for theme in ("dark", "light"):
        page = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme=theme, device_scale_factor=2)
        page.goto(URL)
        page.wait_for_selector(".ps[data-stage=reading]", timeout=90000)
        page.wait_for_selector(".ps[data-stage=found]")
        page.wait_for_timeout(2400)
        save(page.screenshot(), f"landing-{theme}.jpg", 2000)
        page.evaluate("document.querySelector('details.pr').open = true")
        for sel, name in ((".bx", "cards"), ("#run", "run"), (".pf", "results"), ("#code", "code"), ("#issue", "issue"), ("#evals", "evals")):
            part = page.locator(sel)
            part.scroll_into_view_if_needed()
            page.add_style_tag(content=".lp-nav-wrap { visibility: hidden }")
            page.wait_for_timeout(2500)
            save(part.screenshot(), f"{name}-{theme}.jpg", 1800)
        page.close()


def lab(b):
    def ask(page, q):
        page.goto(f"{URL}/lab")
        box = page.locator("textarea, input[type=text]").first
        box.wait_for()
        page.wait_for_timeout(2500)
        box.fill(q)
        box.press("Enter")
        page.wait_for_timeout(7000)
    for theme in ("dark", "light"):
        page = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme=theme, device_scale_factor=2)
        ask(page, "Does onIdle wait for tasks that are already running?")
        save(page.screenshot(), f"lab-{theme}.jpg", 2000)
        page.close()
    page = b.new_page(viewport={"width": 390, "height": 760}, color_scheme="dark", device_scale_factor=2)
    ask(page, "How many times does p-queue retry a failed task by default?")
    save(page.screenshot(), "refusal-phone.jpg", 780)
    page.close()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=GPU)
    for name in ("film", "stills", "lab"):
        if name in want:
            globals()[name](b)
    b.close()
