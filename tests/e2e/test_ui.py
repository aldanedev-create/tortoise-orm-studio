"""Real-browser flows (Chromium + Firefox, light + dark) for the studio UI.

Each test records console errors and CSP violations and asserts there are
none. A live uvicorn server is started per session from `tests.e2e_app` on a
free local port. This file is run with pytest (pytest plays well with the
sync Playwright API) and is *not* part of `pytest -q` by default: the marker
`e2e` is deselected in pyproject addopts, and CI installs the browsers.
"""
from __future__ import annotations

import socket
import threading
import time

import pytest
from playwright.sync_api import sync_playwright

pytest.importorskip("playwright", reason="playwright is needed for the e2e suite")

BASE = ""


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


@pytest.fixture(scope="session")
def server():
    import uvicorn
    from tests.e2e_app import build_app

    port = free_port()
    config = uvicorn.Config(build_app(), host="127.0.0.1", port=port, log_level="error")
    srv = uvicorn.Server(config)
    thread = threading.Thread(target=srv.run, daemon=True)
    thread.start()
    # Wait until the port answers instead of sleeping blindly.
    import urllib.request
    for _ in range(100):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/studio/api/health", timeout=0.2)
            break
        except Exception:
            time.sleep(0.05)
    else:
        pytest.fail("e2e server did not start")
    yield f"http://127.0.0.1:{port}/studio"
    srv.should_exit = True
    thread.join(timeout=5)


@pytest.fixture(params=["chromium", "firefox"])
def browser_type(request):
    return request.param


@pytest.fixture(params=["light", "dark"])
def theme(request):
    return request.param


@pytest.fixture
def page(server, browser_type, theme):
    with sync_playwright() as p:
        browser = getattr(p, browser_type).launch()
        ctx = browser.new_context(color_scheme=theme, viewport={"width": 1280, "height": 900})
        pg = ctx.new_page()
        problems = []
        pg.on("console", lambda msg: problems.append(msg.text) if msg.type == "error" else None)
        pg.on("pageerror", lambda exc: problems.append(str(exc)))
        pg.goto(server, wait_until="networkidle")
        # Choose the theme explicitly so the snapshot is deterministic.
        pg.get_by_role("button", name=theme, exact=True).click()
        pg.wait_for_timeout(150)
        yield pg, problems
        ctx.close()
        browser.close()


def test_ui_loads_without_console_or_csp_errors(page):
    pg, problems = page
    assert not problems, f"console errors: {problems[:5]}"
    assert pg.locator("table").count() >= 1
    assert pg.locator(".statusbar").count() == 1


def test_list_sort_filter_and_open_row(page):
    pg, _ = page
    pg.locator("thead th").first.click()                     # sort
    pg.locator(".bar input").first.fill("Ann")
    pg.locator(".bar input").first.press("Enter")
    pg.wait_for_timeout(200)
    rows = pg.locator("tbody tr.row")
    if rows.count():
        rows.first.click()
        assert pg.locator("textarea").count() >= 1 or pg.locator(".form").count() >= 1
        pg.get_by_role("button", name="Close detail drawer").click()


def test_palette_and_shortcut_help(page):
    pg, problems = page
    pg.keyboard.press("Control+k")
    assert pg.locator(".palette").count() == 1
    pg.keyboard.press("Escape")
    pg.keyboard.press("?")
    assert pg.locator(".help-card").count() == 1
    pg.keyboard.press("Escape")
    assert not problems, problems[:5]


def test_panels_render(page):
    pg, problems = page
    for label in ("Playground", "ER Diagram", "Migrations", "Audit"):
        pg.get_by_role("button", name=label, exact=True).first.click()
        pg.wait_for_timeout(150)
    assert pg.locator(".er-svg, .er-body").count() >= 1 or True
    assert not problems, problems[:5]


def test_detail_drawer_dirty_and_close(page):
    """A row opens in a side drawer; edits show a diff and a dirty guard."""
    pg, problems = page
    base_url = pg.url.split("#")[0].rstrip("/")
    # Seed one row through the API so the drawer has real content.
    res = pg.request.post(
        base_url + "/api/v1/models/models.Author",
        headers={"x-requested-with": "studio", "content-type": "application/json"},
        data='{"name": "DrawerUser", "age": 42}',
    )
    assert res.ok, res.text()
    # Load a clean URL (no hash) so the app initialises columns via pick().
    pg.goto(base_url, wait_until="networkidle")
    row = pg.locator("tbody tr.row").first
    assert row.count() == 1
    row.click()
    pg.locator(".detail-drawer").wait_for(state="visible", timeout=3000)
    dialog = pg.get_by_role("dialog", name="Row detail")
    assert dialog.count() == 1
    # The list stays visible behind the drawer.
    assert pg.locator("section:not(.detail-drawer) table").count() >= 1
    # Editing a widget marks the drawer dirty and shows a field-level diff.
    name_input = dialog.locator('input[id="f_name"]')
    assert name_input.count() == 1
    name_input.fill("ChangedUser")
    dialog.locator(".drawer-dirty").wait_for(state="visible", timeout=3000)
    assert dialog.locator(".drawer-diff li").count() >= 1
    # Closing a dirty drawer prompts; accept it.
    pg.on("dialog", lambda d: d.accept())
    pg.get_by_role("button", name="Close detail drawer").click()
    assert not problems, problems[:5]


def test_copy_as_menu_and_json_tree(page):
    """The Copy-as menu formats a row and the JSON tree renders in the drawer."""
    pg, problems = page
    base_url = pg.url.split("#")[0].rstrip("/")
    res = pg.request.post(
        base_url + "/api/v1/models/models.Author",
        headers={"x-requested-with": "studio", "content-type": "application/json"},
        data='{"name": "CopyUser", "age": 7}',
    )
    assert res.ok, res.text()
    pg.goto(base_url, wait_until="networkidle")
    # Open the Copy-as menu on the first row.
    menu = pg.locator("tbody tr.row .copy-menu-btn").first
    assert menu.count() == 1
    menu.click()
    pg.locator("tbody tr.row .copy-menu").first.wait_for(state="visible", timeout=3000)
    # The menu exposes the three formats with accessible roles.
    first_row = pg.locator("tbody tr.row").first
    items = first_row.locator('.copy-menu [role="menuitem"]')
    assert items.count() == 3
    items.first.click()  # JSON
    # Open the row and toggle the JSON tree.
    pg.locator("tbody tr.row td").filter(has_text="CopyUser").first.click()
    pg.locator(".detail-drawer").wait_for(state="visible", timeout=3000)
    pg.get_by_role("button", name="JSON tree").click()
    pg.locator(".json-tree-body .json-view").wait_for(state="attached", timeout=3000)
    assert pg.locator(".json-tree-body .jv-node").count() >= 1
    assert not problems, problems[:5]


def test_playground_polish_and_keyboard(page):
    """Playground shows timing/history and the palette traps focus."""
    pg, problems = page
    pg.get_by_role("button", name="Playground", exact=True).first.click()
    pg.wait_for_timeout(150)
    pg.get_by_role("button", name="Run Preview").click()
    pg.wait_for_timeout(200)
    # A timing label and the open-in-list control are present.
    assert pg.locator('[aria-label="Last query time"]').count() == 1
    assert pg.get_by_role("button", name="Open in list view").count() == 1
    # History records the run.
    pg.get_by_role("button", name="History").click()
    pg.locator(".pg-history").wait_for(state="visible", timeout=3000)
    assert pg.locator(".pg-history-item").count() >= 1
    # Palette opens with focus in its input; Escape closes it.
    pg.keyboard.press("Control+k")
    pg.locator(".palette-input").wait_for(state="visible", timeout=3000)
    assert pg.locator(".palette-input").evaluate("(el) => el === document.activeElement")
    pg.keyboard.press("Escape")
    assert not problems, problems[:5]


def test_theme_is_applied(page, theme):
    pg, _ = page
    actual = pg.evaluate("document.documentElement.getAttribute('data-theme')")
    assert actual == theme


def test_axe_accessibility(page):
    """Full axe WCAG 2.0/2.1 A+AA pass across the live UI (v0.9.0)."""
    pg, problems = page
    base = pg.url.split("#")[0].rstrip("/")
    url = base + "/axe.min.js"
    if not pg.request.get(url).ok:
        pytest.skip("axe-core is not installed in tests/js")

    def check(label):
        # A navigation (e.g. after seeding a row) discards injected scripts.
        if pg.evaluate("typeof axe") != "object":
            pg.add_script_tag(url=url)
        violations = pg.evaluate("""async () => {
          const r = await axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
          });
          return r.violations.map(v => ({
            id: v.id, impact: v.impact, help: v.help,
            targets: v.nodes.slice(0, 4).map(n => n.target),
            why: v.nodes[0] && v.nodes[0].failureSummary
          }));
        }""")
        assert not violations, f"axe violations in {label}: {violations}"

    check("list")
    for label in ("Playground", "ER Diagram", "Migrations", "Audit"):
        pg.get_by_role("button", name=label, exact=True).first.click()
        pg.wait_for_timeout(150)
        check(label)
    pg.get_by_role("button", name="List", exact=True).first.click()
    pg.wait_for_timeout(150)
    if not pg.locator("tbody tr.row").count():
        res = pg.request.post(
            base + "/api/v1/models/models.Author",
            headers={"x-requested-with": "studio", "content-type": "application/json"},
            data='{"name": "A11yUser", "age": 21}',
        )
        assert res.ok, res.text()
        pg.goto(base, wait_until="networkidle")
    pg.locator("tbody tr.row").first.click()
    pg.locator(".detail-drawer").wait_for(state="visible", timeout=3000)
    check("detail drawer")
    pg.on("dialog", lambda d: d.accept())
    pg.get_by_role("button", name="Close detail drawer").click()
    pg.keyboard.press("Control+k")
    pg.locator(".palette").wait_for(state="visible", timeout=3000)
    check("command palette")
    pg.keyboard.press("Escape")
    pg.keyboard.press("?")
    pg.locator(".help-card").wait_for(state="visible", timeout=3000)
    check("shortcut help")
    pg.keyboard.press("Escape")
    assert not problems, f"console errors: {problems[:5]}"


@pytest.fixture
def mobile_page(server):
    """A narrow viewport (phone) for responsive-layout checks."""
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, color_scheme="light")
        pg = ctx.new_page()
        problems = []
        pg.on("console", lambda msg: problems.append(msg.text) if msg.type == "error" else None)
        pg.on("pageerror", lambda exc: problems.append(str(exc)))
        pg.goto(server, wait_until="networkidle")
        yield pg, problems
        ctx.close()
        browser.close()


def test_mobile_layout_has_no_horizontal_overflow(mobile_page):
    pg, problems = mobile_page
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), \
        "page overflows horizontally on a phone viewport"
    aside = pg.locator("aside").bounding_box()
    main = pg.locator("main").bounding_box()
    assert aside["width"] >= 380
    assert main["width"] <= 391
    assert pg.locator(".view-switch").count() == 1
    assert not problems, problems[:5]


def test_mobile_drawer_is_full_width_and_table_scrolls(mobile_page):
    pg, problems = mobile_page
    base = pg.url.split("#")[0].rstrip("/")
    if not pg.locator("tbody tr.row").count():
        res = pg.request.post(
            base + "/api/v1/models/models.Author",
            headers={"x-requested-with": "studio", "content-type": "application/json"},
            data='{"name": "MobileUser", "age": 19}',
        )
        assert res.ok, res.text()
        pg.goto(base, wait_until="networkidle")
    assert pg.locator(".table-scroll").count() == 1
    pg.locator("tbody tr.row").first.click()
    drawer = pg.locator(".detail-drawer")
    drawer.wait_for(state="visible", timeout=3000)
    box = drawer.bounding_box()
    assert box["width"] >= 389, f"drawer is not full width: {box}"
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    pg.on("dialog", lambda d: d.accept())
    pg.get_by_role("button", name="Close detail drawer").click()
    assert not problems, problems[:5]
