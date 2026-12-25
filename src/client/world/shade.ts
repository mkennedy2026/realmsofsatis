/**
 * How surfaces take the light. Torches, braziers and lanterns are far too many to be reckoned with one by one, so their light has been
 * worked out beforehand for every spot of the level (see field.ts): how much arrives, and from where. Each surface reads that, and adds
 * the few lights that move. The shadows of whoever walks about are taken out of it again, for the two strongest lights near you.
 */
import * as THREE from 'three';

/** Blender's lamps, in which all the art was lit, in three.js's units for each watt; measured by lighting a white card. */
export const PER_WATT = 0.0796;
/** Heights at which the light has been worked out, in metres: this far apart, from just over the floor. */
export const SLICES = 4;
export const RISE = 0.8;

/** Shared by every surface, so that one change reaches them all. */
export const shared = {
  fieldA: { value: null as THREE.Texture | null },
  fieldB: { value: null as THREE.Texture | null },
  fieldC: { value: null as THREE.Texture | null },
  /** Metres across and down, and one texel of a slice as a share of it. */
  fieldSize: { value: new THREE.Vector4(1, 1, 1, 1) },
  seconds: { value: 0 },
  /** The two lights whose shadows are drawn: colour with brightness, and how far their shadow is faded in. */
  lampAt: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  lampIs: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  /** How bright the light with no flame is: the night itself. */
  night: { value: new THREE.Color(0.105, 0.125, 0.165) },
};

// The look of the art: AgX, with the contrast it has always been rendered with.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  /(vec3 AgXToneMapping[\s\S]*?agxDefaultContrastApprox\( color \);)/,
  `$1
	color = pow( max( color, vec3( 0.0 ) ), vec3( 1.32 ) ) * 1.06;
	color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.08 );`,
);

export const FIELD_READ = /* glsl */ `
uniform sampler2D fieldA; uniform sampler2D fieldB; uniform sampler2D fieldC; uniform vec4 fieldSize; uniform float seconds;
vec4 slice( sampler2D t, vec2 p, float s ) {
  vec2 uv = clamp( p / fieldSize.xy, fieldSize.zw * 0.5, 1.0 - fieldSize.zw * 0.5 );
  return texture2D( t, ( uv + vec2( mod( s, 2.0 ), floor( s * 0.5 ) ) ) * 0.5 );
}
void readField( vec3 at, out vec4 a, out vec4 b ) {
  float s = clamp( at.y / ${RISE.toFixed(2)}, 0.0, ${(SLICES - 1.001).toFixed(3)} ), lo = floor( s ), k = s - lo;
  a = mix( slice( fieldA, at.xz, lo ), slice( fieldA, at.xz, lo + 1.0 ), k );
  b = mix( slice( fieldB, at.xz, lo ), slice( fieldB, at.xz, lo + 1.0 ), k );
}
/** Flames waver, each in its own time; neighbours not quite together. */
float waver( vec2 p ) {
  float k = sin( p.x * 0.31 + 1.7 ) * 5.0 + sin( p.y * 0.27 ) * 5.0;
  return 1.0 + 0.045 * sin( seconds * 9.1 + k ) + 0.030 * sin( seconds * 17.3 + k * 2.1 ) + 0.018 * sin( seconds * 31.7 + k * 0.7 );
}`;

const PARS = /* glsl */ `
varying vec3 vAt;
uniform vec4 lampAt[2]; uniform vec4 lampIs[2]; uniform vec3 night;
${FIELD_READ}
float fieldGlow = 0.0;`;

const POINT_LOOP = /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end/;

/** The library's own loop over lamps, but the first two are lights that the field holds already: they only cast shadows. */
const LAMPS = /* glsl */ `
	vec4 fA, fB;
	vec3 wN = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
	#ifdef DOUBLE_SIDED
		// cloth: whichever side is seen
	#endif
	readField( vAt + wN * FIELD_OFF, fA, fB );
	float fAo = fB.a, fMoon = fA.a;
	vec3 fE = fA.rgb, fD = fB.xyz;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		#if UNROLLED_LOOP_INDEX < 2
			#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
			if ( receiveShadow && lampIs[ i ].w > 0.0 ) {
				pointLightShadow = pointLightShadows[ i ];
				vec3 toLamp = lampAt[ i ].xyz - vAt;
				float far2 = dot( toLamp, toLamp ), reach = lampAt[ i ].w;
				if ( far2 < reach * reach ) {
					float s = getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar );
					float w = 1.0 - pow2( far2 / ( reach * reach ) );
					vec3 took = lampIs[ i ].rgb * ( w * w / ( far2 + 0.05 ) * ( 1.0 - s ) * lampIs[ i ].w );
					vec3 left = max( fE - took, fE * 0.14 );
					fD -= normalize( toLamp ) * dot( fE - left, vec3( 0.2126, 0.7152, 0.0722 ) );
					fE = left;
				}
			}
			#endif
		#else
			getPointLightInfo( pointLight, geometryPosition, directLight );
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif
	}
	#pragma unroll_loop_end
	{
		// What the field says arrives here, as if it came from the one direction most of it comes from.
		fE *= waver( vAt.xz );
		float lum = max( dot( fE, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
		vec3 way = fD * ( waver( vAt.xz ) / lum );
		float one = min( 1.0, length( way ) );
		directLight.direction = normalize( ( viewMatrix * vec4( way + vec3( 0.0, 1e-4, 0.0 ), 0.0 ) ).xyz );
		directLight.color = fE * one * mix( 0.55, 1.0, fAo );
		directLight.visible = true;
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		fieldGlow = lum;
	}`;

const AMBIENT = /* glsl */ `
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = ( fE * ( 1.0 - one_ ) * 0.55 + texture2D( fieldC, vAt.xz / fieldSize.xy ).rgb + night * ( 0.75 + 0.25 * wN.y ) ) * fAo * AMBIENT_SCALE;`;

export interface Lit {
  /** Metres off the surface at which the light is read. */
  off?: number;
  /** Red of the detail picture is light of its own. */
  glows?: boolean;
  /** Shiny things reflect the hall, as brightly as it is lit about them. */
  shines?: boolean;
  /** More of the shader, and what it needs. */
  vertex?: (s: string) => string;
  fragment?: (s: string) => string;
  uniforms?: Record<string, THREE.IUniform>;
  key?: string;
}

/** Makes a standard material read its light from the field. */
export function lit<M extends THREE.MeshStandardMaterial>(m: M, how: Lit = {}): M {
  const key = `lit ${how.off ?? ''} ${!!how.glows} ${!!how.shines} ${how.key ?? ''}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, how.uniforms);
    let v = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
	{
		vec4 at = vec4( transformed, 1.0 );
		#ifdef USE_INSTANCING
			at = instanceMatrix * at;
		#endif
		vAt = ( modelMatrix * at ).xyz;
	}`,
      );
    const begin = THREE.ShaderChunk.lights_fragment_begin
      .replace(POINT_LOOP, LAMPS)
      // the moon does not reach where a wall stands before it
      .replace(/(getDirectionalLightInfo\( directionalLight, directLight \);)/, '$1\n\t\tdirectLight.color *= fMoon;')
      .replace(/vec3 iblIrradiance = vec3\( 0\.0 \);\s+vec3 irradiance = getAmbientLightIrradiance\( ambientLightColor \);/, AMBIENT.replace('one_', '0.6').replace('AMBIENT_SCALE', '1.0'));
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n#define FIELD_OFF ${(how.off ?? 0.16).toFixed(3)}`)
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
      .replace('#include <lights_fragment_begin>', begin);
    if (how.shines) {
      f = f.replace(
        '#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps
          .replace('irradiance += getIBLIrradiance( geometryNormal );', '')
          .replace('radiance += iblRadiance;', 'radiance += iblRadiance * clamp( 0.10 + fieldGlow * 0.55, 0.0, 1.7 ) * mix( 0.5, 1.0, fAo );'),
      );
    }
    if (how.glows) f = f.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * texelRoughness.r * 8.0;');
    if (how.vertex) v = how.vertex(v);
    if (how.fragment) f = how.fragment(f);
    s.vertexShader = v;
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key;
  return m;
}
