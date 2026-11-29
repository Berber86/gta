import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
import fs from "fs";

const url = process.argv[2] || "http://127.0.0.1:4173/";
const out = process.argv[3] || "drive";

const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 200)));
const cdp = await page.context().newCDPSession(page);
async function snap(name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false });
  fs.writeFileSync(`/home/user/gta/preview/${out}-${name}.png`, Buffer.from(r.data, "base64"));
  console.log("SNAP", name);
}

await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(16000);
const btn = await page.$("text=ИГРАТЬ");
if (btn) await btn.click();
await page.waitForTimeout(3000);
await page.keyboard.down("ArrowUp");
await page.waitForTimeout(9000);
await snap("d1");
await page.keyboard.down("ArrowLeft");
await page.waitForTimeout(1800);
await page.keyboard.up("ArrowLeft");
await page.waitForTimeout(4000);
await snap("d2");
await page.keyboard.up("ArrowUp");
await browser.close();
console.log("done");
