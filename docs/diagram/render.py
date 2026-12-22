"""Render how-it-fits.html to how-it-fits.png and how-it-fits-dark.png. Needs Playwright and Chrome.

    python3 docs/diagram/render.py
"""
import asyncio, pathlib
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).resolve().parent

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--allow-file-access-from-files"])
        for query, name in (("", "how-it-fits.png"), ("?dark", "how-it-fits-dark.png")):
            pg = await b.new_page(viewport={"width": 2400, "height": 1180}, device_scale_factor=1)
            await pg.goto((HERE / "how-it-fits.html").as_uri() + query)
            await pg.evaluate("document.fonts.ready")
            await pg.wait_for_timeout(600)
            await pg.locator("#diagram").screenshot(path=str(HERE / name))
        await b.close()

asyncio.run(main())
