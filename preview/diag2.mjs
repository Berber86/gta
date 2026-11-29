import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox", "--enable-logging=stderr", "--v=1"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on("crash", () => console.log(">> CRASH"));
await page.goto(process.argv[2], { waitUntil: "load", timeout: 90000 }).catch(()=>{});
await page.waitForTimeout(12000);
try { await page.screenshot({ path: "d2.png", timeout: 10000 }); console.log(">> ok"); } catch { console.log(">> shot fail"); }
await browser.close();
