import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RenderMetrics } from "./metrics";

/** Optional opt-in metrics include shadow and post-processing passes. */
export function Diagnostics({ tier }: { tier?: string }) {
  const gl = useThree((state) => state.gl);
  const metrics = useMemo(() => new RenderMetrics(5), []);
  useEffect(() => {
    const previous = gl.info.autoReset;
    gl.info.autoReset = false;
    gl.info.reset();
    return () => { gl.info.reset(); gl.info.autoReset = previous; };
  }, [gl]);
  // The composer renders at priority 1. Sampling at 2 includes all passes.
  useFrame((_, delta) => {
    const sample = {
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
    };
    gl.info.reset();
    if (document.hidden) { metrics.reset(); return; }
    const report = metrics.add(delta, sample);
    if (report) console.info("[GTA render diagnostics]", {
      ...report,
      tier,
      pixelRatio: gl.getPixelRatio(),
      bufferWidth: gl.domElement.width,
      bufferHeight: gl.domElement.height,
      cssWidth: gl.domElement.clientWidth,
      cssHeight: gl.domElement.clientHeight,
      devicePixelRatio: window.devicePixelRatio,
    });
  }, 2);
  return null;
}
