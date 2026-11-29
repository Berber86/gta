import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
import fs from "fs";

const url = process.argv[2] || "http://127.0.0.1:4173/";
const out = process.argv[3] || "shot2";

const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => {
  const t = m.text();
  if (m.type() === "error" || m.type() === "warning") console.log("CONSOLE", m.type(), t.slice(0, 200));
});
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 300)));

const cdp = await page.context().newCDPSession(page);
async function snap(name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false });
  fs.writeFileSync(`/home/user/gta/preview/${out}-${name}.png`, Buffer.from(r.data, "base64"));
  console.log("SNAP", name);
}

await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(16000); // procedural textures + city build
await snap("menu");

const btn = await page.$("text=ИГРАТЬ");
if (btn) await btn.click();
await page.waitForTimeout(6000);
await snap("start");

await page.keyboard.down("ArrowUp");
await page.waitForTimeout(6000);
await snap("drive");
await page.keyboard.down("ArrowLeft");
await page.waitForTimeout(1500);
await page.keyboard.up("ArrowLeft");
await page.waitForTimeout(3500);
await snap("drive2");
await page.keyboard.up("ArrowUp");
await browser.close();
console.log("done");
