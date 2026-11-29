import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--disable-gpu-sandbox"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
page.on("crash", () => console.log("PAGE CRASHED"));
await page.setContent(`<canvas id="c" width="640" height="480"></canvas>
<script>
const gl = document.getElementById('c').getContext('webgl2');
window.info = gl ? (gl.getParameter(gl.VERSION) + ' | ' + gl.getParameter(gl.MAX_TEXTURE_SIZE) + ' | ' + gl.getParameter(gl.RENDERER)) : 'NO WEBGL2';
if (gl) {
  gl.clearColor(1, 0.3, 0.1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
}
</script>`);
await page.waitForTimeout(1500);
console.log("INFO:", await page.evaluate(() => window.info));
await page.screenshot({ path: "probe.png" });
console.log("SHOT OK");
await browser.close();
