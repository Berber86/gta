import * as THREE from "three";

/**
 * Street-tree foliage shader: one instanced draw call per section with
 * world-space normal-blended leaf detail, 3D clump crevice self-shadowing,
 * backlit sunset translucency, and scene fog.
 */
export function createCanopyMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uMap: { value: map },
        uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
        uSunColor: { value: new THREE.Color("#ffd7a8") },
        uSkyColor: { value: new THREE.Color("#8a9bc2") },
        uShadeColor: { value: new THREE.Color("#29401f") },
        uBaseColor: { value: new THREE.Color("#b4cc84") },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
    ]),
    fog: true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;
      void main() {
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          // Exact inverse-transpose for rotated, non-uniformly scaled instances:
          // for M = R * diag(sx, sy, sz), M^-T = R * diag(1/sx, 1/sy, 1/sz).
          vec3 invScaleSq = vec3(
            1.0 / max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-6),
            1.0 / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1e-6),
            1.0 / max(dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz), 1e-6)
          );
          vec3 instNormal = mat3(instanceMatrix) * (normal * invScaleSq);
          vNormalW = normalize(mat3(modelMatrix) * instNormal);
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 world = modelMatrix * vec4(position, 1.0);
        #endif
        vec4 mvPosition = viewMatrix * world;
        vPositionW = world.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uShadeColor;
      uniform vec3 uBaseColor;
      uniform vec3 uTint;
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 sunDir = normalize(uSunDirection);
        vec3 viewDir = normalize(cameraPosition - vPositionW);
        float facing = clamp(dot(n, viewDir), 0.0, 1.0);

        // Two-tap world-space projection eliminates polar UV pinching and scales
        // botanical leaf clusters uniformly across every crown and underside.
        vec2 uvTop = vPositionW.xz * 0.62;
        vec2 uvSide = vec2(vPositionW.x * 0.72 + vPositionW.z * 0.69, vPositionW.y * 0.85) * 0.62;
        float topBlend = smoothstep(0.28, 0.78, abs(n.y));
        vec3 leaf = mix(texture2D(uMap, uvSide).rgb, texture2D(uMap, uvTop).rgb, topBlend);
        float leafLuma = dot(leaf, vec3(0.299, 0.587, 0.114));

        // 3D leaf-clump variation drives soft crevice self-shadowing instead of
        // pale camouflage blobs, giving each crown dense interior foliage depth.
        float clump = noise(vPositionW.xz * 0.82 + vPositionW.y * 0.52) * 0.62
                    + noise(vPositionW.xy * 1.75 - vPositionW.z * 1.35) * 0.38;
        float crevice = clamp(clump * 0.68 + leafLuma * 0.42, 0.0, 1.0);
        float creviceAO = mix(0.60, 1.12, smoothstep(0.18, 0.85, crevice));

        vec3 albedo = leaf * mix(uBaseColor, vColor, 0.52) * uTint;

        float sunWrap = clamp((dot(n, sunDir) + 0.35) / 1.35, 0.0, 1.0);
        float sunTerm = pow(sunWrap, 1.3) * (0.45 + 0.55 * clump);
        float backLit = pow(clamp(dot(-viewDir, sunDir), 0.0, 1.0), 3.0)
                      * (1.0 - facing * 0.55)
                      * smoothstep(0.32, 0.82, clump);

        float up = n.y * 0.5 + 0.5;
        float sunLum = clamp(dot(uSunColor, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
        float skyFill = mix(0.92, 0.78, sunLum);
        vec3 ambientLift = mix(vec3(0.055, 0.075, 0.095), vec3(0.11, 0.12, 0.09), sunLum);

        vec3 light = uShadeColor * 2.1
          + uSkyColor * (0.35 + 0.65 * up) * skyFill
          + ambientLift
          + uSunColor * (sunTerm * 1.05 + backLit * 0.40);

        float heightAO = mix(0.70, 1.05, smoothstep(-0.95, 0.55, n.y));
        float rimAO = mix(0.80, 1.04, pow(facing, 0.45));
        light *= creviceAO * heightAO * rimAO;

        vec3 shadowFloor = albedo * uShadeColor * mix(0.65, 1.45, sunLum);
        vec3 color = albedo * light + shadowFloor;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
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

/**
 * Airy alpha-cut leaf-spray material for outer tree crowns and shrubs.
 * Discards pixels below alpha 0.42 so outer foliage breaks cleanly against sky.
 */
export function createLeafSprayMaterial(alphaMap: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uMap: { value: alphaMap },
        uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
        uSunColor: { value: new THREE.Color("#ffd7a8") },
        uSkyColor: { value: new THREE.Color("#8a9bc2") },
        uShadeColor: { value: new THREE.Color("#29401f") },
        uBaseColor: { value: new THREE.Color("#bcd48e") },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
    ]),
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING
          vec3 invScaleSq = vec3(
            1.0 / max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 1e-6),
            1.0 / max(dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), 1e-6),
            1.0 / max(dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz), 1e-6)
          );
          vec3 instNormal = mat3(instanceMatrix) * (normal * invScaleSq);
          vNormalW = normalize(mat3(modelMatrix) * instNormal);
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vec4 world = modelMatrix * vec4(position, 1.0);
        #endif
        vec4 mvPosition = viewMatrix * world;
        vPositionW = world.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uShadeColor;
      uniform vec3 uBaseColor;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPositionW;
      varying vec3 vColor;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.42) discard;

        vec3 n = normalize(vNormalW);
        vec3 sunDir = normalize(uSunDirection);
        vec3 viewDir = normalize(cameraPosition - vPositionW);
        float sunWrap = clamp((dot(n, sunDir) + 0.45) / 1.45, 0.0, 1.0);
        float backLit = pow(clamp(dot(-viewDir, sunDir), 0.0, 1.0), 2.5) * 0.55;
        float up = n.y * 0.5 + 0.5;
        float sunLum = clamp(dot(uSunColor, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
        float skyFill = mix(0.95, 0.80, sunLum);

        vec3 albedo = tex.rgb * mix(uBaseColor, vColor, 0.54) * uTint;
        vec3 light = uShadeColor * 1.95
          + uSkyColor * (0.40 + 0.60 * up) * skyFill
          + vec3(0.08, 0.09, 0.07)
          + uSunColor * (pow(sunWrap, 1.15) * 1.12 + backLit);

        vec3 shadowFloor = albedo * uShadeColor * mix(0.58, 1.35, sunLum);
        vec3 color = albedo * light + shadowFloor;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}
