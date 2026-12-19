import { readFile } from "node:fs/promises"
import { chromium } from "playwright-core"
import assert from "node:assert/strict"
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--enable-unsafe-swiftshader"],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 850 },
    colorScheme: "dark",
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on("pageerror", (e) => {
    errors.push(e)
    console.log(e)
  })
  page.on("console", (e) => {
    if (["error", "warning"].includes(e.type()))
      console.log(e.text().slice(0, 400))
    if (e.text().includes("Worker failed")) errors.push(e.text())
  })
  await page.route("**/*", (r) =>
    r.request().url().startsWith("http") &&
    !r.request().url().startsWith("http://127.0.0.1:5173/")
      ? r.abort()
      : r.continue(),
  )
  await page.goto("http://127.0.0.1:5173/")
  const shot = async (name) => {
    await page.waitForTimeout(1100)
    await page.screenshot({ path: "/tmp/atlas-" + name + ".png" })
  }
  await shot("home")
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "light",
  )
  await shot("light-home")
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "dark",
  )
  await page.getByRole("button", { name: "Data notes" }).click()
  await page.getByRole("dialog", { name: "What the fleet recorded" }).waitFor()
  await shot("notes")
  await page.keyboard.press("Escape")
  assert.ok(
    await page
      .locator(".atlas canvas")
      .evaluateAll(
        (els) => els.length >= 2 && els.every((e) => e.height > 300),
      ),
  )
  // Hit-test actual plotted cells instead of assuming a fixed sidebar width.
  const map = await page.locator(".atlas").boundingBox()
  for (const offset of [0, 5, 11, 20, 32, 48]) {
    const x = map.x + map.width * 0.5 + offset
    const y = map.y + map.height * 0.35
    await page.mouse.move(x, y)
    await page.waitForTimeout(150)
    if (await page.locator(".tip").count()) {
      await page.mouse.click(x, y)
      break
    }
  }
  await page.locator(".inspect").waitFor()
  await page.getByTitle("Reset view").click()
  await page.keyboard.press("/")
  const search = page.getByLabel("Find town or H3 zone")
  assert.ok(await search.evaluate((el) => document.activeElement === el))
  await search.fill("Algiers")
  await page.locator(".results button").first().click()
  await page.getByTitle("Expand map").click()
  assert.equal((await page.locator(".atlas").boundingBox()).width, 1360)
  await page.keyboard.press("Escape")
  await page.getByTitle("Reset view").click()
  const chart = await page.locator(".timeline canvas").boundingBox()
  const y = chart.y + chart.height - 11
  await page.mouse.move(chart.x + chart.width * 0.3, y)
  await page.mouse.down()
  await page.mouse.move(chart.x + chart.width * 0.5, y, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(350)
  assert.notEqual(await page.getByLabel("Start day").inputValue(), "2024-03-01")
  await page.getByText("30D", { exact: true }).click()
  await page.getByLabel("Start day").fill("2023-11-01")
  await page.getByLabel("End day").fill("2023-11-30")
  await page
    .locator(".tops")
    .getByText("No Logged Events (Unobserved or ≥30% Signal)", { exact: true })
    .waitFor()
  await page.getByText("30D", { exact: true }).click()
  await page.getByTitle("Toggle 3D").click()
  await page.getByTitle("Reset view").click()
  await page.locator(".hotspot").first().click()
  await page.locator(".interval").first().click()
  await shot("inspect")
  await page.locator(".interval").first().click()
  assert.equal(await page.locator(".details").count(), 0)
  const inspected = await page.locator(".inspect code").innerText()
  await page.locator(".interval").first().click()
  await page.getByLabel("Map metric").selectOption("3")
  assert.equal(await page.locator(".details").count(), 0)
  assert.match(
    await page.locator(".timelineScope").innerText(),
    /Entire fleet, gps flags/i,
  )
  await page.getByLabel("Start day").fill("2023-11-01")
  await page.getByLabel("End day").fill("2023-11-30")
  await page
    .getByText("No records for this zone on the selected dates.")
    .waitFor()
  assert.equal(await page.locator(".inspect code").innerText(), inspected)
  await shot("empty-zone")
  await page.getByText("30D", { exact: true }).click()
  await page.locator(".interval").first().waitFor()
  assert.equal(await page.locator(".inspect code").innerText(), inspected)
  await page.locator(".back").click()
  await page.getByText("7D", { exact: true }).click()
  await page.getByLabel("H3 resolution").selectOption("6")
  await page.getByRole("button", { name: /Logged hours/ }).click()
  await page.locator(".hotspot").first().waitFor()
  const downloaded = page.waitForEvent("download")
  await page.locator(".export").click()
  assert.match((await downloaded).suggestedFilename(), /gsm-h3-6/)
  await page.getByText("Patterns", { exact: true }).click()
  await shot("patterns")
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  await shot("light-patterns")
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  assert.ok(page.url().includes("metric=hours"))
  await page.goBack()
  await page.locator(".atlas").waitFor()
  await page.goForward()
  await page.locator(".calendar").waitFor()
  await page.locator(".anomalies button").first().click()
  await page.locator(".outlierKey").waitFor()
  assert.equal(
    await page.getByLabel("Start day").inputValue(),
    await page.getByLabel("End day").inputValue(),
  )
  await page.getByText("Forecast", { exact: true }).click()
  await shot("outlook")
  await page.getByLabel("Forecast region").selectOption({ index: 1 })
  await page.getByRole("button", { name: "Median duration" }).click()
  await page.locator(".forecastDays button").nth(5).click()
  await page.locator(".watchRows button").first().click()
  await page.locator(".review .warning").waitFor()
  const week = page.waitForEvent("download")
  await page.getByText("Export week").click()
  assert.match((await week).suggestedFilename(), /forecast-minutes/)
  const csv = await readFile(await (await week).path(), "utf8")
  const rows = csv.trim().split("\n").slice(1)
  assert.equal(
    rows.length,
    7 * (await page.locator(".watchRows button").count()),
  )
  assert.ok(rows.some((row) => row.includes(",true,")))
  const zone = await page.getByLabel("Forecast region").inputValue()
  assert.equal(new URL(page.url()).searchParams.get("region"), zone)
  await page.reload()
  await page.locator(".review .warning").waitFor()
  assert.equal(await page.getByLabel("Forecast region").inputValue(), zone)
  await shot("forecast")
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  await shot("light-forecast")
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  await page.locator(".fan").evaluate((el) => el.scrollIntoView())
  await shot("fan")
  assert.match(
    await page.locator(".review").innerText(),
    /mean absolute error of [0-9.]+ min/,
  )
  await page.getByText("Inspect 84-day history").click()
  await page.locator(".interval").first().waitFor()
  assert.equal(await page.getByLabel("H3 resolution").inputValue(), "5")
  await page.getByText("Forecast", { exact: true }).click()
  await page.getByRole("button", { name: "Event starts" }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  await shot("light-mobile-forecast")
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  await shot("mobile-forecast")
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await page.getByRole("button", { name: "Review zones" }).click()
  assert.ok(
    await page
      .locator(".watch")
      .evaluate((el) => el.getBoundingClientRect().top < 2),
  )
  await page.getByText("Explorer", { exact: true }).click()
  await shot("mobile-inspect")
  await page.goto("http://127.0.0.1:5173/")
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "dark",
  )
  await page.getByRole("button", { name: "Switch to light mode" }).click()
  await page.reload()
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "light",
  )
  await page.getByRole("button", { name: "Switch to dark mode" }).click()
  await page.locator(".hotspot").first().waitFor()
  await shot("mobile")
  assert.equal(await page.locator(".notice").count(), 0)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await page.getByLabel("Map metric").selectOption("2")
  assert.match(
    await page.locator('.metricList button[aria-pressed="true"]').innerText(),
    /Logged hours/,
  )
  await page.getByTitle("Previous reporting day").click()
  assert.equal(await page.getByLabel("End day").inputValue(), "2024-02-29")
  await page.getByTitle("Next reporting day").click()
  assert.equal(await page.getByLabel("Start day").inputValue(), "2024-03-01")
  await page.getByRole("button", { name: "Play days" }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('input[aria-label="Start day"]').value !==
      "2024-03-01",
  )
  await page.getByRole("button", { name: "Pause" }).click()
  await page.getByText("30D", { exact: true }).click()
  await page.getByText("Patterns", { exact: true }).click()
  await shot("mobile-patterns")
  await page.getByTitle("Earlier weeks").click()
  await page.getByTitle("Later weeks").click()
  await page.getByRole("button", { name: "All dates" }).click()
  await page.getByRole("button", { name: "Show 8 weeks" }).click()
  for (const width of [320, 768, 960, 1024, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    for (const name of ["Patterns", "Forecast", "Explorer"]) {
      await page.getByRole("link", { name, exact: true }).click()
      await page
        .locator(
          name === "Explorer"
            ? ".hotspot"
            : name === "Patterns"
              ? ".calendar"
              : ".review",
        )
        .first()
        .waitFor()
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        name + " at " + width,
      )
      const clipped = await page
        .locator(
          ".timeline,.summary,.review,.projections,.forecastDays,nav,.watchRows,.mapKey",
        )
        .evaluateAll((nodes) =>
          nodes
            .filter((el) => el.scrollWidth - el.clientWidth > 2)
            .map((el) => el.className),
        )
      assert.deepEqual(
        clipped,
        [],
        name + " at " + width + " overflowed " + clipped,
      )
    }
  }
  await page.route("**/api/cells?*", (route) =>
    route.fulfill({ status: 503, body: "Unavailable" }),
  )
  await page.getByLabel("H3 resolution").selectOption("6")
  await page.locator(".tops [role=alert]").waitFor()
  assert.match(await page.locator(".notice").innerText(), /unavailable/)
  assert.equal(await page.getByText(/No Logged Events/).count(), 0)
  await shot("data-error")
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
