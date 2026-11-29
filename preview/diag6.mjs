import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args.filter(a => a !== "--in-process-gpu"), "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
let t0 = Date.now();
page.on("crash", () => console.log(`>> [${Math.round((Date.now()-t0)/1000)}s] CRASH`));
await page.goto(process.argv[2], { waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {});
for (let i = 0; i < 30; i++) {
  try {
    const t = await page.evaluate(() => document.title).catch(() => "DEAD");
    console.log(`>> [${Math.round((Date.now()-t0)/1000)}s] title=${t}`);
    if (t === "DEAD") break;
  } catch { break; }
  await page.waitForTimeout(700);
}
await browser.close().catch(()=>{});
