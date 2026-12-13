"""Browser check for sprite editing and animation playback. Synthetic art, paid routes intercepted."""
import io
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("OMS_PREVIEW", "outputs"))
OUT.mkdir(parents=True, exist_ok=True)


def png(image):
    b = io.BytesIO()
    image.save(b, "PNG")
    return b.getvalue()


def sprite(w=64, h=96):
    s = w // 64
    im = Image.new("RGBA", (w, h))
    im.paste((240, 140, 40, 255), (10 * s, 4 * s, 54 * s, 92 * s))
    im.paste((30, 30, 80, 255), (14 * s, 14 * s, 23 * s, 24 * s))
    im.paste((250, 230, 200, 255), (30 * s, 40 * s, 44 * s, 60 * s))
    return im


def api(url, path, data=None, files=None):
    if files:
        boundary = "----oms"
        body = b""
        for name, content in files.items():
            body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; "
                     f"filename=\"{name}.png\"\r\nContent-Type: image/png\r\n\r\n").encode() + content + b"\r\n"
        body += f"--{boundary}--\r\n".encode()
        req = urllib.request.Request(url + path, body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
    else:
        req = urllib.request.Request(url + path, data)
    with urllib.request.urlopen(req) as r:
        raw = r.read()
        return json.loads(raw) if r.headers["Content-Type"].startswith("application/json") else raw


def main():
    with TemporaryDirectory() as tmp:
        env = dict(os.environ, OMS_NO_BROWSER="1", OMS_DATA=tmp, OMS_IMAGE_PROVIDER="openai",
                   OPENAI_API_KEY="test-not-a-key", GEMINI_API_KEY="")
        server = subprocess.Popen([sys.executable, "-m", "apps.api"], cwd=ROOT, stdout=subprocess.PIPE,
                                  text=True, env=env)
        url = server.stdout.readline().split()[-1].rstrip("/")
        try:
            run(url, Path(tmp))
        finally:
            server.terminate()
            server.wait(timeout=10)


def run(url, tmp):
    art = sprite()
    master = api(url, "/v1/turn/save", files={"concept": png(art), "drawing": png(art)})
    print("master", master["id"][:6], master["width"], master["height"])
    paid = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(8000)
        page.add_init_script("localStorage.setItem('studio-language','en')")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        for pattern in ("**/v1/sprites/*/enhance*", "**/v1/animations/generate*", "**/v1/turn/generate*"):
            page.route(pattern, lambda r: paid.append(r))
        click = lambda name: page.get_by_role("button", name=name, exact=True).click()
        try:
            page.goto(url + "/")
            expect(page.locator(".art img")).to_be_visible()
            # Ctrl+wheel zooms the canvas, never the page.
            page.evaluate("""() => { window.__blocked = 0; addEventListener('wheel',
                e => { if (e.ctrlKey && e.defaultPrevented) window.__blocked++ }) }""")
            stage = page.locator(".stage").bounding_box()
            page.mouse.move(stage["x"] + stage["width"] / 2, stage["y"] + stage["height"] / 2)
            before = page.locator(".status span").inner_text()
            page.keyboard.down("Control")
            page.mouse.wheel(0, -120)
            page.keyboard.up("Control")
            expect(page.locator(".status span")).not_to_have_text(before)
            page.get_by_role("button", name="Fit to screen").click()
            page.get_by_role("button", name="Pixel editor").click()
            canvas = page.locator(".pe-board canvas")
            expect(canvas).to_be_visible()
            zoom = page.locator(".pe-zoom span")
            before = int(zoom.inner_text().rstrip("%"))
            page.mouse.move(*[v + 20 for v in (canvas.bounding_box()["x"], canvas.bounding_box()["y"])])
            page.keyboard.down("Control")
            page.mouse.wheel(0, -120)
            expect(zoom).to_have_text(f"{before + 100}%")
            page.mouse.wheel(0, 120)
            page.mouse.wheel(0, 120)
            page.keyboard.up("Control")
            expect(zoom).to_have_text(f"{before - 100}%")
            assert page.evaluate("window.__blocked") == 4, page.evaluate("window.__blocked")
            assert page.evaluate("visualViewport.scale") == 1
            page.keyboard.press("0")
            save = page.get_by_role("button", name="Save as new version")
            expect(save).to_be_disabled()
            box = canvas.bounding_box()
            px = box["width"] / 64
            at = lambda x, y: (box["x"] + (x + 0.5) * px, box["y"] + (y + 0.5) * px)
            # Pick the cream colour, then paint a stroke on transparent pixels.
            page.keyboard.press("i")
            expect(page.get_by_role("button", name="Eyedropper (I) · or hold Alt")).to_have_attribute("aria-pressed", "true")
            page.mouse.click(*at(35, 50))
            page.keyboard.press("b")
            page.mouse.move(*at(2, 2))
            page.mouse.down()
            page.mouse.move(*at(6, 2), steps=4)
            page.mouse.up()
            page.keyboard.press("s")
            page.mouse.move(*at(2, 2))
            page.mouse.down()
            page.mouse.move(*at(6, 2))
            page.mouse.up()
            expect(page.locator(".pe-selection")).to_be_visible()
            page.keyboard.press("ArrowDown")
            assert canvas.evaluate("c=>c.getContext('2d').getImageData(2,3,1,1).data[3]") == 255
            page.keyboard.press("Control+z")
            page.keyboard.press("Escape")
            page.keyboard.press("b")
            expect(save).to_be_enabled()
            page.keyboard.press("Control+z")
            expect(save).to_be_disabled()
            page.keyboard.press("Control+Shift+z")
            expect(save).to_be_enabled()
            # Mirror draws on both sides of the vertical axis.
            page.keyboard.press("m")
            page.mouse.click(*at(3, 94))
            # Fill the navy eye with the cream colour.
            page.keyboard.press("g")
            page.mouse.click(*at(16, 16))
            expect(page.locator(".pe-count")).to_contain_text("2 / 32 colors")
            page.wait_for_timeout(300)
            page.screenshot(path=OUT / "pixel-editor.png")
            # Reopening the same version must recover the exact edited pixels.
            before_reload = canvas.evaluate("c => c.toDataURL()")
            page.reload()
            page.get_by_role("button", name="Pixel editor").click()
            expect(save).to_be_enabled()
            assert canvas.evaluate("c => c.toDataURL()") == before_reload
            click("Save swatch")
            expect(page.get_by_role("button", name="Remove swatch")).to_be_visible()
            click("Duplicate layer")
            click("Flip layer horizontally")
            assert canvas.evaluate("c => c.toDataURL()") != before_reload
            click("Hide layer")
            assert canvas.evaluate("c => c.toDataURL()") == before_reload
            page.keyboard.press("Control+z")
            expect(page.get_by_role("button", name="Hide layer", exact=True)).to_be_visible()
            page.keyboard.press("Control+Shift+z")
            expect(page.get_by_role("button", name="Show layer", exact=True)).to_be_visible()
            save.click()
            expect(page.locator(".pe-board")).to_have_count(0)
            history = api(url, "/v1/versions")
            edited = history[0]
            assert edited["parent_id"] == master["id"] and edited["edit"] == "pixels", edited
            im = Image.open(io.BytesIO(api(url, "/v1/images/" + edited["id"]))).convert("RGBA")
            cream = (250, 230, 200, 255)
            assert [im.getpixel((x, 2)) for x in range(2, 7)] == [cream] * 5
            assert im.getpixel((3, 94)) == cream and im.getpixel((60, 94)) == cream
            assert im.getpixel((16, 16)) == cream and im.getpixel((14, 14)) == cream
            assert im.getpixel((1, 2))[3] == 0
            click("Pixel editor")
            expect(page.get_by_label("Active layer").locator("option")).to_have_count(2)
            assert canvas.evaluate("c => c.toDataURL()") == before_reload
            expect(save).to_be_disabled()
            click("Cancel")
            print("pixel edit saved", edited["id"][:6])

            # Free 2x doubling goes through review; rejecting saves nothing.
            click("Double pixels · free")
            expect(page.locator(".review figure")).to_have_count(2)
            expect(page.locator(".review figcaption").nth(1)).to_contain_text("128 × 192")
            click("Reject")
            expect(page.locator(".review")).to_have_count(0)
            assert len(api(url, "/v1/versions")) == 2

            # AI effect with higher density: request held, then fulfilled with a fake candidate.
            click("Fire")
            page.get_by_role("button", name="128 × 192").click()
            page.get_by_text("Instructions sent to the image service").first.click()
            expect(page.locator(".instructions pre").first).to_contain_text("LOCKED")
            expect(page.locator(".instructions pre").first).to_contain_text("128x192")
            click("Generate preview")
            click("Confirm and generate")
            expect(page.locator(".veil")).to_contain_text("Applying effect")
            expect(page.locator(".enhance button[aria-busy=true]")).to_be_disabled()
            page.wait_for_timeout(300)
            assert len(paid) == 1 and "effect=fire" in paid[0].request.url and "size=128x192" in paid[0].request.url
            assert paid[0].request.headers.get("x-oms-paid") == "confirmed"
            fiery = sprite(128, 192)
            fiery.paste((255, 60, 20, 255), (12, 0, 116, 8))
            paid.pop().fulfill(body=png(fiery), content_type="image/png")
            expect(page.locator(".review figure")).to_have_count(2)
            page.wait_for_timeout(400)
            page.screenshot(path=OUT / "review.png")
            click("Reject")
            assert len(api(url, "/v1/versions")) == 2
            click("Generate preview")
            click("Confirm and generate")
            page.wait_for_timeout(300)
            paid.pop().fulfill(body=png(fiery), content_type="image/png")
            click("Accept as new version")
            expect(page.locator(".status")).to_contain_text("128 × 192 px")
            dense = api(url, "/v1/versions")[0]
            assert (dense["edit"], dense["effect"], dense["width"], dense["parent_id"]) == ("effect", "fire", 128, edited["id"]), dense
            print("effect accepted", dense["id"][:6])
            page.screenshot(path=OUT / "after-effect.png")

            # Animation editor: jump defaults to once; set playback, holds and save.
            click("Animate")
            expect(page.get_by_text("128 × 192 px")).to_be_visible()
            page.get_by_role("button", name="Jump").click()
            page.get_by_label("Motion style").select_option(label="High jump")
            click("Strong")
            page.get_by_placeholder("Example: keep the sword raised").fill("keep the cape flat")
            page.get_by_text("Instructions sent to the image service").click()
            pre = page.locator(".instructions pre")
            expect(pre).to_contain_text("high powerful jump")
            expect(pre).to_contain_text("keep the cape flat")
            expect(pre).to_contain_text("LOCKED CAMERA AND FACING")
            grid = Image.new("RGBA", (512, 384))
            for i in range(8):
                tile = sprite(128, 192)
                tile.paste((30, 30, 80, 255), (40 + i * 6, 120, 52 + i * 6, 132))
                grid.paste(tile, (i % 4 * 128, i // 4 * 192))
            (tmp / "jump.png").write_bytes(png(grid))
            with page.expect_file_chooser() as chooser:
                click("Import PNG")
            chooser.value.set_files(tmp / "jump.png")
            expect(page.locator(".frames button")).to_have_count(8)
            expect(page.get_by_role("button", name="Once", exact=True)).to_have_attribute("aria-pressed", "true")
            click("Ping-pong")
            page.locator(".frames button").nth(1).click()
            click("Longer hold")
            click("Longer hold")
            expect(page.locator(".frames .hold")).to_have_text(["×3"])
            click("Reverse frame order")
            click("Onion skin: show the previous frame")
            expect(page.locator(".onion .ghost")).to_have_count(1)
            page.wait_for_timeout(400)
            page.screenshot(path=OUT / "animation.png")
            click("Save version")
            expect(page.get_by_role("button", name="Save version")).to_be_disabled()
            clips = api(url, "/v1/animations?source=" + dense["id"])
            assert (clips[0]["playback"], clips[0]["holds"], clips[0]["parent"]) == (
                "pingpong", [1, 1, 1, 1, 1, 1, 3, 1], clips[1]["id"]), clips
            with page.expect_download() as d:
                click("JSON")
            meta = json.loads(Path(d.value.path()).read_text())
            assert meta["meta"]["frameTags"][0]["direction"] == "pingpong"
            assert [f["duration"] for f in meta["frames"]][6] == 300 and meta["frames"][1]["frame"] == {"x": 128, "y": 0, "w": 128, "h": 192}
            print("clip saved", clips[0]["playback"], clips[0]["holds"])

            # Paid animation request: reviewed and rejected leaves no clip.
            click("Generate animation")
            click("Confirm and generate")
            page.wait_for_timeout(300)
            assert len(paid) == 1 and "style=high" in paid[0].request.url and "intensity=strong" in paid[0].request.url
            paid.pop().fulfill(body=png(grid), content_type="image/png")
            click("Regenerate frame 1")
            with page.expect_request("**/animations/generate*frame=1"):
                click("Confirm and generate")
            page.wait_for_function("() => document.querySelector('.clip-work').disabled")
            assert len(paid) == 1 and paid[0].request.post_data_buffer == png(grid)
            paid.pop().fulfill(body=png(grid), content_type="image/png")
            click("Undo frame replacement")
            click("Reject sheet")
            assert len(api(url, "/v1/animations?source=" + dense["id"])) == 2

            # Back up the workspace, then reopen a copy without mutating the source.
            page.goto(url + "/")
            click("Settings")
            page.get_by_text("Backups", exact=True).click()
            click("Back up now")
            click("Restore copy")
            page.wait_for_url("**/?project=*")
            expect(page.locator(".art img")).to_be_visible()
            click("Settings")
            page.get_by_text("Manage projects", exact=True).click()
            page.get_by_label("Project name").fill("Empty project")
            click("Create")
            page.wait_for_function("() => document.querySelector('header')?.textContent.includes('Empty project')")
            expect(page.locator(".art img")).to_have_count(0)
            page.goto(url + "/")
            expect(page.locator(".art img")).to_be_visible()

            # Portuguese, reduced motion, narrow viewport.
            page.add_init_script("localStorage.setItem('studio-language','pt-BR')")
            page.emulate_media(reduced_motion="reduce")
            page.set_viewport_size({"width": 390, "height": 844})
            page.reload()
            page.get_by_role("button", name="Mostrar ajustes").click()
            page.get_by_role("button", name="Editor de pixels").click()
            expect(page.get_by_role("button", name="Salvar como nova versão")).to_be_disabled()
            assert page.locator("body").evaluate("(e)=>e.scrollWidth") <= 390
            page.screenshot(path=OUT / "pixel-editor-pt-mobile.png")
            click("Cancelar")
            expect(page.locator(".pe-board")).to_have_count(0)
            assert not paid
            assert not errors, errors
            print("Edit smoke passed")
        except Exception:
            print("errors:", errors)
            page.screenshot(path=OUT / "failure.png")
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
