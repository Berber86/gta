import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";

const url = process.argv[2] || "http://127.0.0.1:4173/";
const out = process.argv[3] || "shot";

const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => {
  const t = m.text();
  if (m.type() === "error" || m.type() === "warning") console.log("CONSOLE", m.type(), t.slice(0, 300));
});
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 400)));

await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(14000); // procedural textures + shader compile
await page.screenshot({ path: `${out}-menu.png`, timeout: 120000 });

// enter the game
const btn = await page.$("text=ИГРАТЬ");
if (btn) await btn.click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}-start.png`, timeout: 120000 });

// drive forward a while for a gameplay frame
await page.keyboard.down("ArrowUp");
await page.waitForTimeout(5000);
await page.screenshot({ path: `${out}-drive.png`, timeout: 120000 });
await page.keyboard.down("ArrowLeft");
await page.waitForTimeout(1200);
await page.keyboard.up("ArrowLeft");
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}-drive2.png`, timeout: 120000 });
await page.keyboard.up("ArrowUp");

const fps = await page.evaluate(() => new Promise((res) => {
  let n = 0;
  const t0 = performance.now();
  const loop = () => {
    n++;
    if (performance.now() - t0 < 2000) requestAnimationFrame(loop);
    else res(Math.round((n * 1000) / (performance.now() - t0)));
  };
  requestAnimationFrame(loop);
}));
console.log("FPS(swiftshader):", fps);
await browser.close();
