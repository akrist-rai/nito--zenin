"""Optional Playwright smoke test of local builds, including offline map fallback."""

import json
import os
from pathlib import Path
from tempfile import gettempdir

from playwright.sync_api import sync_playwright


APP = os.getenv("NITO_APP_URL", "http://127.0.0.1:8787/").rstrip("/") + "/"
GUIDE = os.getenv("NITO_GUIDE_URL", "http://127.0.0.1:8788/").rstrip("/") + "/"


def check(page, width):
    page.set_viewport_size(dict(width=width, height=875))
    page.goto(GUIDE)
    page.locator('.guide-list a[href*="/docs/signals"], article.post li a[href*="/docs/signals"]').first.wait_for()
    combined = page.locator("article.post").count() > 0 and page.locator(".guide-list").count() == 0
    page.evaluate("document.fonts.ready")
    page.screenshot(path=Path(gettempdir()) / f"guide-{width}.png")
    if combined:
        links = page.locator('article.post li a[href*="/docs/"]').evaluate_all(
            "(links) => links.map(a=>a.href)"
        )
        links = list(dict.fromkeys(links))  # the home page links some pages twice
        assert len(links) == 16, links
        for url in links:
            assert page.goto(url).ok
            assert page.locator("article h1").count() == 1
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), url
        page.goto(GUIDE)
    page.locator('.guide-list a[href*="/docs/signals"], article.post li a[href*="/docs/signals"]').first.click()
    page.locator("article h1").filter(has_text="Signals and bumps").first.wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(APP)
    page.locator(".comparison").wait_for()
    assert page.locator("#choices button").count() == 3
    page.wait_for_timeout(400)
    page.screenshot(path=Path(gettempdir()) / f"planner-{width}.png")
    page.locator("#split summary").click()
    assert "Actual capacity is unknown" in page.locator("#split").inner_text()
    page.locator("#split summary").click()
    page.locator(".bottleneck").click()
    page.locator("#inspect .close").click()
    page.select_option("#period", "forecast")
    page.locator(".comparison").wait_for()
    if combined:
        page.click('[data-mode="fuel"]')
        with page.expect_download() as download:
            page.click("#download")
        trip = json.loads(download.value.path().read_text())
        assert trip["metadata"]["objective"] == "fuel"
        assert trip["features"] and all(
            f["properties"]["kmh"] == f["properties"]["forecast_kmh"] for f in trip["features"]
        )
        name = page.input_value("#origin")
        page.fill("#origin", "")
        page.press("#origin", "ArrowDown")
        page.keyboard.press("Escape")
        assert page.input_value("#origin") == name
        assert page.is_hidden("#results")
        requests = []

        def directions(route):
            requests.append(route.request.url)
            route.fulfill(json={"code": "Ok", "routes": [{
                "duration": 60, "distance": 300, "geometry": trip["features"][0]["geometry"],
                "legs": [{"steps": [{"distance": 300, "maneuver": {
                    "type": "depart", "location": trip["features"][0]["geometry"]["coordinates"][0]
                }}]}]
            }]})

        page.route("https://router.project-osrm.org/**", directions)
        page.click("#showCar")
        page.locator("#loadStreet").wait_for()
        page.keyboard.press("Escape")
        assert page.is_hidden("#driving") and not requests
        page.click("#road")
        page.click("#loadStreet")
        page.click("[data-step]")
        assert len(requests) == 1
        page.click("#backToBus")
        page.locator(".comparison").wait_for()
    page.click("#trafficTab")
    page.select_option("#filter", "unusually slow")
    page.locator("#links button").first.click()
    page.locator("#inspect #startHere").wait_for()
    page.select_option("#filter", "slowRisk")
    assert page.locator("#found").inner_text()
    page.click("#signalTab")
    first = page.locator("[data-signal]").first
    node_id = first.get_attribute("data-signal")
    page.fill("#signalSearch", node_id)
    first.click()
    page.locator("[data-near]").first.wait_for()
    page.wait_for_timeout(450)
    page.screenshot(path=Path(gettempdir()) / f"signals-{width}.png")
    page.locator("[data-near]").first.click()
    page.click("#startHere")
    assert page.locator("#planner").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if width == 1400:
        for city in page.locator("#city option").all_text_contents():
            page.select_option("#city", label=city)
            page.locator(".comparison").wait_for()
            print(city, page.locator(".comparison").inner_text(), flush=True)
    page.locator(".labLink").click()
    page.locator("#vsFastest").wait_for()
    assert page.locator("#vsLogit").inner_text()  # both baselines are shown
    assert page.locator("tbody tr").count() == 5
    page.screenshot(path=Path(gettempdir()) / f"lab-{width}.png", full_page=True)
    page.select_option("#event", "shift")
    page.fill("#demand", "80")
    page.click("form button")
    page.locator("#vsFastest").wait_for()
    page.locator("#step").press("ArrowLeft")
    assert page.locator("#clock").inner_text() == "6:30"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if combined:
        page.reload()
        page.locator("#vsFastest").wait_for()
        assert page.input_value("#event") == "shift"
        assert page.input_value("#demand") == "80"
        assert page.locator("#clock").inner_text() == "6:30"
        page.fill("#demand", "0")
        page.click("form button")
        page.get_by_text("Similar total time").first.wait_for()
    print("Passed at width", width, flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE"))
        errors = []
        for width in (1400, 390):
            page = browser.new_page()
            page.set_default_timeout(12000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.route("https://**/*", lambda route: route.abort())
            check(page, width)
            page.close()
        # Simulate an empty store and a stale first fetch without contacting a feed.
        page = browser.new_page()
        page.set_default_timeout(8000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("https://**/*", lambda route: route.abort())
        page.route("**/api/cities", lambda route: route.fulfill(json=[]))
        page.route("**/collect", lambda route: route.fulfill(status=503, json={"detail": "Stale feed"}))
        page.goto(APP)
        page.click("#fresh")
        page.get_by_text("Stale feed").wait_for()
        assert page.locator("#city option").count() >= 5
        print("Empty archive and refresh failure passed")
        browser.close()
        assert not errors, errors
