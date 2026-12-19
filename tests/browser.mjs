// Run against the local workstation. BANTAY_TEST_UPLOAD=1 writes one short sample.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("tmp", { recursive: true });
const browser = await chromium.launch({ headless: true });
const p = await browser.newPage({ viewport: { width: 1366, height: 900 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (e) => {
  if (e.type() === "error") errors.push(e.text());
});
p.setDefaultTimeout(6500);
const btn = (name) => p.getByRole("button", { name, exact: true });
const click = async (name) =>
  ((await p.locator("dialog[open]").count())
    ? p.locator("dialog").getByRole("button", { name, exact: true })
    : btn(name)
  )
    .first()
    .click();
const title = async (name) =>
  p.getByTitle(name, { exact: true }).first().click();
const close = () => click("Close");
const pos = () => p.locator(".player video").evaluate((v) => v.currentTime);
try {
  await p.goto("http://127.0.0.1:3000");
  await p.waitForFunction(
    () => document.querySelector(".player video")?.currentTime > 20,
  );
  await p.waitForTimeout(700);
  await p.screenshot({ path: "tmp/review.png", fullPage: true });
  assert.equal(
    await p
      .locator(".claimchart")
      .evaluate((e) => getComputedStyle(e).boxShadow),
    "none",
  );
  const start = await pos();
  await click("Next frame");
  assert.ok(Math.abs((await pos()) - start - 1 / 24) < 0.002);
  await click("Previous frame");
  await click("Play");
  await p.waitForTimeout(480);
  await click("Pause");
  assert.ok((await pos()) > start);
  await click("Mute");
  await click("Unmute");
  await click("Subtitles");
  assert.ok((await p.locator(".subtitle").innerText()).includes("2.4 billion"));
  await click("Overlays");
  await p.getByLabel("Face landmarks").uncheck();
  await p.getByLabel("Scan line").uncheck();
  assert.equal(await p.locator(".mesh").count(), 0);
  await p.getByLabel("Face landmarks").check();
  await p.keyboard.press("Escape");
  await title("Playback speed");
  await click("1.5×");
  await click("Fullscreen");
  await p.waitForFunction(() => !!document.fullscreenElement);
  await click("Fullscreen");
  await click("Replay 5 seconds at half speed");
  await click("Pause");
  assert.equal(await p.locator("video").evaluate((v) => v.playbackRate), 0.5);
  await click("Filters");
  await p.getByLabel("Contradicted", { exact: true }).uncheck();
  assert.equal(await p.locator(".marker[aria-label$=Contradicted]").count(), 0);
  await p.getByLabel("Contradicted", { exact: true }).check();
  await p.keyboard.press("Escape");
  await p
    .locator(".marker[aria-label$=Contradicted]")
    .first()
    .click({ position: { x: 7, y: 6 } });
  assert.equal(await p.locator(".evidence .badge").innerText(), "Contradicted");
  await click("Review evidence");
  await p.locator("dialog .excerpt").waitFor();
  const url = await p.locator("dialog .source").first().getAttribute("href");
  assert.match(
    await (await p.request.get(new URL(url, p.url()).href)).text(),
    /FICTIONAL/,
  );
  await close();
  await click("Next claim");
  await click("Previous claim");
  await click("View all");
  assert.equal(await p.locator("dialog .assessment").count(), 12);
  await close();
  await p.locator(".stats button").nth(1).click();
  assert.equal(await p.locator("dialog .source").count(), 7);
  await close();
  await click("Then vs Now");
  await p.locator("dialog video").first().waitFor();
  await click("Play together");
  await p.waitForTimeout(520);
  const videos = await p
    .locator("dialog video")
    .evaluateAll((v) => v.map((x) => ({ paused: x.paused, t: x.currentTime })));
  assert.ok(videos.every((v) => !v.paused));
  await click("Pause");
  await p.locator(".duo button").first().click();
  await close();
  await p.locator(".search input").first().fill("pilot");
  assert.equal(await p.locator(".lines .line").count(), 1);
  await p.locator(".lines button").first().click();
  assert.ok((await pos()) < 1);
  await p.locator(".search input").first().fill("");
  await click("Observations");
  await p.locator(".lines .line").first().click();
  await click("Pause");
  await click("Transcript");
  await click("Reports");
  const download = p.waitForEvent("download");
  await p.locator("dialog a").first().click();
  await (await download).saveAs("tmp/browser.pdf");
  await close();
  await click("Library");
  await p.locator("dialog .libraryrow").first().waitFor();
  await close();
  await click("Settings");
  await close();
  await click("Export");
  await click("Video clip");
  assert.equal(await btn("Render clip").isDisabled(), true);
  await p.locator("input[type=number]").nth(0).fill("29");
  await p.locator("input[type=number]").nth(1).fill("31.5");
  await p.getByLabel(/I reviewed/).check();
  await click("Render clip");
  await p.getByText("Download MP4").waitFor({ timeout: 45000 });
  const exportFile = p.waitForEvent("download");
  await p.getByText("Download MP4").click();
  await (await exportFile).saveAs("tmp/browser.mp4");
  await close();
  console.log(
    "Player, overlays, speed, filters, timeline, evidence, demo comparison, transcript, library, PDF and reviewed clip passed.",
  );
  if (process.env.BANTAY_TEST_UPLOAD) {
    await click("Upload video");
    await p
      .locator("dialog input[type=file]")
      .setInputFiles("assets/prior.mp4");
    await click("Upload and analyze");
    await p.getByRole("heading", { name: "prior", exact: true }).waitFor();
    await p.locator(".job").waitFor({ state: "hidden", timeout: 100000 });
    assert.equal(await p.locator(".error").count(), 0);
    await p.locator(".mesh").waitFor();
    await title("Add timestamped segment");
    await p.getByLabel("Transcript text").fill("This is an upload test.");
    await click("Save correction");
    await click("Save transcript");
    await p.locator(".lines").getByText("This is an upload test.").waitFor();
    await title("Edit segment");
    await p.getByLabel("Transcript text").fill("Um, test test.");
    await click("Save correction");
    await click("Save transcript");
    await p.locator(".lines").getByText("Um, test test.").waitFor();
    await p.locator(".search input[type=file]").setInputFiles({
      name: "sample.srt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "1\n00:00:00,500 --> 00:00:02,500\nAlex: Local import",
      ),
    });
    await click("Save transcript");
    await p.locator(".lines").getByText("Local import").waitFor();
    await p.locator(".signals select").selectOption("4");
    await p.locator(".graph").first().click();
    await click("Run AI analysis");
    assert.match(await p.locator("dialog").innerText(), /GPT-6.3 Astra/);
    await close();
    console.log(
      "Upload, face tracking, audio, transcript edits, imports and Astra consent passed.",
    );
  }
  for (const width of [1440, 1024, 768, 390, 360]) {
    await p.setViewportSize({ width, height: 844 });
    await p.waitForTimeout(150);
    assert.ok(
      await p.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    );
    await click("Upload video");
    const box = p.getByLabel("Transcribe and check claims with GPT-6.3 Astra");
    assert.equal(await box.isChecked(), false);
    if (await box.isEnabled()) {
      await box.check();
      assert.match(await p.locator("dialog").innerText(), /sampled frames/);
    }
    await close();
    await title("Settings");
    assert.match(await p.locator(".codex-card").innerText(), /GPT-6.3 Astra/);
    assert.equal(
      await p.locator("dialog").evaluate((e) => e.scrollWidth <= e.clientWidth),
      true,
    );
    await close();
  }
  assert.deepEqual(errors, []);
  console.log("Responsive layout and console checks passed.");
} catch (e) {
  console.log(errors);
  await p.screenshot({ path: "tmp/browser-error.png" });
  throw e;
} finally {
  await browser.close();
}
