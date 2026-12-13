import rules

"""Private rotating albums. Server owns assignments and locked layer history."""

import re, time, unicodedata
from difflib import SequenceMatcher

MODES = "normal knock animation ice body complement art story missing secret coop score sandwich background solo".split()
DEFAULTS = dict(
    turns=0,
    write=45,
    fps=6,
    unlimited=False,
    credits=True,
    decay=True,
    speed=100,
    autoAlbum=False,
)


def validate(s):
    for key, values in dict(
        turns=range(31),
        write=range(10, 181),
        fps=range(1, 25),
        speed=[50, 100, 150],
    ).items():
        if type(s[key]) != int or s[key] not in values:
            raise ValueError("إعداد غير صالح")
    for k, v in DEFAULTS.items():
        if type(s[k]) != type(v):
            raise ValueError("إعداد غير صالح")


def same(a, b):
    def words(x):
        x = "".join(
            c
            for c in unicodedata.normalize("NFKD", x.lower())
            if not unicodedata.combining(c) and c != "ـ"
        )
        synonyms = {
            "قطه": "قط",
            "بسه": "قط",
            "هره": "قط",
            "سياره": "عربيه",
            "ازرق": "زرقاء",
            "احمر": "حمراء",
            "اصفر": "صفراء",
            "اخضر": "خضراء",
            "ولد": "طفل",
            "منزل": "بيت",
            "ابيض": "بيضاء",
            "اسود": "سوداء",
            "صغيره": "صغير",
            "كبيره": "كبير",
        }
        tokens = [
            w.removeprefix("ال")
            for w in re.findall(r"\w+", x.replace("ة", "ه"))
            if w not in ("لونها", "لونه", "بلون")
        ]
        return sorted(synonyms.get(w, w) for w in tokens)

    u, v = words(a), words(b)
    return (
        bool(u)
        and len(u) == len(v)
        and all(
            x == y
            or min(len(x), len(y)) >= 5
            and SequenceMatcher(None, x, y).ratio() >= 0.83
            for x, y in zip(u, v)
        )
    )


def start(r):
    m = r["mode"]
    n = len(r["order"])
    s = r["settings"]
    turns = rules.turns(s, n)
    r["native"] = s["flow"] == "preset"
    r["removed"] = set()
    r.update(
        phase="task",
        albums=[[] for _ in range(n)],
        turns=turns,
        step=0,
        points=dict.fromkeys(r["order"], 0),
        impostors=[],
        word="",
    )
    begin(r)


def chain(r, i):
    return (
        r["order"].index(i) - (0 if r["settings"]["flow"] == "own" else r["step"])
    ) % len(r["order"])


def writing(r):
    return rules.writing(r["settings"], r["step"], r["turns"])


def begin(r):
    m = r["mode"]
    j = r["step"]
    s = r["settings"]
    r.update(
        done=set(r["removed"]), draft={}, boards={}, preview=set(), frames={}, cursor={}
    )
    for i in r["order"]:
        r["players"][i]["redo"] = []
        r["players"][i]["redos"] = [[] for _ in range(5)]
        r["boards"][r["aliases"][i]] = []
        if m == "solo" and r["native"]:
            r["frames"][i] = [[] for _ in range(5)]
            r["cursor"][i] = 0
            r["boards"][r["aliases"][i]] = r["frames"][i][0]
        if rules.preview(s, j, r["turns"]):
            r["preview"].add(i)
    sec = rules.seconds(s, j, r["turns"])
    r["deadline"] = time.time() + sec if sec else 0
    dynamic(r)


def dynamic(r):
    if (
        r["settings"]["timer"] == "dynamic"
        and not r["deadline"]
        and (len(r["done"]) - len(r["removed"])) * 2
        > len(r["order"]) - len(r["removed"])
    ):
        r["deadline"] = time.time() + r["settings"]["tail"]


def public(b):
    return [dict(x, id=str(j)) for j, x in enumerate(b)]


def strip(b, shape):
    # Crop geometric operations and fill masks before sending any guide to the next player.
    import math, struct, base64

    w, h = rules.sizes[shape]
    cut = math.ceil(0.9 * h) * w
    out = []
    for x in b:
        pts = x["points"]
        kind = x.get("tool")
        if kind == "fill":
            if not x.get("mask"):
                continue
            mask = x["mask"]
            raw = base64.b64decode(mask[1:])
            if mask[0] == "R":
                raw = b"".join(
                    struct.pack("<II", max(cut, a), z)
                    for a, z in struct.iter_unpack("<II", raw)
                    if z > cut
                )
            else:
                raw = bytes(cut // 8) + raw[cut // 8 :]
            if raw:
                out.append(
                    dict(
                        x,
                        id=str(len(out)),
                        points=[[0, 1]],
                        mask=mask[0] + base64.b64encode(raw).decode(),
                    )
                )
            continue
        if kind in ("ellipse", "solidEllipse", "rect", "solidRect"):
            (a, y), (c, z) = pts
            if max(y, z) < 0.9:
                continue
            if kind == "solidRect":
                out.append(
                    dict(
                        x, id=str(len(out)), points=[[a, max(0.9, y)], [c, max(0.9, z)]]
                    )
                )
                continue
            if kind == "rect":
                pts = [(a, y), (c, y), (c, z), (a, z), (a, y)]
            elif kind == "solidEllipse":
                for row in range(
                    max(math.floor(min(y, z) * h), math.ceil(0.9 * h)),
                    math.ceil(max(y, z) * h),
                ):
                    d = (
                        abs(a - c)
                        * 0.5
                        * math.sqrt(
                            max(
                                0,
                                1 - ((2 * (row + 0.5) / h - y - z) / (y - z or 1)) ** 2,
                            )
                        )
                    )
                    out.append(
                        dict(
                            x,
                            id=str(len(out)),
                            points=[
                                [(a + c) / 2 - d, row / h],
                                [(a + c) / 2 + d, (row + 1) / h],
                            ],
                        )
                    )
                continue
            else:
                pts = [
                    (
                        (a + c + (a - c) * math.cos(t * math.pi / 64)) / 2,
                        (y + z + (y - z) * math.sin(t * math.pi / 64)) / 2,
                    )
                    for t in range(129)
                ]
        for (a, y), (c, z) in zip(pts, pts[1:] or pts):
            if max(y, z) < 0.9:
                continue
            if y < 0.9:
                a, y = a + (c - a) * (0.9 - y) / (z - y), 0.9
            if z < 0.9:
                c, z = a + (c - a) * (0.9 - y) / (z - y), 0.9
            out.append(
                dict(
                    x,
                    tool="eraser" if x["erase"] else "line",
                    id=str(len(out)),
                    points=[[a, y], [c, z]],
                )
            )
    return out


def view(r, p, v):
    i = p["id"]
    m = r["mode"]
    j = r["step"]
    s = r["settings"]
    f = s["flow"]
    v.update(step=j, turns=r["turns"], canDraw=False, lockedFirst=rules.locked(s))
    if r["phase"] == "review":
        if v["host"]:
            v["review"] = [
                dict(
                    index=k,
                    name=r["players"][pid]["name"],
                    self=pid == i,
                    items=[
                        {key: val for key, val in item.items() if key != "by"}
                        for item in r["albums"][chain(r, pid)][
                            -len(r["frames"].get(pid, [0])) :
                        ]
                    ],
                )
                for k, pid in enumerate(r["order"])
                if pid not in r["removed"]
            ]
        return v
    if r["phase"] == "album":
        names = not p["spectator"] and r["settings"]["credits"]
        v["albums"] = [
            [
                dict(
                    {k: x for k, x in e.items() if k not in ("by", "note")},
                    author=r["players"][e["by"]]["name"] if names else "",
                )
                for e in a
            ]
            for a in r["albums"]
        ]
        if s["scoreboard"] and not p["spectator"]:
            v["ranking"] = sorted(
                [
                    dict(
                        name=(
                            r["players"][k]["name"]
                            if names
                            else ("أنت" if k == i else "لاعب")
                        ),
                        score=n,
                    )
                    for k, n in r["points"].items()
                ],
                key=lambda x: -x["score"],
            )
        return v
    if i not in r["order"] or i in r["done"]:
        return v
    a = r["albums"][chain(r, i)]
    task = dict(
        write=writing(r),
        preview=i in r["preview"],
        layers=[],
        draft="" if s["secrecy"] else r["draft"].get(i, ""),
    )
    v["task"] = task
    if not r["native"]:
        task["instruction"] = (
            "اكتب وصفاً أو جملة"
            if task["write"]
            else (
                "ارسم خلفية المشهد"
                if v["lockedFirst"] and j == 0
                else "ارسم على اللوحة"
            )
        )
    if a:
        prev = a[-1]
        inks = [x["ink"] for x in a if "ink" in x]
        if f in ("question", "first") or r["native"] and m in ("ice", "coop"):
            task["prompt"] = a[0]["text"]
        elif f == "picture":
            task["reference"] = a[0]["ink"]
        elif "text" in prev:
            task["prompt"] = prev["text"]
        elif (
            task["write"]
            or task["preview"]
            or (
                not r["native"]
                and f in ("draw", "ends")
                and s["keep"] == "off"
                and not s["animate"]
            )
        ):
            task["reference"] = prev["ink"]
        if r["native"] and m == "body":
            task["strip"] = strip(prev["ink"], s["shape"])
        if not task["write"] and not task["preview"]:
            if s["keep"] == "all":
                task["layers"] = inks[:]
            elif s["keep"] == "last":
                task["layers"] = inks[-1:]
            if v["lockedFirst"] and not any(x is a[0]["ink"] for x in task["layers"]):
                task["layers"].insert(0, a[0]["ink"])
            if (
                s["animate"]
                and f != "blindBg"
                and len(inks) > int(v["lockedFirst"])
                and s["keep"] == "off"
            ):
                task.update(ghost=inks[-1], note=prev.get("note", ""))
    if m == "solo" and r["native"]:
        k = r["cursor"][i]
        task.update(cursor=k, frames=[public(b) for b in r["frames"][i]])
        if k:
            task["ghost"] = task["frames"][k - 1]
    if not task["write"] and not task["preview"]:
        v["canDraw"] = True
        if not s["secrecy"]:
            v["boards"] = {
                "ink": [
                    {**x, "id": x["id"].split("-", 1)[1]}
                    for x in r["boards"][r["aliases"][i]]
                ]
            }
    return v


def advance(r, stop=False):
    m = r["mode"]
    for i in r["order"]:
        a = r["albums"][chain(r, i)]
        text = r["draft"].get(i, "")
        if m == "solo" and r["native"]:
            a.extend(dict(by=i, ink=public(b)) for b in r["frames"][i])
        elif writing(r):
            a.append(dict(by=i, text=text))
        else:
            a.append(dict(by=i, ink=public(r["boards"][r["aliases"][i]]), note=text))
    r["stopping"] = stop
    if r["settings"]["moderate"]:
        r.update(phase="review", deadline=time.time() + 90)
    else:
        publish(r)


def publish(r, rejected=()):
    for k, i in enumerate(r["order"]):
        a = r["albums"][chain(r, i)]
        if k in rejected or i in r["removed"]:
            for x in a[-len(r["frames"].get(i, [0])) :]:
                x.update(text="") if "text" in x else x.update(ink=[], note="")
        if (
            r["settings"]["scoreboard"]
            and writing(r)
            and len(a) >= 3
            and a[-2].get("ink")
            and same(a[-3]["text"], a[-1]["text"])
        ):
            for pid in (i, a[-2]["by"]):
                r["points"][pid] += 1
    if (
        r["stopping"]
        or r["step"] + 1 >= r["turns"]
        or len(r["removed"]) == len(r["order"])
    ):
        r.update(phase="album", deadline=0, boards={})
    else:
        r["step"] += 1
        r["phase"] = "task"
        begin(r)


def action(r, p, d):
    i = p["id"]
    t = d.get("type")
    if t == "end":
        advance(r, True)
        return
    if i not in r["order"] or i in r["done"] or d.get("step") != r["step"]:
        raise ValueError("انتهت المهمة")
    if i in r["preview"]:
        if t != "ready":
            raise ValueError("ابدأ الرسم أولاً")
        r["preview"].remove(i)
        return
    if t == "frame" and i in r["frames"]:
        k = d.get("index")
        if type(k) != int or not 0 <= k < 5:
            raise ValueError("إطار غير صالح")
        p["redos"][r["cursor"][i]] = p["redo"]
        r["cursor"][i] = k
        r["boards"][r["aliases"][i]] = r["frames"][i][k]
        p["redo"] = p["redos"][k]
        return
    if t == "stroke" and i in r["cursor"] and d.get("cursor") != r["cursor"][i]:
        raise ValueError("تغير الإطار")
    if t in ("done", "draft"):
        x = d.get("text", "")
        if not isinstance(x, str) or len(x) > 180:
            raise ValueError("النص طويل")
        r["draft"][i] = x.strip()
        if t == "done":
            if writing(r) and not x.strip():
                raise ValueError("اكتب إجابتك أولاً")
            r["done"].add(i)
            dynamic(r)
            if len(r["done"]) == len(r["order"]):
                advance(r)
        return
    if t not in ("stroke", "undo", "redo") or writing(r):
        raise ValueError("مهمة غير متاحة")
    return True
