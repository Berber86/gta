import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox", "--enable-logging=stderr"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on("crash", () => console.log(">> PAGE CRASHED EVENT"));
page.on("console", (m) => { if (m.type() === "error") console.log(">> console:", m.text().slice(0, 200)); });
const url = process.argv[2];
await page.goto(url, { waitUntil: "load", timeout: 90000 }).catch(e => console.log("GOTO ERR", String(e).slice(0,200)));
for (let i = 1; i <= 6; i++) {
  await page.waitForTimeout(4000);
  try {
    await page.screenshot({ path: `diag-${i}.png`, timeout: 15000 });
    console.log(`>> shot ${i} ok`);
  } catch (e) {
    console.log(`>> shot ${i} FAILED: ${String(e).slice(0, 120)}`);
    break;
  }
}
await browser.close();
