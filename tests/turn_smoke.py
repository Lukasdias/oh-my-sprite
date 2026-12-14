"""Chrome integration test using the ignored local demo or a synthetic fixture."""
from contextlib import contextmanager
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect
from PIL import Image


@contextmanager
def isolated():
    with TemporaryDirectory() as tmp:
        demo = Path(tmp) / "demo"
        if Path("data/demo/sheet.png").exists():
            shutil.copytree("data/demo",demo)
        else:
            demo.mkdir()
            source = Image.new("RGBA",(64,96))
            source.paste("orange",(10,4,54,92))
            source.paste("navy",(14,14,23,24))
            source.save(demo/"concept.png")
            source.save(demo/"master.png")
            sheet = Image.new("RGBA",(256,192))
            for i in range(8):
                tile = source.copy()
                tile.paste("navy",(14+i*3,33,21+i*3,44))
                sheet.paste(tile,(i%4*64,i//4*96))
            sheet.save(demo/"sheet.png")
        server = subprocess.Popen([sys.executable,"-m","apps.api"],stdout=subprocess.PIPE,
            text=True, env=dict(os.environ,OMS_NO_BROWSER="1",OPENAI_API_KEY="test",OMS_DATA=tmp))
        try:
            yield server.stdout.readline().split()[-1], demo
        finally:
            server.terminate()
            server.wait(timeout=10)


def main():
    output=Path(os.environ.get("OMS_PREVIEW","outputs"))
    output.mkdir(exist_ok=True)
    with isolated() as (url,demo), sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome")
        page=browser.new_page(viewport={"width":1440,"height":930})
        page.set_default_timeout(6500)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)[:140]))
        page.on("console",lambda m: print(m.text[:130]) if m.type=="error" and "http" not in m.text else None)
        pending=[]
        page.route("**/turn/generate*",lambda r:pending.append(r))
        def click(name):
            page.get_by_role("button",name=name,exact=True).click()
        def intercepted(timeout=6500):
            # Wait for the paid request itself instead of a fixed delay; fail if it never arrives.
            for _ in range(timeout//50):
                if pending:
                    return
                page.wait_for_timeout(50)
            raise AssertionError("No generation request was intercepted")
        try:
            page.goto(url)
            click("Abrir exemplo")
            expect(page.locator(".film button")).to_have_count(8)
            page.wait_for_timeout(800)
            page.screenshot(path=output/"editor.png")
            click("Reproduzir")
            expect(page.locator(".art img")).not_to_have_attribute("alt","Frente")
            click("Pausar")
            click("Frente")
            for label,name in [("Imagem atual","master.png"),("8 vistas ·","turntable.png")]:
                click("Exportar")
                with page.expect_download() as event:
                    page.get_by_role("button",name=label).click()
                event.value.save_as(output/name)
            with Image.open(output/"turntable.png") as sheet, Image.open(output/"master.png") as front:
                assert sheet.size==(512,96)
                assert sheet.crop((0,0,64,96)).tobytes()==front.tobytes()
                assert len({sheet.crop((64*i,0,64*i+64,96)).tobytes() for i in range(8)})==8
            click("Aumentar")
            click("Fundo claro")
            click("Quadriculado")
            click("Conceito")
            expect(page.locator(".preview")).to_have_attribute("alt","Conceito original")
            click("Ver desenho")
            expect(page.locator(".preview")).to_have_attribute("alt","Desenho em revisão")
            click("Ver sprite")
            expect(page.locator(".film")).to_have_count(0)
            click("Ver giro")
            expect(page.locator(".film button")).to_have_count(8)
            page.reload()
            expect(page.locator(".film button")).to_have_count(8)
            click("Conceito")
            expect(page.locator(".preview")).to_be_visible()
            with page.expect_file_chooser() as picker:
                click("Novo conceito")
            picker.value.set_files(demo/"concept.png")
            page.get_by_role("dialog").get_by_role("button", name="Sprite", exact=True).click()
            page.wait_for_timeout(500)
            page.screenshot(path=output/"concept-stage.png")
            click("Gerar desenho")
            expect(page.get_by_text("Confirmar e gerar")).to_be_visible()
            click("Fechar")
            with page.expect_file_chooser() as picker:
                click("Importar desenho")
            picker.value.set_files(demo/"master.png")
            click("Conceito")
            click("Ver desenho")
            page.wait_for_timeout(500)
            page.screenshot(path=output/"drawing-stage.png")
            click("Aprovar e criar sprite")
            expect(page.locator(".art img")).to_be_visible()
            page.wait_for_timeout(500)
            page.screenshot(path=output/"sprite-stage.png")
            click("Adicionar giro 360°")
            click("Fechar")
            page.emulate_media(reduced_motion="reduce")
            page.set_viewport_size({"width":390,"height":844})
            page.reload()
            expect(page.locator(".art img")).to_be_visible()
            page.wait_for_timeout(500)
            page.screenshot(path=output/"mobile.png")
            click("Conceito")
            click("Ver desenho")
            click("Ver sprite")
            click("Adicionar giro 360°")
            with page.expect_file_chooser() as picker:
                click("Importar 8 vistas")
            picker.value.set_files(demo/"sheet.png")
            expect(page.locator(".film button")).to_have_count(8)
            assert page.locator("body").evaluate("(e)=>e.scrollWidth")<=390
            page.set_viewport_size({"width":1440,"height":930})
            def launch(file):
                with page.expect_file_chooser() as picker:
                    click("Novo conceito")
                picker.value.set_files(demo/file)
                page.get_by_role("dialog").get_by_role("button", name="Sprite", exact=True).click()
                click("8 direções")
                click("Gerar desenho")
                click("Confirmar e gerar")
            page.emulate_media(reduced_motion="no-preference")
            launch("concept.png")
            expect(page.locator(".veil")).to_contain_text("Gerando desenho")
            launch("master.png")
            expect(page.locator(".veil")).to_contain_text("Na fila")
            page.wait_for_timeout(450)
            page.screenshot(path=output/"queue.png")
            intercepted()
            assert len(pending)==1
            pending.pop().fulfill(path=demo/"master.png",content_type="image/png")
            expect(page.locator(".veil")).to_contain_text("Gerando desenho")
            page.locator(".projects button").filter(has_text="concept.png").click()
            click("Aprovar e gerar 8 vistas")
            click("Confirmar e gerar")
            expect(page.locator(".veil")).to_contain_text("Na fila")
            intercepted()
            assert len(pending)==1
            pending.pop().fulfill(path=demo/"master.png",content_type="image/png")
            expect(page.locator(".veil")).to_contain_text("Gerando 8 vistas")
            intercepted()
            assert len(pending)==1 and "view=sheet&master=" in pending[0].request.url
            pending.pop().fulfill(path=demo/"sheet.png",content_type="image/png")
            expect(page.locator(".film button")).to_have_count(8)
            page.locator(".projects button").filter(has_text="master.png").click()
            click("Aprovar e gerar 8 vistas")
            click("Confirmar e gerar")
            expect(page.locator(".veil")).to_contain_text("Gerando 8 vistas")
            intercepted()
            assert len(pending)==1
            pending.pop().fulfill(status=422,json={"detail":"Empty direction"})
            expect(page.get_by_role("alert")).to_be_visible()
            expect(page.locator(".art img")).to_be_visible()
            assert not pending
            assert not errors,errors
            print("Studio smoke passed")
        except Exception:
            print(errors)
            page.screenshot(path=output/"failure.png")
            raise
        finally:
            browser.close()


if __name__=="__main__":
    main()
