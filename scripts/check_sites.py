"""Optional Playwright smoke test of local builds, including offline map fallback."""

import os
from pathlib import Path
from tempfile import gettempdir

from playwright.sync_api import sync_playwright


def check(page, width):
    page.set_viewport_size(dict(width=width, height=875))
    page.goto("http://127.0.0.1:8788/")
    page.locator(".guide-list").wait_for()
    page.screenshot(path=Path(gettempdir()) / f"guide-{width}.png")
    page.locator('.guide-list a[href*="signals"]').click()
    page.get_by_role("heading", name="Signals and bumps", exact=True).first.wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto("http://127.0.0.1:8787/")
    page.locator(".comparison").wait_for()
    assert page.locator("#choices button").count() == 3
    page.wait_for_timeout(400)
    page.screenshot(path=Path(gettempdir()) / f"planner-{width}.png")
    page.locator(".bottleneck").click()
    page.locator("#inspect .close").click()
    page.select_option("#period", "forecast")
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
        page.goto("http://127.0.0.1:8787/")
        page.click("#fresh")
        page.get_by_text("Stale feed").wait_for()
        assert page.locator("#city option").count() >= 5
        print("Empty archive and refresh failure passed")
        browser.close()
        assert not errors, errors
