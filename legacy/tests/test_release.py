import asyncio, sys, json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server as g
from aiohttp.test_utils import TestClient, TestServer
from aiohttp import WSServerHandshakeError


async def main():
    async with TestClient(TestServer(g.make_app())) as c:
        origin = str(c.make_url("/")).rstrip("/")
        try:
            await c.ws_connect("/ws", origin="https://invalid.example")
        except WSServerHandshakeError as e:
            assert e.status == 403
        else:
            raise AssertionError

        async def enter(kind, name="", code="", token=None):
            w = await c.ws_connect("/ws", origin=origin)
            await w.send_json(dict(type=kind, name=name, code=code, token=token))
            return w, await w.receive_json()

        h, s = await enter("create", "Host")
        code = s["code"]
        r = g.ROOMS[code]
        other, ss = await enter("create", "Second")
        assert code != ss["code"]
        w, m = await enter("join", "<img onerror=x>", code)
        assert m["type"] == "error"
        await w.send_str("{")
        assert (await w.receive_json())["type"] == "error"
        for i in range(4):
            await enter("join", "Player" + str(i), code)
        tv, _ = await enter("spectate", code=code)
        ps = list(r["players"].values())
        host = ps[0]

        async def act(p, t, **data):
            await g.action(r, p, dict(type=t, **data))

        await act(host, "custom", name="فئة", words=["كلمة", "شمس", "سفينة"])
        await act(
            host, "settings", settings=dict(mode="random", guess=True, impostors=2)
        )
        await act(host, "start")
        assert r["phase"] == "reveal"
        r.update(phase="draw", deadline=g.now() + 60)
        assert len(r["impostors"]) == 2 and r["mode"] in ["individual", "shared"]
        viewer = next(iter(r["spectators"].values()))

        def privacy():
            v = g.view(r, viewer)
            j = json.dumps(v, ensure_ascii=False)
            assert all(p["id"] not in j and p["name"] not in j for p in ps)
            assert not set(v) & {
                "secret",
                "impostor",
                "manage",
                "categories",
                "hostName",
                "canGuess",
            }
            if r["phase"] not in ("result", "final"):
                assert r["word"] not in j

        privacy()
        for pid in r["order"]:
            p = r["players"][pid]
            for i, a in enumerate([0, 0.5, 1]):
                await act(
                    p,
                    "stroke",
                    stroke=dict(
                        id=str(i),
                        points=[[0, 0]],
                        alpha=a,
                        size=1 if not i else 50,
                        erase=i == 2,
                        color=g.COLORS[0],
                    ),
                )
            await act(p, "undo")
            await act(p, "redo")
            await act(p, "done")
        assert not g.ROOMS[ss["code"]]["boards"]
        privacy()
        imp = r["impostors"][0]
        for p in ps:
            target = imp if p["id"] != imp else r["impostors"][1]
            await act(
                p,
                "vote",
                target=r["aliases"][target] if r["mode"] == "individual" else target,
            )
        assert r["phase"] == "guess"
        privacy()
        await act(r["players"][imp], "guess", word=r["word"])
        assert r["phase"] == "result" and sum(p["score"] for p in ps) == 450
        privacy()
        await act(host, "settings", settings=dict(category="أكل", difficulty="hard"))
        await act(host, "next")
        assert r["word"] in g.WORDS["أكل"][7:]
        r["votes"] = dict(zip(r["order"], r["order"][1:] + r["order"][:1]))
        g.resolve(r)
        assert r["result"]["tie"] and not r["result"]["caught"]
        await act(host, "reset")
        await act(host, "kick", id=ps[-1]["id"])
        _, m = await enter("resume", code=code, token=ps[-1]["token"])
        assert m["type"] == "error" and m["expired"]
        await h.close()
        await asyncio.sleep(0.05)
        host["offline"] = g.now() - 26
        await asyncio.sleep(0.55)
        assert r["host"] == ps[1]["id"]
        assert [g.allowed("test", 2, 1) for _ in range(3)] == [True, True, False]
    print("PASS release tests")


asyncio.run(asyncio.wait_for(main(), 12))
