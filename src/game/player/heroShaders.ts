import * as THREE from "three";

const SKIN_DOT_NL = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";
const SKIN_DIRECT_DIFFUSE = "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";

function patchPhysicalParsWithSss(src: string): string {
  return src
    .replace(
      SKIN_DOT_NL,
      "float rawHeroNL = dot( geometryNormal, directLight.direction );\n\tfloat dotNL = saturate( rawHeroNL );",
    )
    .replace(
      SKIN_DIRECT_DIFFUSE,
      `float heroWrap = clamp( ( rawHeroNL + 0.42 ) / 1.42, 0.0, 1.0 );
\tfloat heroSss = smoothstep( -0.22, 0.44, rawHeroNL );
\tvec3 heroWrapTint = mix( vec3( 1.0, 0.40, 0.26 ), vec3( 1.0 ), heroSss ) * heroWrap * directLight.color;
\treflectedLight.directDiffuse += ( heroWrapTint * 0.54 + irradiance * 0.50 ) * diffuseBRDF * ( 1.0 - F );`,
    );
}

/**
 * Injects warm wrapped-diffuse subsurface scattering (SSS) into MeshStandardMaterial / MeshPhysicalMaterial
 * using Three r187's RE_Direct_Physical chunk (expanding #include <lights_physical_pars_fragment> when present)
 * so skin renders soft, alive, and warm across ALL quality tiers.
 */
export function applyHeroSkinSssShader(mat: THREE.MeshStandardMaterial): void {
  mat.userData.skinSss = true;
  mat.customProgramCacheKey = () => "hero-skin-sss-r187-v2";
  mat.onBeforeCompile = (shader) => {
    let frag = shader.fragmentShader;
    if (frag.includes("#include <lights_physical_pars_fragment>")) {
      frag = frag.replace(
        "#include <lights_physical_pars_fragment>",
        patchPhysicalParsWithSss(THREE.ShaderChunk.lights_physical_pars_fragment),
      );
    } else {
      frag = patchPhysicalParsWithSss(frag);
    }
    frag = frag.replace(
      "#include <opaque_fragment>",
      `float heroSkinRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 3.0 );
outgoingLight += vec3( 0.96, 0.46, 0.34 ) * material.diffuseColor * heroSkinRim * 0.16;
#include <opaque_fragment>`,
    );
    shader.fragmentShader = frag;
  };
}

/**
 * Adds linear-space grazing-angle cotton/twill micro-sheen before tone mapping & fog
 * so garments read as matte woven fabric even on lightweight mobile material tiers.
 */
export function applyHeroFabricSheenShader(mat: THREE.MeshStandardMaterial, tintHex: number): void {
  const tint = new THREE.Color(tintHex);
  mat.userData.fabricSheen = true;
  mat.customProgramCacheKey = () => `hero-fabric-sheen-r187-${tintHex.toString(16)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFabricSheenTint = { value: tint };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uFabricSheenTint;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float heroFabricRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 2.6 );
outgoingLight += uFabricSheenTint * material.diffuseColor * heroFabricRim * 0.42;
#include <opaque_fragment>`,
      );
  };
}
