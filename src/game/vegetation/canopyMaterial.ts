import * as THREE from "three";

/**
 * A street-tree crown used to be a stock material with the foliage map on an
 * icosahedron: a solid, unlit sphere that read as a black ball from the road.
 *
 * This shader keeps the same geometry and cost class -- one instanced mesh, one
 * texture, no extra draw calls -- but makes the volume behave like leaves:
 *
 *  - procedural gaps let the sky through, so the silhouette is broken, not solid;
 *  - the upper hemisphere catches the sun, the underside picks up sky bounce;
 *  - a view-angle term darkens the rim, which gives the blob a rounded volume;
 *  - instance colour still tints neighbouring trees differently.
 *
 * Every tier gets it: the shader is cheaper than the standard material it
 * replaces, because it drops lighting, env map and shadowing of the crown.
 */
export function createCanopyMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
      uSunColor: { value: new THREE.Color("#ffd7a8") },
      uSkyColor: { value: new THREE.Color("#9fc3d8") },
      uShadeColor: { value: new THREE.Color("#2c3a22") },
      uBaseColor: { value: new THREE.Color("#7e9a52") },
      /** How much sky shows through gaps, 0..1. */
      uGapAmount: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        // Three only declares instanceColor when the mesh actually has colours.
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        // Crowns are squashed vertically, so undo the scale before using the normal.
        vec3 scaled = vec3(
          length(instanceMatrix[0].xyz),
          length(instanceMatrix[1].xyz),
          length(instanceMatrix[2].xyz)
        );
        vNormalW = normalize(mat3(modelMatrix) * (normal / scaled));
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vPositionW = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uShadeColor;
      uniform vec3 uBaseColor;
      uniform float uGapAmount;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;

      // Cheap value noise; one octave is enough to break a sphere silhouette.
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPositionW);
        float facing = clamp(dot(n, viewDir), 0.0, 1.0);

        // Two noise octaves in UV and world space: clumps of leaves, not a pattern
        // that repeats identically on every tree in the row.
        float clump = noise(vUv * 7.0) * 0.6 + noise(vUv * 19.0 + vPositionW.xz * 0.35) * 0.4;

        // Gaps: the closer we look at the rim, the more sky punches through, which
        // is what a real canopy does. Fade them out on the silhouette instead of
        // discarding, so the silhouette stays ragged rather than dissolving.
        float gap = smoothstep(0.30, 0.62, clump) * (1.0 - facing * 0.35) * uGapAmount;
        if (gap < 0.09) discard;

        vec3 leaf = texture2D(uMap, vUv).rgb;
        // Tint from the instance colour (per-tree variation) and the shader base.
        vec3 albedo = leaf * mix(uBaseColor * 1.55, vColor * 1.35, 0.55);

        // Sun from above and behind: crowns are backlit at sunset.
        float sun = clamp(dot(n, normalize(uSunDirection)), 0.0, 1.0);
        // Sky bounce from above, warm shade underneath. This is what stops the
        // underside from collapsing to black.
        float up = n.y * 0.5 + 0.5;
        vec3 light = uShadeColor
          + uSkyColor * up * 0.55
          + uSunColor * pow(sun, 1.4) * 0.85
          + vec3(0.16, 0.15, 0.10);

        // Rim darkening keeps the volume readable against the sky.
        light *= mix(0.62, 1.06, pow(facing, 0.6));

        vec3 color = albedo * light;
        // The gaps that survive the discard still carry a little sky, which reads
        // as depth between leaf clusters rather than as a hole.
        color = mix(color, uSkyColor * 0.55 + uShadeColor * 0.45, smoothstep(0.09, 0.30, gap) * 0.45);

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    // No shadow casting: a crown that casts from a broken silhouette doubles the
    // shadow pass cost and hides the gaps anyway; the trunk and branches still cast.
    side: THREE.FrontSide,
  });
}

/** Keep the shader in step with the lighting preset without rebuilding it. */
export function updateCanopySun(
  material: THREE.ShaderMaterial,
  sunDirection: THREE.Vector3,
  sunColor: THREE.Color,
  skyColor: THREE.Color,
) {
  (material.uniforms.uSunDirection.value as THREE.Vector3).copy(sunDirection).normalize();
  (material.uniforms.uSunColor.value as THREE.Color).copy(sunColor);
  (material.uniforms.uSkyColor.value as THREE.Color).copy(skyColor);
}
