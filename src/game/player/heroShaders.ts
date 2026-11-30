import * as THREE from "three";

/**
 * Injects warm wrapped-diffuse subsurface scattering (SSS) into MeshStandardMaterial / MeshPhysicalMaterial
 * using Three r183's RE_Direct_Physical chunk so skin renders soft, alive, and warm across ALL quality tiers.
 */
export function applyHeroSkinSssShader(mat: THREE.MeshStandardMaterial): void {
  mat.userData.skinSss = true;
  mat.customProgramCacheKey = () => "hero-skin-sss-r183-v2";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );",
        "float rawHeroNL = dot( geometryNormal, directLight.direction );\n\tfloat dotNL = saturate( rawHeroNL );",
      )
      .replace(
        "reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );",
        `float heroWrap = clamp( ( rawHeroNL + 0.48 ) / 1.48, 0.0, 1.0 );
	float heroSss = smoothstep( -0.28, 0.42, rawHeroNL );
	vec3 heroWrapTint = mix( vec3( 0.92, 0.42, 0.32 ), vec3( 1.0 ), heroSss ) * heroWrap * directLight.color;
	reflectedLight.directDiffuse += ( heroWrapTint * 0.62 + irradiance * 0.46 ) * diffuseBRDF * ( 1.0 - F );`,
      );
  };
}

/**
 * Adds linear-space grazing-angle cotton/twill micro-sheen before tone mapping & fog
 * so garments read as matte woven fabric even on lightweight mobile material tiers.
 */
export function applyHeroFabricSheenShader(mat: THREE.MeshStandardMaterial, tintHex: number): void {
  const tint = new THREE.Color(tintHex);
  mat.userData.fabricSheen = true;
  mat.customProgramCacheKey = () => `hero-fabric-sheen-r183-${tintHex.toString(16)}`;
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
outgoingLight += uFabricSheenTint * material.diffuseColor * heroFabricRim * 0.38;
#include <opaque_fragment>`,
      );
  };
}
