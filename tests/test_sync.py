"""Cross-client fill, privacy, touch gestures, invite route and repeated bucket test."""

import asyncio, sys, os, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aiohttp.test_utils import TestServer
from playwright.async_api import async_playwright
import server


async def main():
    async with TestServer(server.make_app()) as srv, async_playwright() as pw:
        b = await pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox"]
        )
        pages = []
        errors = []
        for i in range(4):
            p = await b.new_page(
                viewport={"width": 1050, "height": 970}, has_touch=True
            )
            p.set_default_timeout(18000)
            p.on("pageerror", lambda e: errors.append(str(e)))
            pages.append(p)
            if not i:
                await p.goto(str(srv.make_url("/")))
                await p.fill("#name", "User0")
                await p.click("#create")
                await p.click("[data-pick=shared]")
                await p.wait_for_function("state.settings.mode==='shared'")
                url = await p.evaluate("link()")
                assert (
                    await p.evaluate(
                        "new URL(document.querySelector('.qr').src).searchParams.get('text')"
                    )
                ) == url
            elif i < 3:
                await p.goto(url)
                assert (
                    await p.locator("#create").is_hidden()
                    and await p.locator("#room").is_hidden()
                )
                await p.fill("#name", "User" + str(i))
                await p.locator(".faces button").nth(9 + i).click()
                await p.click("#join")
                await p.wait_for_selector("#customSettings")
                await p.click("#customSettings")
                assert await p.locator("[data-opt=shape]").is_disabled()
                await p.keyboard.press("Escape")
            else:
                await p.goto(url + "&watch=1")
                await p.wait_for_selector(".code")
        host = pages[0]
        tv = pages[-1]
        await host.click("#start")
        await asyncio.gather(
            *[p.wait_for_function("state.phase==='draw'") for p in pages]
        )
        who = next(
            i
            for i, x in enumerate(
                await asyncio.gather(*[p.evaluate("state.canDraw") for p in pages])
            )
            if x
        )
        h = pages[who]
        rect = await h.locator("[data-board]").bounding_box()
        x, y = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
        cdp = await h.context.new_cdp_session(h)
        for k, d in [("touchStart", 40), ("touchMove", 90), ("touchEnd", 0)]:
            await cdp.send(
                "Input.dispatchTouchEvent",
                dict(
                    type=k,
                    touchPoints=(
                        [dict(x=x - d, y=y, id=0), dict(x=x + d, y=y, id=1)]
                        if d
                        else []
                    ),
                ),
            )
        assert await h.evaluate(
            "parseInt(document.querySelector('#scale').innerText)>150&&state.boards.shared.length===0"
        )
        await h.click("#resetView")
        await h.click("#rect")
        await h.mouse.move(x - 120, y - 90)
        await h.mouse.down()
        await h.mouse.move(x + 120, y + 90, steps=3)
        assert await h.evaluate("state.boards.shared.length===0")
        await h.mouse.up()
        await h.wait_for_function("state.boards.shared.length===1")
        await h.click("#fill")
        start = time.monotonic()
        for i in range(10):
            await h.evaluate(
                f"document.querySelectorAll('.paints .swatch')[{i%2}].click()"
            )
            await h.mouse.click(x, y)
            await h.wait_for_function(f"state.boards.shared.length==={i+2}")
        print("10 fills", time.monotonic() - start, flush=True)
        for p in pages:
            await p.wait_for_function("state.boards.shared.length===11")
            assert await p.evaluate(
                """()=>{paintBoards();let c=document.querySelector('[data-board]').getContext('2d');return c.getImageData(W/2,H/2,1,1).data[1]===146&&c.getImageData(0,0,1,1).data[3]===0}"""
            )
        assert await tv.evaluate(
            "!JSON.stringify(state).includes('User')&&!state.secret"
        )
        await h.click("#done")
        await asyncio.gather(*[p.wait_for_function("state.done===1") for p in pages])
        for p in pages[:3]:
            if await p.evaluate("state.canDraw"):
                await p.click("#undo")
                await p.wait_for_timeout(200)
                assert await p.evaluate("state.boards.shared.length===11")
        assert not errors, errors
        await b.close()
        print(
            "PASS shared sync, two fingers, dropdown permissions, links, preview, protected undo, TV"
        )


asyncio.run(main())
