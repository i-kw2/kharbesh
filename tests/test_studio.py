import asyncio, sys, os
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aiohttp.test_utils import TestServer
from playwright.async_api import async_playwright
import server


async def run():
    async with TestServer(server.make_app()) as srv, async_playwright() as pw:
        b = await pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox"]
        )
        h = await b.new_page(viewport={"width": 1440, "height": 990}, has_touch=True)
        errors = []
        h.on("pageerror", lambda e: errors.append(str(e)))
        h.set_default_timeout(12000)
        await h.goto(str(srv.make_url("/")))
        assert await h.locator(".faces button").count() == 12
        await h.fill("#name", "Khaled")
        await h.click("#create")
        await h.click("[data-pick=solo]")
        await h.wait_for_function("state.settings.mode==='solo'")
        await h.click("#customSettings")
        await h.select_option("[data-opt=shape]", "square")
        await h.click("#cancelCfg")
        assert await h.evaluate("state.settings.shape==='classic'")
        await h.click("#customSettings")
        await h.select_option("[data-opt=shape]", "standard")
        await h.screenshot(path="DoodleClub_settings.png")
        await h.click("#applyCfg")
        await h.wait_for_function("state.settings.shape==='standard'")
        await h.click("#start")
        await h.wait_for_selector(".editable")

        async def count(n):
            await h.wait_for_function(f"state.boards.ink.length==={n}")
            await h.evaluate("()=>{paintBoards()}")

        async def point(x, y):
            r = await h.locator("[data-board]").bounding_box()
            return r["x"] + x * r["width"], r["y"] + y * r["height"]

        async def drag(k, x, y, u, v):
            await h.evaluate(f"document.getElementById('{k}').click()")
            await h.mouse.move(*await point(x, y))
            await h.mouse.down()
            await h.mouse.move(*await point(u, v), steps=3)
            await h.mouse.up()

        async def tap(x, y):
            await h.touchscreen.tap(*await point(x, y))

        async def pixel(x, y):
            return await h.evaluate(
                f"""Array.from(flattened(document.querySelector('[data-board]')).getImageData({x}*W,{y}*H,1,1).data).slice(0,3)"""
            )

        await h.locator('[data-color="#202036"]').click()
        await drag("ellipse", 0.25, 0.15, 0.75, 0.82)
        await count(1)
        await h.click('[data-color="#ff922b"]')
        await h.click("#fill")
        await tap(0.5, 0.5)
        await count(2)
        assert await pixel(0.5, 0.5) == [255, 146, 43] and await pixel(0.01, 0.01) == [
            255,
            255,
            255,
        ]
        await h.click("#undo")
        await count(1)
        assert await pixel(0.5, 0.5) == [255] * 3
        await h.click("#redo")
        await count(2)
        assert await pixel(0.5, 0.5) == [255, 146, 43]
        await h.click('[data-color="#36c9e6"]')
        await tap(0.5, 0.5)
        await count(3)
        assert await pixel(0.5, 0.5) == [54, 201, 230]
        await h.reload()
        await h.wait_for_selector(".editable")
        await count(3)
        assert await pixel(0.5, 0.5) == [54, 201, 230]
        await h.click("#drop")
        await tap(0.5, 0.5)
        assert await h.evaluate("brush.color") == "#36c9e6"
        await h.click('[data-color="#202036"]')
        for index, (k, x, y, u, v) in enumerate(
            [
                ("rect", 0.64, 0.45, 0.35, 0.28),
                ("solidRect", 0.4, 0.32, 0.44, 0.38),
                ("solidEllipse", 0.61, 0.32, 0.55, 0.38),
                ("line", 0.45, 0.64, 0.55, 0.64),
                ("pen", 0.44, 0.62, 0.46, 0.65),
                ("eraser", 0.18, 0.25, 0.18, 0.1),
            ],
            4,
        ):
            await drag(k, x, y, u, v)
            await count(index)
        await h.click("#poly")
        for x, y in [(0.05, 0.2), (0.2, 0.2), (0.15, 0.04), (0.05, 0.2)]:
            await tap(x, y)
        await count(10)
        await h.click("#fill")
        await h.click('[data-color="#ffd43b"]')
        await tap(0.12, 0.15)
        await count(11)
        await h.screenshot(path="DoodleClub_studio.png")
        await h.click("#zoom")
        await h.click("#line")
        await h.keyboard.down("Shift")
        await drag("line", 0.35, 0.65, 0.6, 0.66)
        await h.keyboard.up("Shift")
        await count(12)
        a, d = await h.evaluate("state.boards.ink.at(-1).points")
        assert abs(a[1] - d[1]) < 0.001 and abs(a[0] - 0.35) < 0.005
        await h.click("#resetView")
        await h.click('[data-frame="1"]')
        await h.wait_for_function("state.task.cursor===1")
        await count(0)
        await h.evaluate(
            "document.getElementById('customColor').value='#cb1528';document.getElementById('customColor').dispatchEvent(new Event('input'))"
        )
        await h.click("#fill")
        await tap(0.8, 0.8)
        await count(1)
        assert await pixel(0.4, 0.4) == [203, 21, 40]
        await h.set_viewport_size({"width": 390, "height": 850})
        assert await h.evaluate("document.documentElement.scrollWidth<=innerWidth")
        await h.screenshot(path="DoodleClub_studioMobile.png", full_page=True)
        print(
            "PASS stroke, touch, worker, eyedropper, zoom, history, reload, frames, mobile",
            flush=True,
        )
        await h.evaluate("""()=>{
  for(let key of Object.keys(dims)){
   sizeBoard({settings:{shape:key}})
   for(let tool of ['rect','ellipse'])for(let size of [1,15])for(let dir of [1,-1]){
   let canvas=raster(),a=dir>0?.1:.9,z=1-a,shape={color:'#111111',alpha:1,size,points:[[a,a],[z,z]],tool}
   paint(canvas,[shape,{tool:'fill',alpha:.5,color:'#ff0000',points:[[.5,.5]],size:1}])
   let ctx=flattened(canvas),at=(x,y)=>ctx.getImageData(W*x,H*y,1,1).data[1]
   if(at(.05,.05)!==255||Math.abs(at(.5,.5)-127)>1)throw Error(key+' '+tool+' '+size)
   }
  }
  sizeBoard(state)
  let c=raster(),box=(d)=>({tool:'rect',color:'#000000',size:1,alpha:1,points:[[.5-d/W,.5-d/H],[.5+d/W,.5+d/H]]})
  paint(c,[box(40),box(3),{tool:'fill',alpha:1,color:'#ff0000',points:[[.5,.5]],size:1}])
  const ctx=flattened(c);if(ctx.getImageData(W/2,H/2,1,1).data[1]!==0||ctx.getImageData(W/2+8,H/2,1,1).data[1]!==255)throw Error('small nested fill')
  }""")
        assert not errors, errors
        h.on("dialog", lambda d: d.accept())
        await h.click("#deleteRoom")
        await h.wait_for_selector("#create")
        print("PASS 40 boundary cases and nested tiny region, delete", flush=True)
        await b.close()


asyncio.run(run())
