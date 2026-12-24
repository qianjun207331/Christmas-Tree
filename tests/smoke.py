"""Run with Playwright against npm run preview."""

from playwright.sync_api import expect, sync_playwright


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 390, "height": 600}, is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    page.route("https://**", lambda route: route.abort())
    page.add_init_script("""
        window.__cameraRequests = 0;
        navigator.mediaDevices.getUserMedia = async () => {
            window.__cameraRequests += 1;
            throw new DOMException("Camera denied", "NotAllowedError");
        };
    """)

    with page.expect_response(lambda response: response.url.endswith("/photos/gifts.png") and response.ok):
        page.goto("http://127.0.0.1:4173/")

    expect(page.locator("canvas").first).to_be_visible()
    expect(page.locator(".hero-title h1")).to_contain_text("CHRISTMAS")
    expect(page.locator(".hero-title h1")).to_contain_text("MEMORIES")
    expect(page.locator(".hero-eyebrow")).to_have_text("A TREE FULL OF LOVE")
    expect(page.locator(".memory-count")).to_have_text("300")
    expect(page.locator(".debug")).to_have_count(0)

    title = page.locator(".hero-title").bounding_box()
    controls = page.locator(".scene-controls").bounding_box()
    memories_panel = page.locator(".memories-panel").bounding_box()
    assert title["x"] >= 0 and title["x"] + title["width"] <= 390
    assert controls["x"] >= 0 and controls["x"] + controls["width"] <= 390
    assert memories_panel["x"] >= 0 and memories_panel["x"] + memories_panel["width"] <= 390
    assert controls["y"] + controls["height"] <= memories_panel["y"] + 0.5
    assert page.evaluate("window.__cameraRequests") == 0

    camera = page.locator(".camera-toggle")
    expect(camera).to_have_text("Enable Camera")
    camera.click()
    expect(camera).to_have_text("Turn Camera Off")
    expect(page.locator(".camera-hint")).to_contain_text("Camera unavailable", timeout=60_000)
    assert page.evaluate("window.__cameraRequests") == 1
    camera.click()
    expect(camera).to_have_text("Enable Camera")
    expect(page.locator(".camera-hint")).to_have_count(0)

    page.keyboard.press("Tab")
    memories = page.get_by_role("button", name="Open Memories 300")
    expect(memories).to_be_focused()
    page.keyboard.press("Enter")
    preview = page.get_by_role("dialog", name="Photo preview")
    expect(preview.locator("img")).to_have_attribute("src", "/photos/gifts.png")
    expect(preview.locator(".memory-story h2")).to_have_text("The Gift of Presence")
    page.wait_for_function("document.querySelector('.memory-frame img').naturalWidth > 0")
    page.keyboard.press("ArrowRight")
    expect(preview.locator("img")).to_have_attribute("src", "/photos/wreath.png")
    expect(preview.locator(".memory-story h2")).to_have_text("A Circle of Warmth")
    page.keyboard.press("Escape")
    expect(preview).not_to_be_visible()
    expect(memories).to_be_focused()

    page.keyboard.press("Tab")
    toggle = page.locator(".scene-controls .primary")
    expect(toggle).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.get_by_role("button", name="Assemble Tree")).to_be_visible()
    deer = page.locator(".scene-controls .accent")
    expect(deer).to_be_disabled()
    page.get_by_role("button", name="Assemble Tree").click()
    expect(page.get_by_role("button", name="Disperse")).to_be_visible()
    magic = page.locator(".scene-controls .magic")
    magic.click()
    expect(magic).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".deer-status")).to_have_text("✦ MAGIC REINDEER")
    deer.click()
    expect(deer).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".deer-status")).to_have_class("deer-status visible magic")
    assert not errors, errors
