"""Optional end-to-end browser check (Python Playwright). Run against a running server on an EMPTY database:
   BASE_URL=http://localhost:3000 python3 tests/e2e/browser_check.py
Not part of `npm test`; the project itself has no Python dependency."""
import os as _os; _os.makedirs("/tmp/review-tracker-shots", exist_ok=True)
from playwright.sync_api import sync_playwright
import json
import os
B = os.environ.get("BASE_URL", "http://localhost:3000")
results = []
def check(name, ok, extra=""):
    results.append((name, bool(ok), extra)); print(("PASS " if ok else "FAIL ") + name + (f"  [{extra}]" if extra else ""))

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1366, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    # ---------- Developer dashboard ----------
    page.goto(B + "/")
    page.wait_for_selector("#recent-list .recent-title")
    check("dev: page loads with recent submissions", page.locator("#recent-list .recent-item").count() == 3)
    page.screenshot(path="/tmp/review-tracker-shots/dev-desktop.png", full_page=True)

    page.click("#submit-btn")
    check("dev: empty form shows 3 field errors", all(page.locator(f"#{f}-error").inner_text().strip() for f in ["title","github_url","summary"]))
    page.fill("#title", "   ")
    page.fill("#github_url", "https://gitlab.com/x/y")
    page.fill("#summary", "   ")
    page.click("#submit-btn")
    check("dev: whitespace title rejected", "required" in page.locator("#title-error").inner_text().lower())
    check("dev: invalid GitHub URL rejected", "valid github" in page.locator("#github_url-error").inner_text().lower())
    check("dev: whitespace summary rejected", "required" in page.locator("#summary-error").inner_text().lower())
    page.screenshot(path="/tmp/review-tracker-shots/dev-errors.png", full_page=True)

    posts = []
    page.on("request", lambda r: posts.append(r.url) if r.method == "POST" and "/api/submissions" in r.url else None)
    page.fill("#title", "Browser E2E Project")
    page.fill("#github_url", "https://github.com/e2e-user/browser-e2e")
    page.fill("#summary", "Submitted from the automated browser test run.")
    page.dblclick("#submit-btn")           # accidental double click
    page.wait_for_selector(".toast-success")
    page.wait_for_timeout(400)
    check("dev: double-click sends exactly one POST", len(posts) == 1, f"posts={len(posts)}")
    check("dev: success toast shown", "Submission received" in page.locator(".toast-success").first.inner_text())
    check("dev: form cleared after submit", page.input_value("#title") == "")
    check("dev: new item appears as Pending in recent list", page.locator("#recent-list .recent-item").first.inner_text().find("Pending") > -1)
    page.screenshot(path="/tmp/review-tracker-shots/dev-success.png")

    # ---------- Reviewer dashboard ----------
    page.goto(B + "/reviewer")
    page.wait_for_selector("table.table tbody tr")
    check("rev: shows 4 submissions", page.locator("tbody tr").count() == 4)
    check("rev: newest first", "Browser E2E Project" in page.locator("tbody tr").first.inner_text())
    page.screenshot(path="/tmp/review-tracker-shots/rev-desktop.png", full_page=True)

    # filters
    page.click("button.chip:has-text('Approved')")
    check("rev: Approved filter", page.locator("tbody tr").count() == 1)
    page.click("button.chip:has-text('Changes Requested')")
    check("rev: Changes Requested filter", page.locator("tbody tr").count() == 1 and "rate limiting" in page.locator("tbody tr").inner_text())
    page.click("button.chip:has-text('Pending')")
    check("rev: Pending filter", page.locator("tbody tr").count() == 2)
    page.click("button.chip:has-text('All')")
    page.fill("#search", "inventory")
    check("rev: search by title", page.locator("tbody tr").count() == 1)
    page.fill("#search", "zzzz-nothing")
    check("rev: empty state on no match", "No matching submissions" in page.locator("#list").inner_text())
    page.fill("#search", "")

    # approve
    row = page.locator("tbody tr", has_text="Browser E2E Project")
    row.get_by_role("button", name="Approve Browser E2E Project").click()
    page.wait_for_selector(".toast-success")
    check("rev: approve updates status immediately", "Approved" in page.locator("tbody tr", has_text="Browser E2E Project").locator(".badge").inner_text())
    check("rev: approve toast", "Submission approved" in page.locator(".toast-success").first.inner_text())

    # request changes — empty + whitespace blocked
    row = page.locator("tbody tr", has_text="Customer Portal Redesign")
    row.get_by_role("button", name="Request changes for Customer Portal Redesign").click()
    check("rev: modal opens", page.locator("#modal").is_visible())
    patches = []
    page.on("request", lambda r: patches.append(r.url) if r.method == "PATCH" else None)
    page.click("#modal-submit")
    check("rev: empty feedback blocked in UI", "required" in page.locator("#feedback-error").inner_text().lower() and len(patches) == 0)
    page.fill("#feedback", "   \n  ")
    page.click("#modal-submit")
    check("rev: whitespace feedback blocked in UI", "required" in page.locator("#feedback-error").inner_text().lower() and len(patches) == 0)
    page.screenshot(path="/tmp/review-tracker-shots/rev-modal.png")
    page.fill("#feedback", "Please add accessibility labels to the form.")
    page.click("#modal-submit")
    page.wait_for_selector("#modal", state="hidden")
    r2 = page.locator("tbody tr", has_text="Customer Portal Redesign")
    check("rev: changes requested status shown", "Changes Requested" in r2.locator(".badge").inner_text())
    check("rev: feedback displayed in list", "accessibility labels" in r2.inner_text())

    # persistence in the UI after reload
    page.reload(); page.wait_for_selector("tbody tr")
    r2 = page.locator("tbody tr", has_text="Customer Portal Redesign")
    check("rev: state survives page reload", "Changes Requested" in r2.inner_text() and "accessibility labels" in r2.inner_text())
    check("rev: stat cards correct", page.locator(".stat-value").all_inner_texts() == ["4","0","2","2"], str(page.locator(".stat-value").all_inner_texts()))

    # server-down error state
    page.route("**/api/submissions", lambda route: route.abort())
    page.click("#refresh-btn")
    page.wait_for_selector(".state.error")
    check("rev: error state with retry when API unreachable", page.locator(".state.error button").count() == 1)
    page.unroute("**/api/submissions")
    page.click(".state.error button"); page.wait_for_selector("tbody tr")
    check("rev: retry recovers", page.locator("tbody tr").count() == 4)

    # ---------- Mobile ----------
    m = br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2).new_page()
    m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(B + "/reviewer"); m.wait_for_selector("tbody tr")
    overflow = m.evaluate("document.documentElement.scrollWidth > window.innerWidth")
    check("mobile: reviewer has no horizontal overflow", not overflow)
    check("mobile: sidebar hidden, toggle visible", m.locator("#nav-toggle").is_visible() and not m.locator("#sidebar").bounding_box()["x"] > -1)
    m.screenshot(path="/tmp/review-tracker-shots/rev-mobile.png")
    m.click("#nav-toggle"); m.wait_for_timeout(350)
    m.screenshot(path="/tmp/review-tracker-shots/rev-mobile-nav.png")
    m.goto(B + "/"); m.wait_for_selector("#recent-list .recent-title")
    check("mobile: developer has no horizontal overflow", not m.evaluate("document.documentElement.scrollWidth > window.innerWidth"))
    m.screenshot(path="/tmp/review-tracker-shots/dev-mobile.png", full_page=True)

    # tablet
    t = br.new_context(viewport={"width": 820, "height": 1100}).new_page()
    t.goto(B + "/reviewer"); t.wait_for_selector("tbody tr")
    check("tablet: no horizontal page overflow", not t.evaluate("document.documentElement.scrollWidth > window.innerWidth"))
    t.screenshot(path="/tmp/review-tracker-shots/rev-tablet.png")

    check("no browser console/page errors", not errors, "; ".join(errors)[:200])
    br.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} browser checks passed")
