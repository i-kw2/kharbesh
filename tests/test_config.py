import asyncio, sys, time, json, base64, struct
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server as g, party, rules
from aiohttp.test_utils import TestClient, TestServer


def make(m="normal", **kw):
    r = g.new_room()
    for j in range(3):
        key = str(j)
        r["players"][key] = dict(
            id=key, name=f"U{j}", ws=True, spectator=False, score=0
        )
    r["host"] = "0"
    g.settings(r, dict(mode=m, **kw))
    g.start(r)
    return r


async def test():
    for timer in rules.timers:
        s = rules.defaults("normal") | dict(timer=timer)
        rules.validate(s)
        v = rules.seconds(s, 1, 5)
        assert v == dict(
            dynamic=0, host=0, unlimited=0, down=50, up=70, fast=30, slow=120
        ).get(timer, 60)
        if timer in ("firstFast", "firstSlow"):
            assert rules.seconds(s, 0, 5) == (22 if timer == "firstFast" else 90)
    for c, num in zip(rules.counts, [10, 17, 5, 8, 10, 11, 20, 30]):
        assert (
            rules.turns(
                rules.defaults("normal")
                | dict(countMode=c, turns=17 if c == "exact" else 0),
                10,
            )
            == num
        )
    for flow, steps in zip(
        rules.flows,
        [
            "1010",
            "1010",
            "0101",
            "0000",
            "1111",
            "1001",
            "1000",
            "0001",
            "1000",
            "0111",
            "0000",
            "0000",
            "0000",
        ],
    ):
        r = make(flow=flow, countMode="exact", turns=4)
        for j, t in enumerate(steps):
            assert party.writing(r) == bool(int(t))
            for p in r["players"].values():
                task = g.view(r, p)["task"]
                if j and flow in ("bg", "blindBg"):
                    assert task["layers"]
                if j and flow == "picture":
                    assert "reference" in task
                if j and flow == "question":
                    assert task["prompt"] == "hello"
                await g.action(r, p, dict(type="done", step=j, text="hello"))
        assert r["phase"] == "album"
        if flow == "own":
            assert all(len({x["by"] for x in a}) == 1 for a in r["albums"])
    for keep, n in [("all", 2), ("last", 1), ("off", 0)]:
        r = make(flow="draw", keep=keep)
        party.advance(r)
        party.advance(r)
        assert len(g.view(r, r["players"]["0"])["task"]["layers"]) == n
    r = make(
        timer="dynamic", tail=14, moderate=True, flow="draw", animate=True, secrecy=True
    )
    h, p, q = r["players"].values()
    assert not r["deadline"]
    await g.action(
        r,
        h,
        dict(
            type="stroke",
            step=0,
            stroke=dict(
                tool="line",
                id="test",
                size=7,
                alpha=0.7,
                points=[[0.4, 0.5], [0.6, 0.2]],
                color="#123456",
                erase=False,
            ),
        ),
    )
    assert not g.view(r, h)["boards"]
    for k, x in enumerate([h, p, q]):
        await g.action(r, x, dict(type="done", step=0))
        if k == 0:
            assert not r["deadline"]
        if k == 1:
            assert 13 < r["deadline"] - time.time() <= 14
    assert (
        r["phase"] == "review"
        and "review" not in g.view(r, p)
        and len(g.view(r, h)["review"]) == 3
    )
    await g.action(r, h, dict(type="publish", step=0, reject=[0, 1, 2]))
    assert all(a[0]["ink"] == [] for a in r["albums"])
    r = make(timer="host")
    h, p, q = r["players"].values()
    for x, k in [(p, "delete"), (p, "invite"), (p, "countdown"), (h, "settings")]:
        try:
            await g.action(r, x, dict(type=k))
        except ValueError:
            pass
        else:
            raise AssertionError
    await g.action(r, h, dict(type="countdown"))
    assert r["deadline"] > time.time()
    r = make("shared")
    r.update(phase="vote", impostors=["0"], votes={"0": "1", "1": "0", "2": "0"})
    g.resolve(r)
    assert [x["score"] for x in r["players"].values()] == [0, 150, 150]
    r = make("individual")
    r.update(phase="vote", impostors=["0"], votes={"0": "1", "1": "0", "2": "1"})
    g.resolve(r)
    assert [x["score"] for x in r["players"].values()] == [100, 50, 0]
    r = make("shared", scoreboard=False)
    r.update(phase="vote", votes={"0": "1", "1": "0", "2": "0"})
    g.resolve(r)
    assert not g.view(r, r["players"]["0"])["scores"]
    g.ROOMS.clear()
    async with TestClient(TestServer(g.make_app())) as client:

        async def get(w, kind):
            while True:
                msg = await w.receive_json()
                if msg["type"] == kind:
                    return msg

        async def openws(d):
            w = await client.ws_connect(
                "/ws", origin=str(client.make_url("/")).rstrip("/")
            )
            await w.send_json(d)
            return w

        h = await openws(dict(type="create", name="h"))
        code = (await get(h, "session"))["code"]
        r = g.ROOMS[code]
        for action in ["revoke", "expire", "use"]:
            await h.send_json(dict(type="invite", minutes=5))
            key = (await get(h, "invitation"))["key"]
            join = dict(type="join", name="a", code=code, avatar=11, invite=key)
            if action == "revoke":
                await h.send_json(dict(type="revoke", key=key))
                await asyncio.sleep(0.05)
            if action == "expire":
                r["invites"][key] = 0
            if action == "use":
                a = await openws(join)
                await get(a, "session")
                assert (await get(a, "state"))["state"]["avatar"] == 11
                join["name"] = "b"
            w = await openws(join)
            assert "الدعوة" in (await get(w, "error"))["message"]
            await w.close()
        await h.send_json(dict(type="delete"))
        await asyncio.gather(get(h, "deleted"), get(a, "deleted"))
        assert code not in g.ROOMS
    print("PASS configuration, moderation, timers, roles, votes, single-use invites")


asyncio.run(asyncio.wait_for(test(), 15))
