import rules
import party
import asyncio, json, os, random, secrets, time, io, re
from pathlib import Path
from aiohttp import web, WSMsgType
import qrcode

ROOT = Path(__file__).parent / "docs"
ROOMS = {}
WORDS = {
    "حيوانات": [
        "قط",
        "فيل",
        "زرافة",
        "بطريق",
        "أسد",
        "سلحفاة",
        "أرنب",
        "دولفين",
        "جمل",
        "قرد",
    ],
    "أكل": [
        "بيتزا",
        "برغر",
        "آيس كريم",
        "كيك",
        "تفاحة",
        "موز",
        "سوشي",
        "كنافة",
        "بطاط",
        "فراولة",
    ],
    "أشياء": [
        "ساعة",
        "مظلة",
        "كرسي",
        "مفتاح",
        "كاميرا",
        "نظارة",
        "هاتف",
        "قلم",
        "شمعة",
        "حقيبة",
    ],
    "أماكن": [
        "مطار",
        "مدرسة",
        "حديقة",
        "شاطئ",
        "مسجد",
        "مكتبة",
        "ملعب",
        "مطعم",
        "سينما",
        "متحف",
    ],
    "مواصلات": [
        "سيارة",
        "طائرة",
        "قطار",
        "سفينة",
        "دراجة",
        "باص",
        "هليكوبتر",
        "تاكسي",
        "صاروخ",
        "قارب",
    ],
}
COLORS = [
    "#ef4444",
    "#ff922b",
    "#ffd43b",
    "#35b779",
    "#36c9e6",
    "#3869ef",
    "#9b51e0",
    "#ffffff",
    "#9096a4",
    "#202036",
]
from collections import deque
import unicodedata

limits = {}


def allowed(key, n, seconds):
    t = time.monotonic()
    q = limits.setdefault(key, deque())
    while q and q[0] <= t - seconds:
        q.popleft()
    if len(q) >= n:
        return False
    q.append(t)
    return True


def normalize(word):
    return " ".join(
        "".join(
            c
            for c in unicodedata.normalize("NFKC", word).casefold()
            if not unicodedata.combining(c) and c != "ـ"
        ).split()
    )


def clean(value, limit):
    if (
        not isinstance(value, str)
        or not 1 <= len(value.strip()) <= limit
        or any(c in "<>" or unicodedata.category(c).startswith("C") for c in value)
        or not normalize(value)
    ):
        fail("تحقق من طول النص والرموز")
    return value.strip()


def choose_word(r):
    s = r["settings"]
    cat = s["category"]
    lo, hi = {"easy": (0, 4), "medium": (4, 7), "hard": (7, 10)}[s["difficulty"]]
    pool = r["custom"].get(cat) or [
        w for k, v in WORDS.items() if cat in (k, "عشوائي") for w in v[lo:hi]
    ]
    choices = [w for w in pool if w not in r["used"]]
    if not choices:
        r["used"].difference_update(pool)
        choices = pool
    word = secrets.choice(choices)
    r["used"].add(word)
    return word


def uid():
    return secrets.token_hex(12)


def now():
    return time.time()


def fail(msg):
    raise ValueError(msg)


def connected(r):
    return [p for p in r["players"].values() if p["ws"] is not None]


def board_key(r, p):
    return "shared" if r["mode"] == "shared" else r["aliases"][p["id"]]


def active(r, p):
    return (
        r["phase"] in ("draw", "task")
        and p["id"] in r["order"]
        and p["id"] not in r["done"]
        and (
            r["phase"] == "task"
            or r["mode"] == "individual"
            or r["order"][r["turn"]] == p["id"]
        )
    )


def view(r, p):
    spectator = p["spectator"]
    phase = r["phase"]
    result = phase in ("result", "final")
    playing = p["id"] in r["order"]
    host = p["id"] == r["host"]
    v = {
        "code": r["code"],
        "phase": phase,
        "host": host,
        "spectator": spectator,
        "settings": {
            k: x for k, x in r["settings"].items() if k != "category" or not spectator
        },
        "count": len(r["players"]),
        "round": r["round"],
        "mode": r["mode"],
        "deadline": r["deadline"],
        "serverTime": now(),
        "canDraw": not spectator and active(r, p),
        "done": len(r["done"]),
        "total": len(r["order"]),
        "voted": len(r["votes"]),
        "hasVoted": p["id"] in r["votes"],
        "players": [],
        "boards": {},
        "choices": [],
    }
    if not spectator:
        v["avatar"] = p.get("avatar", 0)
    if phase == "lobby":
        v["modified"] = r["settings"] != rules.defaults(r["settings"]["mode"])
        if not spectator:
            v["presets"] = {m: rules.defaults(m) for m in (*rules.basic, *party.MODES)}
        if host:
            v["invitations"] = [
                dict(key=k, expires=x) for k, x in r["invites"].items() if x > now()
            ]
    if phase in ("task", "album", "review"):
        return party.view(r, p, v)
    if not spectator:
        v["hostOnline"] = r["players"].get(r["host"], {}).get("ws") is not None
        v["hostName"] = r["players"].get(r["host"], {}).get("name", "")
        if host and phase in ("lobby", "result", "final"):
            v["categories"] = list(r["custom"])
        if phase == "guess":
            v["canGuess"] = p["id"] == r["guesser"]
    if not spectator:
        v["players"] = (
            [
                {
                    "name": x["name"],
                    "avatar": x.get("avatar", 0),
                    "id": x["id"],
                    "host": x["id"] == r["host"],
                    "online": x["ws"] is not None,
                    "score": x["score"],
                    "self": x["id"] == p["id"],
                }
                for x in r["players"].values()
            ]
            if phase == "lobby" or result
            else []
        )
    if host and not spectator:
        v["manage"] = [
            {"id": x["id"], "name": x["name"], "self": x["id"] == p["id"]}
            for x in r["players"].values()
        ]
    if playing and not spectator and phase in ("draw", "vote", "reveal"):
        v["secret"] = (
            "أنت الدخيل! حاول تندمج" if p["id"] in r["impostors"] else r["word"]
        )
        v["impostor"] = p["id"] in r["impostors"]
    if phase == "draw":
        if spectator or r["mode"] == "shared":
            v["boards"] = r["boards"]
        elif playing:
            v["boards"] = {board_key(r, p): r["boards"][board_key(r, p)]}
    if phase in ("vote", "guess", "result", "final"):
        v["boards"] = r["boards"]
        if not spectator and playing and phase == "vote":
            v["choices"] = [
                {
                    "id": r["aliases"][i] if r["mode"] == "individual" else i,
                    "label": (
                        r["aliases"][i]
                        if r["mode"] == "individual"
                        else r["players"].get(i, {}).get("name", "غادر")
                    ),
                }
                for i in r["order"]
                if i != p["id"] and i in r["players"]
            ]
    if v["boards"]:
        v["boards"] = {
            k: [
                {**x, "id": str(j) if spectator else x["id"].split("-", 1)[1]}
                for j, x in enumerate(b)
            ]
            for k, b in v["boards"].items()
        }
    if result:
        if not spectator:
            v["impostor"] = playing and p["id"] in r["impostors"]
        v["result"] = r["result"]
        v["scores"] = (
            sorted(
                [
                    {
                        "name": x["name"],
                        "score": x["score"],
                        "bonus": r["votes"].get(x["id"]) in r["impostors"],
                    }
                    for x in r["players"].values()
                ],
                key=lambda x: -x["score"],
            )
            if not spectator
            else []
        )
        if not r["settings"]["scoreboard"]:
            v["scores"] = []
        # TV remains anonymous, even after round ends.
        if spectator:
            v["result"] = {
                "caught": r["result"].get("caught", False),
                "word": r["word"],
                "guessed": r["result"].get("guessed", False),
                "tie": r["result"].get("tie", False),
            }
    return v


async def broadcast(r, artist=None):
    if ROOMS.get(r["code"]) is not r:
        return
    for p in list(r["players"].values()) + list(r["spectators"].values()):
        if artist and r["phase"] == "task" and artist is not p:
            continue
        if (
            artist
            and r["mode"] == "individual"
            and not p["spectator"]
            and artist is not p
        ):
            continue
        if p["ws"] is not None:
            try:
                await p["ws"].send_json({"type": "state", "state": view(r, p)})
            except (ConnectionError, RuntimeError):
                pass


def new_room():
    while True:
        code = "".join(
            secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(5)
        )
        if code not in ROOMS:
            break
    r = {
        "code": code,
        "host": None,
        "players": {},
        "spectators": {},
        "custom": {},
        "settings": rules.defaults("individual"),
        "invites": {},
        "phase": "lobby",
        "round": 0,
        "mode": "individual",
        "deadline": 0,
        "order": [],
        "turn": 0,
        "aliases": {},
        "boards": {},
        "done": set(),
        "votes": {},
        "impostors": [],
        "word": "",
        "result": {},
        "used": set(),
        "last": now(),
    }
    ROOMS[code] = r
    return r


def start(r):
    ps = connected(r)
    if len(ps) < (1 if r["settings"]["mode"] == "solo" else 3):
        fail("تحتاج ٣ لاعبين متصلين على الأقل")
    r["round"] += 1
    r["phase"] = "draw"
    r["mode"] = (
        random.choice(["shared", "individual"])
        if r["settings"]["mode"] == "random"
        else r["settings"]["mode"]
    )
    r["order"] = [p["id"] for p in ps]
    random.shuffle(r["order"])
    r["turn"] = 0
    labels = [f"رسمة {i+1}" for i in range(len(ps))]
    random.shuffle(labels)
    r["aliases"] = dict(zip(r["order"], labels))
    r["boards"] = {"shared": []} if r["mode"] == "shared" else {a: [] for a in labels}
    r["done"] = set()
    r["votes"] = {}
    r["result"] = {}
    if r["mode"] in party.MODES:
        return party.start(r)
    r.update(phase="reveal", deadline=now() + 6)
    r["impostors"] = random.sample(
        r["order"], min(r["settings"]["impostors"], (len(ps) - 1) // 2)
    )
    r["word"] = choose_word(r)
    for p in ps:
        p["redo"] = []


def vote_phase(r):
    r["phase"] = "vote"
    r["deadline"] = now() + r["settings"]["voteSeconds"]


def finish_turn(r, pid):
    r["done"].add(pid)
    if r["mode"] == "shared":
        while r["turn"] + 1 < len(r["order"]):
            r["turn"] += 1
            nxt = r["order"][r["turn"]]
            if nxt in r["players"] and r["players"][nxt]["ws"] is not None:
                r["deadline"] = now() + r["settings"]["seconds"]
                return
            r["done"].add(nxt)
        vote_phase(r)
    elif all(i in r["done"] or i not in r["players"] for i in r["order"]):
        vote_phase(r)


def resolve(r, guessed=None):
    counts = {i: 0 for i in r["order"]}
    for target in r["votes"].values():
        counts[target] += 1
    high = max(counts.values(), default=0)
    top = [i for i, n in counts.items() if n == high] if high else []
    caught = bool(len(top) == 1 and top[0] in r["impostors"])
    if caught and guessed is None and r["settings"]["guess"] and top[0] in r["players"]:
        r.update(guesser=top[0], phase="guess", deadline=now() + 15)
        return
    caught = caught and not guessed
    for i in r["order"]:
        if not r["settings"]["scoreboard"]:
            continue
        if i in r["players"] and r["votes"].get(i) in r["impostors"]:
            r["players"][i]["score"] += 50
        if i in r["players"] and ((i in r["impostors"]) != caught):
            r["players"][i]["score"] += 100
    r["result"] = {
        "guessed": bool(guessed),
        "caught": caught,
        "word": r["word"],
        "tie": len(top) > 1,
        "portraits": [r["players"].get(i, {}).get("avatar", 0) for i in r["impostors"]],
        "impostors": [
            r["players"].get(i, {}).get("name", "غادر") for i in r["impostors"]
        ],
        "votes": [
            {"name": r["players"].get(i, {}).get("name", "غادر"), "n": n}
            for i, n in counts.items()
        ],
        "authors": (
            [
                {"board": a, "name": r["players"].get(i, {}).get("name", "غادر")}
                for i, a in r["aliases"].items()
            ]
            if r["mode"] == "individual"
            else []
        ),
    }
    r["phase"] = "final" if r["round"] >= r["settings"]["rounds"] else "result"
    r["deadline"] = 0


def settings(r, d):
    if not isinstance(d, dict):
        fail("إعداد غير صالح")
    if any(k not in r["settings"] for k in d):
        fail("إعداد غير معروف")
    s = r["settings"].copy()
    if d.get("mode", s["mode"]) != s["mode"] and r["phase"] == "lobby":
        s = rules.defaults(d["mode"])
    s.update({k: v for k, v in d.items() if k in s})
    if (
        s["mode"] not in ("shared", "individual", "random", *party.MODES)
        or (r["phase"] != "lobby" and s["mode"] in party.MODES)
        or s["category"] not in ["عشوائي", *WORDS, *r["custom"]]
        or s["difficulty"] not in ("easy", "medium", "hard")
        or type(s["guess"]) is not bool
    ):
        fail("إعداد غير صالح")
    for k, lo, hi in [
        ("seconds", 10, 180),
        ("voteSeconds", 10, 90),
        ("rounds", 1, 10),
        ("impostors", 1, 2),
    ]:
        if type(s[k]) is not int or not lo <= s[k] <= hi:
            fail("إعداد غير صالح")
    rules.validate(s)
    party.validate(s)
    r["settings"] = s


def stroke(d, shape="classic"):
    if not isinstance(d, dict):
        fail("رسم غير صالح")
    sid = d.get("id")
    pts = d.get("points")
    size = d.get("size")
    alpha = d.get("alpha")
    color = d.get("color")
    erase = d.get("erase")
    if (
        not isinstance(sid, str)
        or not re.fullmatch("[a-zA-Z0-9-]{1,80}", sid)
        or not isinstance(pts, list)
        or not 1 <= len(pts) <= 2000
        or type(size) not in (int, float)
        or not 1 <= size <= 50
        or type(alpha) not in (int, float)
        or not 0 <= alpha <= 1
        or not isinstance(color, str)
        or not re.fullmatch(r"#[0-9a-fA-F]{6}", color)
        or type(erase) is not bool
    ):
        fail("رسم غير صالح")
    for point in pts:
        if (
            not isinstance(point, list)
            or len(point) != 2
            or any(type(x) not in (int, float) or not 0 <= x <= 1 for x in point)
        ):
            fail("نقطة غير صالحة")
    tool = d.get("tool", "eraser" if erase else "pen")
    if tool not in (
        "pen",
        "eraser",
        "line",
        "ellipse",
        "solidEllipse",
        "rect",
        "solidRect",
        "poly",
        "fill",
    ) or erase != (tool == "eraser"):
        fail("أداة غير صالحة")
    if (
        tool in ("line", "ellipse", "solidEllipse", "rect", "solidRect")
        and len(pts) != 2
        or tool == "fill"
        and len(pts) != 1
    ):
        fail("تحديد غير صالح")
    extra = {}
    if tool == "fill" and "mask" in d:
        rules.checkmask(d["mask"], shape)
        extra["mask"] = d["mask"]
    return {
        **extra,
        "tool": tool,
        "id": sid,
        "points": pts,
        "size": size,
        "alpha": alpha,
        "color": color,
        "erase": erase,
    }


async def action(r, p, d):
    if p["id"] not in r["players"] and p["id"] not in r["spectators"]:
        fail("انتهت الجلسة")
    t = d.get("type")
    r["last"] = now()
    pid = p["id"]
    phase = r["phase"]
    if p["spectator"]:
        fail("المشاهدة فقط")
    if (
        t
        in (
            "delete",
            "publish",
            "countdown",
            "invite",
            "revoke",
            "custom",
            "settings",
            "start",
            "next",
            "reset",
            "kick",
            "end",
        )
        and pid != r["host"]
    ):
        fail("للمالك فقط")
    if (
        r["deadline"]
        and now() >= r["deadline"]
        and t in ("stroke", "done", "undo", "redo", "vote", "guess")
    ):
        fail("انتهى الوقت")
    if t == "delete":
        ROOMS.pop(r["code"], None)

        async def remove(x):
            if x["ws"] is not None:
                try:
                    await x["ws"].send_json(dict(type="deleted"))
                    await x["ws"].close(code=4002)
                except (ConnectionError, RuntimeError):
                    pass

        await asyncio.gather(
            *(remove(x) for x in [*r["players"].values(), *r["spectators"].values()])
        )
        return
    if t in ("invite", "revoke"):
        if phase != "lobby":
            fail("الدعوات متاحة قبل البدء")
        r["invites"] = {k: v for k, v in r["invites"].items() if v > now()}
        if t == "revoke":
            r["invites"].pop(d.get("key"), None)
            return
        minutes = d.get("minutes")
        if type(minutes) != int or not 1 <= minutes <= 1440 or len(r["invites"]) >= 20:
            fail("تحقق من مدة الدعوة وعدد الدعوات")
        key = uid()
        r["invites"][key] = now() + 60 * minutes
        await p["ws"].send_json(dict(type="invitation", key=key))
        return
    if t == "countdown":
        if phase != "task" or r["deadline"] or r["settings"]["timer"] != "host":
            fail("العد غير متاح")
        r["deadline"] = now() + r["settings"]["tail"]
        return
    if t == "publish":
        rejected = d.get("reject", [])
        kick = d.get("kick", [])
        if (
            phase != "review"
            or d.get("step") != r["step"]
            or not isinstance(rejected, list)
            or not isinstance(kick, list)
            or any(
                type(i) != int or not 0 <= i < len(r["order"]) for i in rejected + kick
            )
        ):
            fail("مراجعة غير صالحة")
        if any(r["order"][i] == pid for i in kick):
            fail("لا يمكنك طرد نفسك")
        targets = []
        for k in set(kick):
            target = r["order"][k]
            x = r["players"][target]
            x["token"] = uid()
            r["removed"].add(target)
            if x["ws"] is not None:
                targets.append(x["ws"])
                x["ws"] = None
        party.publish(r, set(rejected + kick))
        for socket in targets:
            try:
                await socket.send_json({"type": "kicked"})
                await socket.close()
            except (ConnectionError, RuntimeError):
                pass
        return
    if phase == "task" and t != "reset":
        if r["deadline"] and now() >= r["deadline"]:
            fail("انتهى الوقت")
        if not party.action(r, p, d):
            return
    if t == "reset":
        for user in r.pop("removed", set()):
            r["players"].pop(user, None)
        for key in ("albums", "frames", "draft", "preview", "cursor", "points"):
            r.pop(key, None)
    if t == "custom":
        if phase not in ("lobby", "result"):
            fail("بين الجولات فقط")
        name = clean(d.get("name"), 20)
        words = d.get("words")
        if (
            name in ["عشوائي", *WORDS]
            or (name not in r["custom"] and len(r["custom"]) >= 10)
            or not isinstance(words, list)
            or not 3 <= len(words) <= 60
        ):
            fail("اختر اسم فئة جديد و٣ إلى ٦٠ كلمة")
        words = [clean(w, 32) for w in words]
        if len(set(map(normalize, words))) != len(words):
            fail("احذف الكلمات المكررة")
        r["custom"][name] = words
        r["settings"]["category"] = name
    elif t == "guess":
        if phase != "guess" or pid != r["guesser"]:
            fail("التخمين غير متاح")
        resolve(r, normalize(clean(d.get("word"), 32)) == normalize(r["word"]))
    elif t == "settings":
        if phase not in ("lobby", "result", "final"):
            fail("الإعدادات بين الجولات فقط")
        settings(r, d.get("settings", {}))
    elif t in ("start", "next"):
        if phase not in ("lobby", "result"):
            fail("لا يمكن البدء الآن")
        start(r)
    elif t == "reset":
        r.update(
            phase="lobby",
            round=0,
            deadline=0,
            order=[],
            boards={},
            done=set(),
            votes={},
            result={},
            used=set(),
        )
        for x in r["players"].values():
            x["score"] = 0
    elif t == "end":
        if phase in ("draw", "vote", "guess"):
            resolve(r, False)
            r["phase"] = "final"
    elif t == "kick":
        if phase != "lobby":
            fail("الطرد من غرفة الانتظار فقط")
        target = d.get("id")
        x = r["players"].get(target)
        if not x or target == pid:
            fail("لا يمكن الطرد")
        del r["players"][target]

        if x["ws"] is not None:
            try:
                await x["ws"].send_json({"type": "kicked"})
                await x["ws"].close()
            except (ConnectionError, RuntimeError):
                pass
    elif t in ("stroke", "undo", "redo", "done"):
        if not active(r, p):
            fail("ليس دورك في الرسم")
        b = r["boards"][board_key(r, p)]
        if t == "stroke":
            s = stroke(d.get("stroke"), r["settings"]["shape"])
            if s["tool"] == "fill":
                if not r["settings"]["secrecy"] and not s.get("mask"):
                    fail("تعبئة غير مكتملة")
                if (
                    sum(len(x.get("mask", "")) for x in b) + len(s.get("mask", ""))
                    > 2000000
                ):
                    fail("اكتمل حجم التعبئة")
                s["locked"] = bool(
                    phase == "task"
                    and (rules.locked(r["settings"]) or r["settings"]["keep"] != "off")
                    and r["step"]
                )
            s["id"] = pid[:8] + "-" + s["id"]
            old = next((i for i, x in enumerate(b) if x["id"] == s["id"]), None)
            if (
                sum(len(x["points"]) for i, x in enumerate(b) if i != old)
                + len(s["points"])
                > 25000
            ):
                fail("اكتملت مساحة الرسم")
            if old is not None:
                b[old] = s
            elif len(b) < 350:
                b.append(s)
                p["redo"] = []
            else:
                fail("وصلت للحد الأقصى للخطوط")
        elif t == "undo":
            for j in range(len(b) - 1, -1, -1):
                if b[j]["id"].startswith(pid[:8] + "-"):
                    p["redo"].append(b.pop(j))
                    break
        elif t == "redo":
            if p["redo"]:
                b.append(p["redo"].pop())
        else:
            finish_turn(r, pid)
    elif t == "vote":
        if phase != "vote" or pid not in r["order"] or pid in r["votes"]:
            fail("التصويت غير متاح")
        target = d.get("target")
        target = (
            next((i for i, a in r["aliases"].items() if a == target), None)
            if r["mode"] == "individual"
            else target
        )
        if target == pid or target not in r["order"] or target not in r["players"]:
            fail("اختيار غير صالح")
        r["votes"][pid] = target
        if all(i in r["votes"] or i not in r["players"] for i in r["order"]):
            resolve(r)
    else:
        fail("أمر غير معروف")


async def ws_handler(req):
    origin = req.headers.get("Origin")
    origins = {
        o.strip()
        for o in os.getenv("ALLOWED_ORIGINS", req.scheme + "://" + req.host).split(",")
        if o.strip()
    }
    if origin not in origins:
        raise web.HTTPForbidden()
    ip = req.remote
    if not allowed((ip, "open"), 100, 60):
        raise web.HTTPTooManyRequests()
    ws = web.WebSocketResponse(max_msg_size=256 * 1024, heartbeat=20)
    await ws.prepare(req)
    r = p = None
    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            try:
                if not allowed((ip, "all"), 400, 1) or not allowed((ws, "msg"), 40, 1):
                    await ws.close(code=1008)
                    break
                d = json.loads(msg.data)
                if not isinstance(d, dict):
                    fail("طلب غير صالح")
                if p is None:
                    t = d.get("type")
                    if not allowed((ip, "enter"), 80, 60) or (
                        t == "create"
                        and (not allowed((ip, "create"), 12, 60) or len(ROOMS) >= 200)
                    ):
                        fail("انتظر قليلاً")
                    if t in ("create", "join"):
                        clean(d.get("name"), 20)
                    code = str(d.get("code", "")).upper()
                    token = d.get("token")
                    r = new_room() if t == "create" else ROOMS.get(code)
                    if not r:
                        fail("الغرفة غير موجودة")
                    if t == "resume":
                        p = next(
                            (
                                x
                                for x in [
                                    *r["players"].values(),
                                    *r["spectators"].values(),
                                ]
                                if x["token"] == token
                            ),
                            None,
                        )
                        if not p:
                            fail("انتهت الجلسة")
                        old = p["ws"]
                        p["ws"] = ws
                        if old is not None:
                            await old.close(code=4001)
                    elif t in ("create", "join", "spectate"):
                        spec = t == "spectate"
                        name = str(d.get("name", "")).strip()[:20]
                        if not spec and (
                            not name or r["phase"] != "lobby" or len(r["players"]) >= 10
                        ):
                            fail("الغرفة ممتلئة أو بدأت اللعبة أو الاسم ناقص")
                        if not spec and any(
                            x["name"].casefold() == name.casefold()
                            for x in r["players"].values()
                        ):
                            fail("اختر اسماً مختلفاً")
                        if spec and len(r["spectators"]) >= 10:
                            fail("عدد المشاهدين مكتمل")
                        if t == "join" and d.get("invite") is not None:
                            if r["invites"].pop(d["invite"], 0) <= now():
                                fail("الدعوة منتهية أو مستخدمة")
                        p = {
                            "avatar": (
                                d.get("avatar")
                                if type(d.get("avatar")) == int
                                and 0 <= d["avatar"] < 12
                                else 0
                            ),
                            "id": uid(),
                            "token": uid(),
                            "name": name,
                            "spectator": spec,
                            "ws": ws,
                            "score": 0,
                            "redo": [],
                        }
                        (r["spectators"] if spec else r["players"])[p["id"]] = p
                        if t == "create":
                            r["host"] = p["id"]
                    else:
                        fail("ادخل الغرفة أولاً")
                    r["last"] = now()
                    await ws.send_json(
                        {"type": "session", "code": r["code"], "token": p["token"]}
                    )
                else:
                    if p["ws"] is not ws or ROOMS.get(r["code"]) is not r:
                        fail("انتهت الجلسة")
                    if d.get("type") == "stroke" and not allowed(
                        (p["token"], "stroke"), 25, 1
                    ):
                        fail("خفف سرعة الرسم")
                    await action(r, p, d)
                    if d.get("type") in ("delete", "draft"):
                        continue
                await broadcast(
                    r, p if d.get("type") in ("stroke", "undo", "redo") else None
                )
            except (
                ValueError,
                TypeError,
                KeyError,
                AttributeError,
                RecursionError,
            ) as e:
                await ws.send_json(
                    {
                        "type": "error",
                        "expired": p is None,
                        "message": (
                            str(e) if isinstance(e, ValueError) else "طلب غير صالح"
                        ),
                    }
                )
    finally:
        limits.pop((ws, "msg"), None)
        if p and r and p["ws"] is ws:
            p["ws"] = None
            p["offline"] = now()
            await broadcast(r)
    return ws


async def clock(app):
    while True:
        await asyncio.sleep(0.4)
        for key, q in list(limits.items()):
            if not q or q[-1] < time.monotonic() - 60:
                limits.pop(key, None)
        for code, r in list(ROOMS.items()):
            changed = False
            if r["deadline"] and now() >= r["deadline"]:
                if r["phase"] == "reveal":
                    r.update(phase="draw", deadline=now() + r["settings"]["seconds"])
                elif r["phase"] == "review":
                    party.publish(r, range(len(r["order"])))
                elif r["phase"] == "task":
                    party.advance(r)
                elif r["phase"] == "draw":
                    if r["mode"] == "shared":
                        finish_turn(r, r["order"][r["turn"]])
                    else:
                        vote_phase(r)
                elif r["phase"] == "vote":
                    resolve(r)
                elif r["phase"] == "guess":
                    resolve(r, False)
                changed = True
            for p in list(r["players"].values()):
                if (
                    p["ws"] is None
                    and now() - p.get("offline", now()) > 90
                    and r["phase"] == "lobby"
                ):
                    del r["players"][p["id"]]
                    changed = True
            for x in list(r["spectators"].values()):
                if x["ws"] is None and now() - x["offline"] > 90:
                    del r["spectators"][x["id"]]
            h = r["players"].get(r["host"])
            online = connected(r)
            if online and (
                not h or (h["ws"] is None and now() - h.get("offline", now()) > 25)
            ):
                r["host"] = online[0]["id"]
                changed = True
            if not online and now() - r["last"] > 7200:
                del ROOMS[code]
                continue
            if changed:
                await broadcast(r)


async def lifecycle(app):
    task = asyncio.create_task(clock(app))
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


async def qr(req):
    if not allowed((req.remote, "qr"), 60, 60):
        raise web.HTTPTooManyRequests()
    text = req.query.get("text", "")
    if not text or len(text) > 500:
        return web.Response(status=400)
    out = io.BytesIO()
    await asyncio.to_thread(lambda: qrcode.make(text).save(out, format="PNG"))
    return web.Response(
        body=out.getvalue(),
        content_type="image/png",
        headers={"Cache-Control": "public,max-age=600"},
    )


async def index(req):
    return web.FileResponse(ROOT / "index.html")


def make_app():
    app = web.Application()
    app.cleanup_ctx.append(lifecycle)
    app.router.add_get("/ws", ws_handler)
    app.router.add_get("/qr", qr)
    app.router.add_get("/health", lambda req: web.json_response({"ok": True}))
    app.router.add_get("/", index)
    app.router.add_static("/", ROOT)
    return app


if __name__ == "__main__":
    web.run_app(make_app(), host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
