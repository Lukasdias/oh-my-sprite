"""Browser check for tilesets and tilemaps. Synthetic art, paid routes intercepted."""
import io
import json
import os
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from tests.test_tiles import sheet

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("OMS_PREVIEW", "outputs"))
OUT.mkdir(parents=True, exist_ok=True)


def png(image):
    b = io.BytesIO()
    image.save(b, "PNG")
    return b.getvalue()


def get(url):
    with urllib.request.urlopen(url) as r:
        return json.loads(r.read())


def save_master(url, art):
    boundary = "----oms"
    body = b"".join(
        (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{n}\"; filename=\"{n}.png\"\r\n"
         "Content-Type: image/png\r\n\r\n").encode() + art + b"\r\n" for n in ("concept", "drawing"))
    body += f"--{boundary}--\r\n".encode()
    req = urllib.request.Request(url + "/v1/turn/save", body,
                                 {"Content-Type": f"multipart/form-data; boundary={boundary}"})
    urllib.request.urlopen(req).read()


def main():
    with TemporaryDirectory() as tmp:
        env = dict(os.environ, OMS_NO_BROWSER="1", OMS_DATA=tmp, OMS_IMAGE_PROVIDER="openai",
                   OPENAI_API_KEY="test-not-a-key", GEMINI_API_KEY="")
        server = subprocess.Popen([sys.executable, "-m", "apps.api"], cwd=ROOT,
                                  stdout=subprocess.PIPE, text=True, env=env)
        url = server.stdout.readline().split()[-1].rstrip("/")
        try:
            run(url, Path(tmp))
        finally:
            server.terminate()
            server.wait(timeout=10)


def run(url, tmp):
    art = Image.new("RGBA", (64, 96))
    art.paste((240, 140, 40, 255), (10, 4, 54, 92))
    concept = png(art)
    save_master(url, concept)
    (tmp / "broken.png").write_bytes(sheet(broken=6))
    (tmp / "clean.png").write_bytes(sheet())
    paid = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page.set_default_timeout(8000)
        page.add_init_script("localStorage.setItem('studio-language','en')")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))
        page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        for pattern in ("**/v1/tiles/generate*", "**/v1/turn/generate*", "**/v1/sprites/*/enhance*",
                        "**/v1/animations/generate*"):
            page.route(pattern, lambda r: paid.append(r))
        click = lambda name: page.get_by_role("button", name=name, exact=True).click()

        def upload(button, path):
            with page.expect_file_chooser() as chooser:
                click(button)
            chooser.value.set_files(path)

        try:
            page.goto(url + "/")
            expect(page.locator(".art img")).to_be_visible()
            reference = tmp / "terrain.png"
            reference.write_bytes(png(Image.new("RGB", (73, 41), "teal")))
            upload("New concept", reference)
            dialog = page.get_by_role("dialog")
            expect(dialog).to_contain_text(reference.name)
            expect(dialog.locator("img")).to_have_js_property("naturalWidth", 73)
            page.keyboard.press("Escape")
            expect(dialog).to_have_count(0)
            expect(page.locator(".projects")).to_have_count(0)
            upload("New concept", reference)
            dialog.get_by_role("button", name="Tilemap", exact=True).press("Enter")
            expect(page.locator(".tile-concept img")).to_have_js_property("naturalWidth", 73)
            expect(page.locator(".tile-concept img")).to_have_js_property("naturalHeight", 41)
            click("Sprite editor")
            expect(page.locator(".preview")).to_have_js_property("naturalWidth", 73)
            assert not paid and len(get(url + "/v1/versions")) == 1
            page.reload()
            expect(page.locator(".art img")).to_be_visible()
            click("Tiles")
            expect(page.get_by_text("Generate or import a tileset to start a map.")).to_be_visible()
            expect(page.locator(".tile-concept img")).to_be_visible()
            upload("Import sheet", tmp / "broken.png")
            expect(page.locator(".tile-pair figure")).to_have_count(2)
            expect(page.locator(".seam-report")).to_contain_text("edges may not connect")
            assert page.locator(".atlas-grid .flag").count() >= 2
            page.wait_for_timeout(300)
            page.screenshot(path=OUT / "tiles-review.png")
            click("Reject")
            expect(page.locator(".tile-review")).to_have_count(0)
            assert get(url + "/v1/tilesets") == []
            upload("Import sheet", tmp / "clean.png")
            expect(page.locator(".seam-report")).to_contain_text("All edges")
            click("Accept tileset")
            canvas = page.locator(".map-board canvas")
            expect(canvas).to_be_visible()
            [ts] = get(url + "/v1/tilesets")
            assert (ts["kind"], ts["size"]) == ("topdown", 16), ts

            # Paint terrain B along the top row, save, then check the stored corners.
            box = canvas.bounding_box()
            cell = box["width"] / 24
            page.mouse.move(box["x"] + cell * 0.5, box["y"] + cell * 0.5)
            page.mouse.down()
            page.mouse.move(box["x"] + cell * 5.5, box["y"] + cell * 0.5, steps=8)
            page.mouse.up()
            expect(page.get_by_text("Unsaved changes. Save to export.")).to_be_visible()
            click("Save map")
            expect(page.get_by_text("Unsaved changes. Save to export.")).to_have_count(0)
            [saved] = get(url + "/v1/tilemaps?tileset=" + ts["id"])
            assert saved["terrain"][0][:7] == "1111111" and saved["terrain"][1][:7] == "1111111", saved["terrain"][:2]

            # Resizing keeps painted corners; undo and redo restore size and terrain together.
            width = page.get_by_label("Width")
            width.fill("30")
            width.press("Enter")
            expect(canvas).to_have_attribute("width", str(30 * 16))
            click("Undo (Ctrl+Z)")
            expect(width).to_have_value("24")
            expect(canvas).to_have_attribute("width", str(24 * 16))
            expect(page.get_by_text("Unsaved changes. Save to export.")).to_have_count(0)
            click("Redo (Ctrl+Shift+Z)")
            expect(width).to_have_value("30")
            # Unsaved edits survive a tileset review and a trip to the sprite editor.
            upload("Import sheet", tmp / "broken.png")
            expect(page.locator(".tile-review")).to_be_visible()
            click("Reject")
            click("Sprite editor")
            expect(page.locator(".art img")).to_be_visible()
            page.keyboard.press(" ")
            click("Tiles")
            expect(width).to_have_value("30")
            expect(page.get_by_text("Unsaved changes. Save to export.")).to_be_visible()
            click("Save map version")
            expect(page.get_by_text("Unsaved changes. Save to export.")).to_have_count(0)
            latest = get(url + "/v1/tilemaps?tileset=" + ts["id"])[0]
            assert (latest["width"], latest["parent"]) == (30, saved["id"]), latest
            assert all(len(r) == 31 for r in latest["terrain"]) and latest["terrain"][0][:7] == "1111111"
            assert latest["terrain"][0][24:] == latest["terrain"][0][24] * 7

            zoom = page.locator(".map-tools .pe-zoom span")
            before = zoom.inner_text()
            page.mouse.move(box["x"] + 30, box["y"] + 30)
            page.keyboard.down("Control")
            page.mouse.wheel(0, -120)
            page.keyboard.up("Control")
            expect(zoom).not_to_have_text(before)
            assert page.evaluate("visualViewport.scale") == 1

            with page.expect_download() as d:
                click("Export for Tiled (.zip)")
            with zipfile.ZipFile(d.value.path()) as z:
                names = sorted(z.namelist())
                assert sorted(n.rsplit(".", 1)[1] for n in names) == ["png", "tmj", "tmx", "tsx"], names
                tmj = json.loads(z.read(next(n for n in names if n.endswith(".tmj"))))
                assert (tmj["width"], tmj["height"], len(tmj["layers"][0]["data"])) == (30, 14, 420)
            page.screenshot(path=OUT / "tiles-map.png")

            # Paid platformer generation: concept bytes, parameters and header, then accept.
            click("Platformer")
            page.get_by_placeholder("grassy earth").fill("mossy stone")
            click("32 px")
            click("Generate tileset")
            click("Confirm and generate")
            expect(page.locator(".veil")).to_contain_text("Generating tileset")
            page.wait_for_timeout(300)
            assert len(paid) == 1, paid
            request = paid[0].request
            assert "kind=platformer" in request.url and "b=mossy+stone" in request.url and "size=32" in request.url
            assert request.headers.get("x-oms-paid") == "confirmed"
            assert request.post_data_buffer == concept
            paid.pop().fulfill(body=sheet("platformer"), content_type="image/png")
            click("Accept tileset")
            expect(page.locator(".map-tools")).to_contain_text("mossy stone")
            sets = get(url + "/v1/tilesets")
            assert (sets[0]["kind"], sets[0]["size"], sets[0]["terrains"]["b"]) == ("platformer", 32, "mossy stone")
            page.wait_for_timeout(400)
            page.screenshot(path=OUT / "tiles-platformer.png")

            page.add_init_script("localStorage.setItem('studio-language','pt-BR')")
            page.emulate_media(reduced_motion="reduce")
            page.set_viewport_size({"width": 390, "height": 844})
            page.reload()
            click("Tiles")
            expect(page.get_by_role("heading", name="Novo tileset")).to_be_visible()
            expect(page.get_by_role("button", name="Exportar para o Tiled (.zip)")).to_be_visible()
            assert page.locator("body").evaluate("(e)=>e.scrollWidth") <= 390
            click("Editor de sprites")
            expect(page.locator(".art img")).to_be_visible()
            page.locator(".studio:visible").evaluate("""(el, bytes) => {
                const transfer = new DataTransfer();
                transfer.items.add(new File([new Uint8Array(bytes)], "terreno.png", {type: "image/png"}));
                el.dispatchEvent(new DragEvent("drop", {bubbles:true, dataTransfer:transfer}));
            }""", list(reference.read_bytes()))
            expect(dialog).to_have_accessible_name("O que você quer criar?")
            assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
            dialog.get_by_role("button", name="Tilemap", exact=True).click()
            expect(page.locator(".tile-concept img:visible")).to_have_js_property("naturalWidth", 73)
            assert not paid
            assert not errors, errors
            print("Tiles smoke passed")
        except Exception:
            print("errors:", errors)
            page.screenshot(path=OUT / "failure.png")
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
