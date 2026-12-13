"""Short loopback smoke test with ten independent drawing clients and one TV."""

import asyncio, time
from aiohttp import ClientSession

URL = "http://127.0.0.1:8174"


async def main():
    async with ClientSession() as c:
        sockets = []
        code = ""
        for i in range(11):
            w = await c.ws_connect(URL + "/ws", origin=URL)
            await w.send_json(
                dict(
                    type="spectate" if i == 10 else "join" if i else "create",
                    name=f"Person_{i}",
                    code=code,
                )
            )
            code = (await w.receive_json())["code"]
            sockets.append(w)
        await sockets[0].send_json({"type": "start"})
        await asyncio.sleep(7)

        async def read(w):
            while True:
                m = await w.receive_json()
                assert m["type"] == "state", m["type"]
                s = m["state"]
                if s["phase"] == "draw" and all(
                    len(b) == 30 for b in s["boards"].values()
                ):
                    if s["spectator"]:
                        assert len(s["boards"]) == 10 and not s["players"]
                    return

        async def draw(w):
            for i in range(30):
                await w.send_json(
                    dict(
                        type="stroke",
                        stroke=dict(
                            id=str(i),
                            size=10,
                            color="#ef4444",
                            alpha=0.5,
                            erase=False,
                            points=[[i / 30, j / 20] for j in range(20)],
                        ),
                    )
                )
                await asyncio.sleep(0.2)

        started = time.monotonic()
        await asyncio.gather(
            *(read(w) for w in sockets), *(draw(w) for w in sockets[:-1])
        )
        print("PASS 300 strokes", round(time.monotonic() - started, 2), "seconds")
        await asyncio.gather(*(w.close() for w in sockets))


asyncio.run(asyncio.wait_for(main(), 35))
