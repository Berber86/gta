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
for (let i = 0; i < 20; i++) {
  try {
    const m = await page.evaluate(() => ({ h: performance.memory ? performance.memory.usedJSHeapSize : -1, c: document.querySelectorAll('*').length, t: performance.now() }));
    console.log(`>> [${Math.round((Date.now()-t0)/1000)}s] jsHeap=${(m.h/1e6).toFixed(0)}MB domNodes=${m.c} pageT=${(m.t/1000).toFixed(1)}s`);
  } catch (e) { console.log(">> eval fail:", String(e).slice(0, 90)); break; }
  await page.waitForTimeout(1500);
}
await browser.close().catch(()=>{});
