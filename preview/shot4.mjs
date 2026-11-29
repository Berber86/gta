import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
import fs from "fs";
const url = process.argv[2];
const out = process.argv[3] || "high";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", String(e).slice(0, 200)));
const cdp = await page.context().newCDPSession(page);
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(20000);
const r = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false });
fs.writeFileSync(`/home/user/gta/preview/${out}.png`, Buffer.from(r.data, "base64"));
console.log("SNAP ok");
await browser.close();
