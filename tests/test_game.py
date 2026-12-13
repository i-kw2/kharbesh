import asyncio, json, sys, os
from aiohttp import ClientSession

URL = os.getenv("TEST_URL", "http://127.0.0.1:8080")


async def main():
    async with ClientSession() as client:

        async def openws(kind, name="", code="", token=None):
            w = await client.ws_connect(URL + "/ws", origin=URL)
            await w.send_json(
                {"type": kind, "name": name, "code": code, "token": token}
            )
            return w

        async def get(w, kind="state", pred=lambda x: True):
            async with asyncio.timeout(12):
                while True:
                    m = await w.receive_json()
                    if m["type"] == kind and pred(m.get("state", m)):
                        return m.get("state", m)

        h = await openws("create", "HOST")
        sess = await get(h, "session")
        code = sess["code"]
        await get(h)
        await h.send_json({"type": "start"})
        assert "٣" in (await get(h, "error"))["message"]
        p = await openws("join", "P2", code)
        ps = await get(p, "session")
        await get(p)
        q = await openws("join", "P3", code)
        await get(q, "session")
        await get(q)
        tv = await openws("spectate", "", code)
        await get(tv, "session")
        t = await get(tv)
        assert not t["players"] and not t.get("manage")
        await p.send_json({"type": "settings", "settings": {"mode": "shared"}})
        assert "للمالك" in (await get(p, "error"))["message"]
        await h.send_json({"type": "start"})
        a = await get(h, pred=lambda s: s["phase"] == "draw")
        b = await get(p, pred=lambda s: s["phase"] == "draw")
        c = await get(q, pred=lambda s: s["phase"] == "draw")
        t = await get(tv, pred=lambda s: s["phase"] == "draw")
        assert (
            "secret" not in t
            and not t["players"]
            and len(t["boards"]) == 3
            and sum(s["impostor"] for s in [a, b, c]) == 1
        )
        st = {
            "id": "test1",
            "points": [[0.1, 0.2], [0.3, 0.4]],
            "size": 12,
            "alpha": 0.7,
            "color": "#ef4444",
            "erase": False,
        }
        await h.send_json({"type": "stroke", "stroke": st})
        t = await get(tv, pred=lambda s: any(len(x) == 1 for x in s["boards"].values()))
        assert list(x for x in t["boards"].values() if x)[0][0]["id"] == "0"
        await h.send_json({"type": "undo"})
        await get(tv, pred=lambda s: not any(s["boards"].values()))
        await h.send_json({"type": "redo"})
        await get(tv, pred=lambda s: any(s["boards"].values()))
        await tv.send_json({"type": "done"})
        assert "المشاهدة" in (await get(tv, "error"))["message"]
        for w in (h, p, q):
            await w.send_json({"type": "done"})
        vs = [await get(w, pred=lambda s: s["phase"] == "vote") for w in (h, p, q)]
        assert all(len(s["choices"]) == 2 for s in vs)
        for w, s in zip((h, p, q), vs):
            await w.send_json({"type": "vote", "target": s["choices"][0]["id"]})
        t = await get(tv, pred=lambda s: s["phase"] == "result")
        assert (
            "authors" not in t["result"]
            and "impostors" not in t["result"]
            and not t["scores"]
        )
        await h.send_json({"type": "settings", "settings": {"mode": "shared"}})
        await get(h, pred=lambda s: s["settings"]["mode"] == "shared")
        await h.send_json({"type": "next"})
        ss = [
            await get(w, pred=lambda s: s["phase"] == "draw" and s["round"] == 2)
            for w in (h, p, q)
        ]
        assert sum(s["canDraw"] for s in ss) == 1
        for _ in range(3):
            # read current turn from snapshots, including already buffered state
            idx = next(i for i, s in enumerate(ss) if s["canDraw"])
            await (h, p, q)[idx].send_json({"type": "done"})
            ss = [
                await get(w, pred=lambda s: s["phase"] == "vote" or s["done"] == _ + 1)
                for w in (h, p, q)
            ]
        assert all(s["phase"] == "vote" for s in ss)
        for w, s in zip((h, p, q), ss):
            await w.send_json({"type": "vote", "target": s["choices"][0]["id"]})
        await get(h, pred=lambda s: s["phase"] == "result")
        await h.send_json({"type": "reset"})
        await get(h, pred=lambda s: s["phase"] == "lobby")
        extra = []
        for i in range(7):
            w = await openws("join", f"P{i+4}", code)
            await get(w, "session")
            extra.append(w)
        w = await openws("join", "OVER", code)
        await get(w, "error")
        await w.close()
        await get(h, pred=lambda s: s["count"] == 10)
        await p.close()
        p = await openws("resume", code=code, token=ps["token"])
        await get(p, "session")
        await get(p, pred=lambda s: s["count"] == 10)
        await h.send_json(
            {
                "type": "kick",
                "id": (await get(h, pred=lambda s: s["count"] == 10))["players"][-1][
                    "id"
                ],
            }
        )
        await get(h, pred=lambda s: s["count"] == 9)
        async with client.get(
            URL + "/qr", params={"text": "https://example.com/?room=" + code}
        ) as response:
            assert response.status == 200 and (await response.read()).startswith(
                b"\x89PNG"
            )
        for w in [h, p, q, tv, *extra]:
            await w.close()
    print(
        "PASS: minimum, capacity, roles, secret isolation, draw, undo/redo, both modes, vote, scores, spectator privacy, reconnect, kick, QR"
    )


if __name__ == "__main__":
    asyncio.run(main())
