import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true });
const p = await browser.newPage();
p.on("pageerror", (e) => console.log("Error", e.message));
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 220));
});
await p.goto("http://127.0.0.1:3000");
await p.waitForSelector("video", { timeout: 12000 }).catch(() => {});
await p.waitForTimeout(1800);
console.log((await p.locator("body").innerText()).slice(0, 680));
for (const [width, height] of [
  [1440, 1000],
  [1280, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [360, 740],
]) {
  await p.setViewportSize({ width, height });
  await p.waitForTimeout(250);
  console.log(
    width,
    await p.evaluate(() => ({
      width: document.body.scrollWidth,
      time: document.querySelector("video")?.currentTime,
    })),
  );
  await p.screenshot({ path: "tmp/screen" + width + ".png" });
}
await browser.close();
