import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args.filter(a => a !== "--in-process-gpu"), "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let t0 = Date.now();
const el = () => Math.round((Date.now() - t0) / 1000);
page.on("crash", () => console.log(`>> [${el()}s] CRASH`));
await page.exposeBinding("hb", (_s, v) => console.log(`>> [${el()}s] hb ${v}`));
await page.goto(process.argv[2], { waitUntil: "domcontentloaded", timeout: 90000 }).catch((e) => console.log(">> goto:", String(e).slice(0, 80)));
console.log(`>> [${el()}s] domcontentloaded`);
await page.evaluate(() => {
  window.addEventListener("error", (e) => window.hb?.("jserr " + String(e.message).slice(0, 100)));
  document.querySelector("canvas")?.addEventListener("webglcontextlost", () => window.hb?.("contextlost"));
  window.hb?.("evaluate-ran");
  let i = 0;
  setInterval(() => window.hb?.("tick " + (i++)), 500);
  window.addEventListener("load", () => window.hb?.("load-event"));
});
await page.waitForTimeout(40000);
console.log(">> survived 40s");
await browser.close();
