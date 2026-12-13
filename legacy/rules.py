"""Room configuration, scheduling and validation shared by the server and lobby."""

import math, time, base64, struct

sizes = {
    "classic": (1200, 800),
    "standard": (1200, 900),
    "square": (1024, 1024),
    "wide": (1280, 720),
    "tall": (720, 1280),
}
flows = "preset textDraw drawText draw text ends first last question picture own bg blindBg".split()
timers = "preset normal fast slow down up dynamic unlimited host firstFast firstSlow manual".split()
counts = "preset exact half most all extra twice triple".split()
basic = ("shared", "individual", "random")


def defaults(mode):
    return dict(
        mode=mode,
        category="عشوائي",
        difficulty="easy",
        guess=False,
        seconds=60,
        voteSeconds=30,
        rounds=3,
        impostors=1,
        turns=0,
        write=45,
        fps=6,
        unlimited=False,
        credits=True,
        decay=True,
        speed=100,
        autoAlbum=False,
        flow="preset",
        timer="preset",
        tail=15,
        countMode="preset",
        keep={"coop": "all", "missing": "last"}.get(mode, "off"),
        scoreboard=mode in (*basic, "score"),
        secrecy=mode == "secret",
        animate=mode in ("solo", "background", "animation"),
        shape="classic",
        moderate=False,
    )


def validate(s):
    for k, opts in dict(
        timer=timers,
        flow=flows,
        countMode=counts,
        shape=list(sizes),
        keep=["off", "all", "last"],
    ).items():
        if s[k] not in opts:
            raise ValueError("إعداد غير صالح")
    for k, x in defaults(s["mode"]).items():
        if type(s[k]) != type(x):
            raise ValueError("نوع الإعداد غير صالح")
    m = s["mode"]
    f = s["flow"]
    if (
        not 5 <= s["tail"] <= 120
        or not 0 <= s["turns"] <= 30
        or s["countMode"] == "exact"
        and not s["turns"]
    ):
        raise ValueError("تحقق من الوقت والأدوار")
    if m in basic and (
        f != "preset"
        or s["moderate"]
        or s["animate"]
        or s["secrecy"]
        or s["keep"] != "off"
        or s["countMode"] != "preset"
        or s["timer"] != "preset"
    ):
        raise ValueError("الإعداد لا يناسب طور الدخيل")
    if (
        m not in basic
        and s["scoreboard"]
        and (m != "score" or f not in ("preset", "textDraw"))
    ):
        raise ValueError("لا يوجد نظام نقاط لهذا الترتيب")
    if f == "text" or (f == "preset" and m == "story"):
        if s["animate"] or s["keep"] != "off":
            raise ValueError("هذا ترتيب كتابة فقط")
    if (
        f == "preset"
        and m in ("body", "solo")
        and (
            s["keep"] != "off"
            or s["countMode"] != "preset"
            or m == "body"
            and s["animate"]
        )
    ):
        raise ValueError("الطور يتطلب عدداً وترتيباً ثابتين")
    if f == "preset" and m == "solo" and s["secrecy"]:
        raise ValueError("المعاينة الفردية تتطلب إظهار الإطارات")
    if f in ("question", "picture") and s["keep"] != "off":
        raise ValueError("الإجابات مستقلة")


def turns(s, n):
    m = s["mode"]
    f = s["flow"]
    c = s["countMode"]
    if c == "preset":
        if f == "preset":
            return {
                "ice": n + 1,
                "complement": n + 1,
                "body": 3,
                "art": 1,
                "solo": 1,
            }.get(
                m,
                s["turns"] or (6 if m == "coop" else n + (m == "score" and n % 2 == 0)),
            )
        return (
            n + 1 if f in ("question", "picture") else max(3, n) if f == "ends" else n
        )
    return dict(
        exact=s["turns"],
        half=math.ceil(n / 2),
        most=math.ceil(n * 0.75),
        all=n,
        extra=n + 1,
        twice=n * 2,
        triple=n * 3,
    )[c]


def writing(s, j, n):
    f = s["flow"]
    m = s["mode"]
    if f == "preset":
        return (
            m == "story"
            or m in ("normal", "score", "secret")
            and j % 2 == 0
            or m in ("ice", "coop")
            and j == 0
            or m == "sandwich"
            and j in (0, n - 1)
        )
    return (
        f == "text"
        or f == "textDraw"
        and j % 2 == 0
        or f == "drawText"
        and j % 2 == 1
        or f == "ends"
        and j in (0, n - 1)
        or f in ("first", "question")
        and j == 0
        or f == "last"
        and j == n - 1
        or f == "picture"
        and j > 0
    )


def preview(s, j, n):
    return s["flow"] == "preset" and (
        s["mode"] == "knock" and j > 0 or s["mode"] == "sandwich" and 1 < j < n - 1
    )


def seconds(s, j, n):
    m = s["mode"]
    t = s["timer"]
    v = s["write"] if writing(s, j, n) else s["seconds"]
    if t in ("dynamic", "host", "unlimited"):
        return 0
    if t == "preset":
        if s["unlimited"] or m in ("art", "solo") and s["flow"] == "preset":
            return 0
        if m == "knock" and s["decay"]:
            v = max(20, v + 30 - j * 15)
        if m == "background" and j == 0:
            v *= 1.5
        if m == "secret" or m == "complement" and j == 0:
            v *= 0.5
        v = v * 100 / s["speed"] + (8 if preview(s, j, n) else 0)
    if t == "fast" or t == "firstFast" and not j:
        v *= 0.5
    if t == "slow" or t == "firstSlow" and not j:
        v *= 2
    if t == "down":
        v -= j * 10
    if t == "up":
        v += j * 10
    return max(5, round(v))


def locked(s):
    return (
        s["flow"] in ("bg", "blindBg")
        or s["flow"] == "preset"
        and s["mode"] in ("background", "complement")
    )


def checkmask(mask, shape):
    if not isinstance(mask, str) or not mask or mask[0] not in "BR":
        raise ValueError("تعبئة غير صالحة")
    w, h = sizes[shape]
    n = w * h
    raw = base64.b64decode(mask[1:], validate=True)
    if not raw or len(raw) > n // 8 or (mask[0] == "B" and len(raw) != n // 8):
        raise ValueError("حجم التعبئة غير صالح")
    if mask[0] == "R":
        if len(raw) % 8:
            raise ValueError("تنسيق التعبئة غير صالح")
        last = 0
        for a, b in struct.iter_unpack("<II", raw):
            if not last <= a < b <= n:
                raise ValueError("حدود التعبئة غير صالحة")
            last = b
