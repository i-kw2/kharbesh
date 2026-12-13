"""Run the browser with an in-process server on an ephemeral port."""

from playwright.async_api import async_playwright
import asyncio, os, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from aiohttp.test_utils import TestServer
import server, party


async def main():
    assert party.same("قِطّة زرقاء!", "قطة لونها أزرق") and not party.same(
        "قط أبيض", "قط أسود"
    )
    async with TestServer(server.make_app()) as srv, async_playwright() as pw:
        b = await pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox"]
        )
        tabs = []
        errors = []
        for i in range(4):
            p = await b.new_page(
                viewport=dict(width=390 if i == 1 else 1250, height=840)
            )
            p.set_default_timeout(8500)
            p.on("pageerror", lambda e: errors.append(str(e)))
            tabs.append(p)
            await p.goto(str(srv.make_url("/")))
            await p.locator(".faces button").nth(i).click()
            if i:
                await p.fill("#room", code)
            await p.fill("#name", f"User_{i}")
            await p.click(["#create", "#join", "#join", "#watch"][i])
            code = await p.inner_text(".code")
        h, a, d, tv = tabs
        assert await h.locator(".pick").count() == 18
        assert await a.evaluate("document.documentElement.scrollWidth<=innerWidth")

        async def wait(p, expr):
            await p.wait_for_function(expr)

        async def play(p, j):
            await wait(p, f'state.phase==="task"&&state.step==={j}&&!!state.task')
            if await p.evaluate("state.task.preview"):
                await p.evaluate("document.querySelector('#ready').click()")
                await wait(p, "!state.task.preview")
                assert not await p.evaluate("!!state.task.reference")
            if await p.evaluate("state.task.write"):
                await p.evaluate(
                    "document.querySelector('#entry').value='قطة زرقاء';document.querySelector('#submit').click()"
                )
            else:
                for k in range(5 if m == "solo" else 1):
                    if k:
                        await p.evaluate(
                            f"""document.querySelector('[data-frame="{k}"]').click()"""
                        )
                        await wait(p, f"state.task.cursor==={k}")
                    await p.evaluate(
                        """()=>{let c=document.querySelector('[data-board]'),r=c.getBoundingClientRect();c.setPointerCapture=()=>{};for(let type of ['pointerdown','pointermove','pointerup'])c.dispatchEvent(new PointerEvent(type,{pointerId:3,button:0,clientX:r.left+20,clientY:r.top+r.height*(type==='pointerdown'?.5:.98)}))}"""
                    )
                await p.evaluate("document.querySelector('#done').click()")

        for m in party.MODES:
            await h.evaluate(f"""document.querySelector('[data-pick="{m}"]').click()""")
            await wait(h, f'state.settings.mode==="{m}"')
            await h.evaluate("document.querySelector('#start').click()")
            await wait(h, 'state.phase==="task"')
            turns = await h.evaluate("state.turns")
            for j in range(turns):
                await wait(tv, f'state.phase==="task"&&state.step==={j}')
                assert await tv.evaluate(
                    "!state.task&&!state.albums&&!Object.keys(state.boards).length&&!JSON.stringify(state).includes('User_')"
                )
                await asyncio.gather(*(play(p, j) for p in tabs[:3]))
            await wait(tv, 'state.phase==="album"')
            assert await tv.evaluate(
                "!JSON.stringify(state).includes('User_')&&state.albums.length===3&&state.albums.every(a=>a.every(e=>e.text||e.ink.length))"
            )
            await wait(h, 'state.phase==="album"')
            if m == "score":
                assert await h.evaluate("state.ranking.reduce((n,x)=>n+x.score,0)===6")
            if m == "solo":
                async with h.expect_download(timeout=20000) as dl:
                    await h.click("#gif")
                f = await (await dl.value).path()
                from PIL import Image

                assert Image.open(f).n_frames == 5
            assert not errors, errors
            await h.evaluate("document.querySelector('#reset').click()")
            await wait(h, 'state.phase==="lobby"')
            print("PASS", m, turns, flush=True)
        await b.close()


asyncio.run(main())
