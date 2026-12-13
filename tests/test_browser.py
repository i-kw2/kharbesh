from playwright.sync_api import sync_playwright
import os

URL = os.getenv("TEST_URL", "http://127.0.0.1:8080")
with sync_playwright() as p:
    b = p.chromium.launch(
        executable_path=os.getenv("CHROMIUM_PATH"), args=["--no-sandbox"]
    )
    pages = []
    errors = []
    for i in range(4):
        c = b.new_context(
            viewport={
                "width": 390 if i in (1, 2) else 1280,
                "height": 844 if i in (1, 2) else 800,
            },
            device_scale_factor=3 if i == 1 else 1,
            has_touch=i in (1, 2),
        )
        page = c.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL)
        pages.append(page)
    h, a, d, t = pages
    h.screenshot(path="DoodleClub_home.png")
    h.locator("#name").fill("خالد")
    h.locator("#create").click()
    h.locator(".code").wait_for()
    code = h.locator(".code").inner_text()
    for i, page in enumerate((a, d)):
        page.locator("#name").fill("لاعب " + str(i))
        page.locator("#room").fill(code)
        page.locator("#join").click()
        page.locator(".code").wait_for()
    t.locator("#room").fill(code)
    t.locator("#watch").click()
    t.locator(".code").wait_for()
    h.locator("#start").wait_for()
    h.screenshot(path="DoodleClub_lobby.png")
    h.locator("#settings").click()
    h.locator("dialog summary").click()
    h.locator("#cat").fill("فئة")
    h.locator("#words").fill("دلة، فنجال، تمر")
    h.locator("#saveCat").click()
    h.wait_for_function("state.settings.category==='فئة'")
    h.locator("#start").click()
    h.locator(".portrait").wait_for()
    assert not t.locator(".portrait").count()
    h.wait_for_timeout(1600)
    h.screenshot(path="DoodleClub_reveal.png")
    a.locator("canvas").wait_for()
    t.locator("canvas").first.wait_for()
    assert t.locator("canvas").count() == 3
    a.screenshot(path="DoodleClub_mobile.png")
    rect = a.locator("canvas").bounding_box()
    a.touchscreen.tap(rect["x"] + 70, rect["y"] + 60)
    a.wait_for_function("Object.values(state.boards)[0].length>0")
    a.set_viewport_size({"width": 844, "height": 390})
    a.wait_for_function("document.querySelector('canvas').width>900")
    a.set_viewport_size({"width": 390, "height": 844})
    a.wait_for_timeout(200)
    box = a.locator("canvas").bounding_box()
    a.mouse.move(box["x"] + 35, box["y"] + 70)
    a.mouse.down()
    a.mouse.move(box["x"] + 160, box["y"] + 120, steps=12)
    a.mouse.up()
    t.wait_for_timeout(500)
    assert t.locator("canvas").evaluate_all(
        '(cs)=>cs.some(c=>c.getContext("2d").getImageData(0,0,900,600).data.some((v,i)=>i%4===3&&v>0))'
    )
    t.screenshot(path="DoodleClub_tv.png")
    for page in (h, a, d):
        page.locator("#done").click()
    for page in (h, a, d):
        page.locator("[data-vote]").first.click()
    t.locator(".winner").wait_for()
    assert "خالد" not in t.locator("main").inner_text()
    assert not errors, errors
    b.close()
    print(
        "PASS: Chromium desktop/mobile viewport, drawing, live TV, vote, no JS errors"
    )
