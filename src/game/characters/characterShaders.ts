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
      `float charWrap = clamp( ( rawCharNL + 0.38 ) / 1.38, 0.0, 1.0 );
\tfloat charSss = smoothstep( -0.22, 0.42, rawCharNL );
\tvec3 charScatterTint = mix( vec3( 0.94, 0.38, 0.26 ), vec3( 1.0 ), charSss ) * charWrap * directLight.color;
\treflectedLight.directDiffuse += ( charScatterTint * 0.40 + irradiance * 0.60 ) * diffuseBRDF * ( 1.0 - F );`,
    );
}

/**
 * Physically grounded stylized-realism skin shader for Three r187:
 * - Pre-expanded RE_Direct_Physical wrapped-diffuse subsurface scattering
 * - Warm dermal transmission in ears/nose/cheeks at grazing light angles
 * - Suppressed harsh plastic specular highlight
 */
export function applyCharacterSkinShader(mat: THREE.MeshStandardMaterial): void {
  mat.userData.skinSss = true;
  mat.customProgramCacheKey = () => "char-skin-sss-r187-v4";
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
      `float charRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 3.4 );
outgoingLight += vec3( 0.88, 0.44, 0.32 ) * material.diffuseColor * charRim * 0.09;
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
  mat.customProgramCacheKey = () => "char-hair-aniso-r187-v2";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `vec3 hairN = normalize( geometryNormal );
vec3 hairV = normalize( geometryViewDir );
vec3 hairHalf = normalize( hairV + vec3( 0.18, 0.88, 0.42 ) );
float hairStrand = pow( max( 0.0, 1.0 - abs( dot( hairN, hairHalf ) ) ), 14.0 );
float hairFresnel = pow( 1.0 - clamp( dot( hairN, hairV ), 0.0, 1.0 ), 2.8 );
outgoingLight += ( material.diffuseColor * 0.65 + vec3( 0.04, 0.03, 0.025 ) ) * ( hairStrand * 0.16 + hairFresnel * 0.08 );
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
  mat.customProgramCacheKey = () => `char-fabric-sheen-r187-v2-${tintHex.toString(16)}`;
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
        `float charFabricRim = pow( 1.0 - clamp( dot( normalize( geometryNormal ), geometryViewDir ), 0.0, 1.0 ), 2.8 );
outgoingLight += uFabricSheenTint * material.diffuseColor * charFabricRim * 0.22;
#include <opaque_fragment>`,
      );
  };
}
