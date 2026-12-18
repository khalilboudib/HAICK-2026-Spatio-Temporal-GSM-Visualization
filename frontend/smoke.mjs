import { readFile } from "node:fs/promises"
import { chromium } from "playwright-core"
import assert from "node:assert/strict"
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--enable-unsafe-swiftshader"],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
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
  await page.mouse.click(500, 210)
  await page.locator(".inspect").waitFor()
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
  await page.locator(".back").click()
  await page.getByText("7D", { exact: true }).click()
  await page.getByLabel("H3 resolution").selectOption("6")
  await page.getByLabel("Map metric").selectOption("2")
  await page.locator(".hotspot").first().waitFor()
  const downloaded = page.waitForEvent("download")
  await page.locator(".export").click()
  assert.match((await downloaded).suggestedFilename(), /gsm-h3-6/)
  await page.getByText("Patterns", { exact: true }).click()
  await shot("patterns")
  await page.locator(".anomalies button").first().click()
  await page.locator(".outlierKey").waitFor()
  assert.equal(
    await page.getByLabel("Start day").inputValue(),
    await page.getByLabel("End day").inputValue(),
  )
  await page.getByText("Forecast", { exact: true }).click()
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
  await shot("forecast")
  await page.locator(".fan").scrollIntoViewIfNeeded()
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
  await shot("mobile-forecast")
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText("Explorer", { exact: true }).click()
  await shot("mobile")
  assert.equal(await page.locator(".notice").count(), 0)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
