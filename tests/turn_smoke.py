"""Run against a local demo folder with concept.png, master.png and sheet.png."""
import os
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright
from PIL import Image


def main():
    output = Path(os.environ.get("OMS_PREVIEW","outputs"))
    output.mkdir(exist_ok=True)
    server = subprocess.Popen([sys.executable,"-m","apps.api"],stdout=subprocess.PIPE,
                              text=True,env=dict(os.environ,OMS_NO_BROWSER="1",OPENAI_API_KEY=""))
    try:
        url = server.stdout.readline().split()[-1]
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            page = browser.new_page(viewport={"width":1360,"height":1000})
            page.set_default_timeout(8000)
            errors=[]
            page.on("pageerror",lambda exc:errors.append(str(exc)))
            page.goto(url)
            page.click("#demo")
            page.wait_for_selector("#sheet:enabled")
            assert page.locator("#strip button").count()==8
            page.screenshot(path=output/"studio-360.png")
            page.click("#play")
            page.get_by_text("Front right",exact=True).wait_for()
            page.click("#play")
            page.click("#strip button:first-child")
            for action,name in [("png","master.png"),("sheet","turntable.png")]:
                with page.expect_download() as d:
                    page.click("#"+action)
                d.value.save_as(output/name)
            with Image.open(output/"turntable.png") as sheet, Image.open(output/"master.png") as front:
                assert sheet.size==(512,96)
                assert sheet.crop((0,0,64,96)).tobytes()==front.tobytes()
                frames=[sheet.crop((64*i,0,64*i+64,96)) for i in range(8)]
                assert len({im.tobytes() for im in frames})==8
                print([im.getbbox() for im in frames])
            page.select_option("#mode","one")
            assert page.is_disabled("#sheet")
            page.click("#reset")
            with page.expect_file_chooser() as picker:
                page.click("#upload")
            picker.value.set_files("data/demo/master.png")
            page.click("#approve")
            page.wait_for_selector("#png:enabled")
            assert not errors,errors
            browser.close()
            print("Turntable passed")
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__=="__main__":
    main()
