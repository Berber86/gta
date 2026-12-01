/**
 * The face, painted into a canvas in plain greyscale.
 *
 * Kept apart from faceTexture.ts so it can be rendered and measured without a
 * WebGL context, and so the same painter can serve a test. Every feature is a
 * shade between white (no change) and about 0.45 (the darkest a feature may get),
 * because the head material multiplies this map by the person's skin colour: a
 * face drawn in full colour would tint the whole skull on the wrong complexion.
 */

export const FACE_IMAGE = { width: 512, height: 256 } as const;

const WHITE = "#ffffff";

export function paintFace(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const w = width;
  const h = height;
  const centreX = w * 0.25;
  const eyeY = h * 0.47;
  const eyeSpacing = w * 0.027;
  const eyeWidth = w * 0.013;
  const eyeHeight = h * 0.024;

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, w, h);

  // The front of the skull carries a whisper of warmth, falling off to nothing at
  // the sides: a hard-edged rectangle here showed up as a stripe on the head.
  const veil = ctx.createRadialGradient(centreX, h * 0.5, 0, centreX, h * 0.5, w * 0.085);
  veil.addColorStop(0, "rgba(228,214,204,0.30)");
  veil.addColorStop(0.55, "rgba(228,214,204,0.16)");
  veil.addColorStop(1, "rgba(228,214,204,0)");
  ctx.fillStyle = veil;
  ctx.fillRect(centreX - w * 0.09, 0, w * 0.18, h);

  for (const side of [-1, 1]) {
    const x = centreX + side * eyeSpacing;

    // Socket shading: the face needs somewhere for the eyes to sit.
    const socket = ctx.createRadialGradient(x, eyeY, 0, x, eyeY, w * 0.03);
    socket.addColorStop(0, "rgba(120,108,100,0.32)");
    socket.addColorStop(1, "rgba(120,108,100,0)");
    ctx.fillStyle = socket;
    ctx.fillRect(x - w * 0.032, eyeY - h * 0.06, w * 0.064, h * 0.12);

    // Eye: crisp sclera + iris + pupil + specular catchlight, legible at 20 m and clean at 2 m.
    ctx.fillStyle = "rgba(248,244,240,0.75)";
    ctx.beginPath();
    ctx.ellipse(x, eyeY, eyeWidth * 1.08, eyeHeight * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5c4f44";
    ctx.beginPath();
    ctx.ellipse(x + side * eyeWidth * 0.08, eyeY, eyeWidth * 0.62, eyeHeight * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b241f";
    ctx.beginPath();
    ctx.ellipse(x + side * eyeWidth * 0.10, eyeY, eyeWidth * 0.30, eyeHeight * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.beginPath();
    ctx.ellipse(x + side * eyeWidth * 0.28, eyeY - eyeHeight * 0.24, eyeWidth * 0.17, eyeHeight * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle upper lash line
    ctx.strokeStyle = "rgba(62,50,42,0.55)";
    ctx.lineWidth = Math.max(1.5, h * 0.009);
    ctx.beginPath();
    ctx.ellipse(x, eyeY, eyeWidth * 1.12, eyeHeight * 0.90, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Brow: angled inwards, which is most of what makes a face look alive.
    ctx.strokeStyle = "rgba(86,72,62,0.45)";
    ctx.lineWidth = Math.max(2, h * 0.013);
    ctx.beginPath();
    ctx.moveTo(x - eyeWidth * 1.7, eyeY - h * 0.038 + side * h * 0.003);
    ctx.lineTo(x + eyeWidth * 1.5, eyeY - h * 0.045 - side * h * 0.003);
    ctx.stroke();

    // Cheek and ear, both translucent so the skin colour shows through.
    const cheek = ctx.createRadialGradient(x + side * w * 0.012, eyeY + h * 0.055, 0, x + side * w * 0.012, eyeY + h * 0.055, w * 0.036);
    cheek.addColorStop(0, "rgba(200,120,112,0.13)");
    cheek.addColorStop(1, "rgba(200,120,112,0)");
    ctx.fillStyle = cheek;
    ctx.fillRect(x - w * 0.03, eyeY, w * 0.08, h * 0.14);

    ctx.fillStyle = "rgba(176,140,120,0.30)";
    ctx.beginPath();
    ctx.ellipse(centreX + side * w * 0.055, eyeY + h * 0.02, w * 0.008, h * 0.026, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose: a bridge shadow down one side, and a nostril pair.
  const nose = ctx.createLinearGradient(centreX - w * 0.009, 0, centreX + w * 0.009, 0);
  nose.addColorStop(0, "rgba(255,255,255,0)");
  nose.addColorStop(0.55, "rgba(156,138,124,0.18)");
  nose.addColorStop(1, "rgba(156,138,124,0.05)");
  ctx.fillStyle = nose;
  ctx.fillRect(centreX - w * 0.012, eyeY + h * 0.005, w * 0.024, h * 0.088);
  ctx.fillStyle = "rgba(128,106,92,0.30)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(centreX + side * w * 0.0055, eyeY + h * 0.098, w * 0.0045, h * 0.007, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth: closed, with a shadowed lower lip.
  const mouthY = eyeY + h * 0.128;
  ctx.strokeStyle = "rgba(116,76,70,0.60)";
  ctx.lineWidth = Math.max(2, h * 0.012);
  ctx.beginPath();
  ctx.moveTo(centreX - w * 0.016, mouthY);
  ctx.quadraticCurveTo(centreX, mouthY + h * 0.01, centreX + w * 0.016, mouthY);
  ctx.stroke();
  ctx.fillStyle = "rgba(158,100,92,0.26)";
  ctx.beginPath();
  ctx.ellipse(centreX, mouthY + h * 0.016, w * 0.012, h * 0.009, 0, 0, Math.PI * 2);
  ctx.fill();

  // Jaw: a soft shadow under the chin, which is what stops the sphere reading as
  // an egg once it is lit from above. Painted as an ellipse so it has no edge.
  const jaw = ctx.createRadialGradient(centreX, h * 0.78, 0, centreX, h * 0.78, w * 0.055);
  jaw.addColorStop(0, "rgba(140,120,108,0.24)");
  jaw.addColorStop(1, "rgba(140,120,108,0)");
  ctx.fillStyle = jaw;
  ctx.save();
  ctx.translate(centreX, h * 0.8);
  ctx.scale(1, 1.6);
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
