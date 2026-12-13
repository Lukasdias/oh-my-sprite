"""Optional end-to-end check using installed Chrome and Playwright."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


from PIL import Image
from playwright.sync_api import sync_playwright


def main():
    with TemporaryDirectory() as folder, sync_playwright() as playwright:
        env = dict(os.environ, OMS_DATA=folder, OMS_NO_BROWSER="1")
        server = subprocess.Popen([sys.executable, "-m", "apps.api"], env=env,
                                  stdout=subprocess.PIPE, text=True)
        try:
            url = server.stdout.readline().split()[-1]
            browser = playwright.chromium.launch(channel="chrome")
            page = browser.new_page(viewport={"width":1360,"height":880})
            page.set_default_timeout(8000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(url.replace("/#", "/convert#"))
            page.wait_for_selector("#history:not(:empty)")
            page.click("#sample")
            page.click("summary")
            page.click("#pin")
            assert page.inner_text("#sourceLabel") == "Concept"
            page.click("#pin")
            page.click("summary")
            page.click("#convert")
            page.wait_for_selector("#history button")
            page.fill("[name=width]", "48")
            page.click("#convert")
            page.wait_for_selector("#history button:nth-child(2)")
            page.reload()
            page.click("#history button:nth-child(2)")
            page.wait_for_selector("#save:enabled")
            assert page.input_value("[name=width]") == "64"
            for bg in ("light", ""):
                page.select_option("#bg",bg)
                for zoom in ("1","8"):
                    page.select_option("#zoom",zoom)
                    assert page.locator("#output").bounding_box()["width"] == 64 * int(zoom)
            page.select_option("#zoom","0")
            page.select_option("#bg","checks")
            if os.getenv("OMS_SCREENSHOT"):
                page.screenshot(path=os.environ["OMS_SCREENSHOT"])
            with page.expect_download() as download:
                page.click("#save")
            with Image.open(download.value.path()) as image:
                assert image.size == (64,96) and image.format == "PNG"
            page.set_viewport_size({"width":390,"height":844})
            assert page.locator("body").bounding_box()["width"] <= 390
            assert not errors, errors
            browser.close()
            print("Browser smoke passed")
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__ == "__main__":
    main()
