import * as THREE from "three";

const SKIN_DOT_NL = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";
const SKIN_DIRECT_DIFFUSE = "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );";

function patchPhysicalParsWithSkinSss(src: string): string {
  return src
    .replace(
      SKIN_DOT_NL,
      "float rawCharNL = dot( geometryNormal, directLight.direction );\n\tfloat dotNL = saturate( rawCharNL );",
    )
    .replace(
      SKIN_DIRECT_DIFFUSE,
      `float charWrap = clamp( ( rawCharNL + 0.16 ) / 1.16, 0.0, 1.0 );
\tfloat charSss = smoothstep( -0.12, 0.44, rawCharNL );
\tfloat charTermBand = smoothstep( -0.16, 0.06, rawCharNL ) * ( 1.0 - smoothstep( 0.08, 0.46, rawCharNL ) );
\tvec3 charScatterTint = ( vec3( 1.0 ) * charWrap + vec3( 0.14, 0.035, 0.015 ) * charTermBand * ( 0.35 + 0.65 * charSss ) ) * directLight.color;
\treflectedLight.directDiffuse += ( charScatterTint * 0.28 + irradiance * 0.72 ) * diffuseBRDF * ( 1.0 - F );`,
    );
}

/**
 * Physically grounded stylized-realism skin shader for Three r187:
 * - Energy-conserving wrapped-diffuse + narrow terminator subsurface warmth
 *   (never turns backlit/indoor shadowed skin brick-red!)
 * - Softened dual-lobe grazing Fresnel sheen
 */
export function applyCharacterSkinShader(mat: THREE.MeshStandardMaterial): void {
  mat.userData.skinSss = true;
  mat.customProgramCacheKey = () => "char-skin-sss-r187-v5";
  mat.onBeforeCompile = (shader) => {
    let frag = shader.fragmentShader;
    if (frag.includes("#include <lights_physical_pars_fragment>")) {
      frag = frag.replace(
        "#include <lights_physical_pars_fragment>",
        patchPhysicalParsWithSkinSss(THREE.ShaderChunk.lights_physical_pars_fragment),
      );
    } else {
      frag = patchPhysicalParsWithSkinSss(frag);
    }
    frag = frag.replace(
      "#include <opaque_fragment>",
      `float charRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 3.8 );
outgoingLight += vec3( 0.96, 0.80, 0.70 ) * material.diffuseColor * charRim * 0.035;
#include <opaque_fragment>`,
    );
    shader.fragmentShader = frag;
  };
}

/**
 * Anisotropic Kajiya-Kay-inspired hair sheen shader so hair strands catch
 * realistic silken highlights across locks instead of reading as plastic domes.
 */
export function applyCharacterHairShader(mat: THREE.MeshStandardMaterial): void {
  mat.userData.hairAniso = true;
  mat.customProgramCacheKey = () => "char-hair-aniso-r187-v3";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `vec3 hairN = normalize( geometryNormal );
vec3 hairV = normalize( geometryViewDir );
vec3 hairHalf = normalize( hairV + vec3( 0.18, 0.88, 0.42 ) );
float hairStrand = pow( max( 0.0, 1.0 - abs( dot( hairN, hairHalf ) ) ), 16.0 );
float hairFresnel = pow( 1.0 - clamp( dot( hairN, hairV ), 0.0, 1.0 ), 3.0 );
outgoingLight += ( material.diffuseColor * 0.55 + vec3( 0.035, 0.028, 0.022 ) ) * ( hairStrand * 0.14 + hairFresnel * 0.06 );
#include <opaque_fragment>`,
    );
  };
}

/**
 * Matte woven cotton / wool / twill fabric grazing micro-sheen.
 */
export function applyCharacterFabricShader(mat: THREE.MeshStandardMaterial, tintHex: number): void {
  const tint = new THREE.Color(tintHex);
  mat.userData.fabricSheen = true;
  mat.customProgramCacheKey = () => `char-fabric-sheen-r187-v3-${tintHex.toString(16)}`;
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
        `float charFabricRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 3.2 );
outgoingLight += uFabricSheenTint * material.diffuseColor * charFabricRim * 0.12;
#include <opaque_fragment>`,
      );
  };
}
