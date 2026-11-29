import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const extra = process.argv.slice(3);
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args.filter(a => a !== "--in-process-gpu"), ...extra],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on("crash", () => console.log(">> CRASH"));
page.on("console", (m) => { if (m.type() === "error") console.log(">> console:", m.text().slice(0, 150)); });
await page.goto(process.argv[2], { waitUntil: "load", timeout: 90000 }).catch((e) => console.log(">> goto:", String(e).slice(0, 100)));
await page.waitForTimeout(14000);
try { await page.screenshot({ path: "d3.png", timeout: 12000 }); console.log(">> shot ok"); } catch (e) { console.log(">> shot fail"); }
await browser.close();
