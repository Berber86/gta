import { useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { fitPixelRatio, type RenderLimits } from "./quality";

/** Clamp render targets to GPU limits; update again if the canvas rotates/resizes. */
export function ResolutionController({ requested, onFit }: { requested: number; onFit: (requested: number, fitted: number) => void }) {
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const limits = useMemo<RenderLimits>(() => {
    const context = gl.getContext();
    const viewport = context.getParameter(context.MAX_VIEWPORT_DIMS) as Int32Array | null;
    return {
      maxTextureSize: gl.capabilities.maxTextureSize,
      maxRenderbufferSize: context.getParameter(context.MAX_RENDERBUFFER_SIZE) as number,
      maxViewportWidth: viewport?.[0] ?? gl.capabilities.maxTextureSize,
      maxViewportHeight: viewport?.[1] ?? gl.capabilities.maxTextureSize,
    };
  }, [gl]);
  useLayoutEffect(() => {
    onFit(requested, fitPixelRatio(requested, size.width, size.height, limits));
  }, [limits, requested, onFit, size.width, size.height]);
  return null;
}
