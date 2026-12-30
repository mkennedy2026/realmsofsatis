/** The molten rock a Magma Hound leaves. All the pools are one surface, so that where they overlap they run together. */
import * as THREE from 'three';

export const MOST_POOLS = 16;
/** Room round a pool, in radii, for its torn edge and the scorching past it. */
export const SPILL = 1.8;

export interface Pool {
  x: number;
  y: number;
  r: number;
  toX?: number;
  toY?: number;
  left: number;
  total: number;
}

const V = /* glsl */ `
varying vec2 at;
void main() {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  at = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// pools: x, z, radius, age from 0 (just spilled) to 1 (gone).
const F = /* glsl */ `
varying vec2 at;
uniform vec4 pools[ ${MOST_POOLS} ]; uniform vec2 ends[ ${MOST_POOLS} ]; uniform int count; uniform float seconds;
vec2 h2( vec2 p ) { vec3 q = fract( p.xyx * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float grain( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h2( i ).x, h2( i + vec2( 1, 0 ) ).x, f.x ), mix( h2( i + vec2( 0, 1 ) ).x, h2( i + 1.0 ).x, f.x ), f.y ); }
float fbm( vec2 p ) { return grain( p ) * .57 + grain( p * 2.13 + 7.1 ) * .29 + grain( p * 4.41 + 3.7 ) * .14; }
/** Distance to the nearest seam between plates of crust, and a number for the plate. */
vec2 plates( vec2 p ) {
  vec2 g = floor( p ), f = fract( p ), a = vec2( 0 ), own = vec2( 0 ); float near_ = 8.0;
  for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 o = vec2( i, j ), v = o + h2( g + o ) - f; float d = dot( v, v ); if ( d < near_ ) { near_ = d; a = v; own = g + o; } }
  float seam = 8.0;
  for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { vec2 o = vec2( i, j ), v = o + h2( g + o ) - f; if ( dot( v - a, v - a ) > .0001 ) seam = min( seam, dot( .5 * ( a + v ), normalize( v - a ) ) ); }
  return vec2( seam, h2( own + 17.0 ).x );
}
void main() {
  // The outline is torn by noise fixed to the floor: lobes and bays, never a circle.
  vec2 warp = vec2( fbm( at * 2.3 ), fbm( at * 2.3 + 19.0 ) ) - .5;
  float ragged = ( fbm( at * 3.1 + 5.0 ) - .5 ) * .46 + ( grain( at * 11.0 ) - .5 ) * .1;
  float deep = 0.0, sum = 0.0, age = 0.0, halo = 0.0;
  for ( int i = 0; i < ${MOST_POOLS}; i ++ ) {
    if ( i >= count ) break;
    vec4 p = pools[ i ];
    float spread = .72 + .28 * smoothstep( 0.0, .12, p.w );
    vec2 axis = ends[i] - p.xy;
    bool trench = dot(axis,axis) > .001;
    vec2 foot = p.xy + axis * clamp(dot(at - p.xy,axis) / max(.001,dot(axis,axis)),0.0,1.0);
    float s = 1.0 - length( at + warp * (trench ? .09 : .34) - foot ) / ( p.z * (trench ? 1.0 : spread) );
    halo = max( halo, smoothstep( -.4, .15, s + ragged ) * ( 1.0 - smoothstep( .8, 1.0, p.w ) ) );
    float k = exp( 7.0 * s ); sum += k; age += k * p.w;
    deep += exp( 9.0 * s );
  }
  if ( sum <= 0.0 ) discard;
  age /= sum;
  // A soft union: necks fill in between neighbours.
  float s = log( deep ) / 9.0 + ragged;
  float body = smoothstep( -.02, .09, s );
  float fade = 1.0 - smoothstep( .82, 1.0, age );
  float cool = smoothstep( .05, .8, age );

  vec2 flow = vec2( seconds * .09, -seconds * .06 );
  vec2 q = at * 2.3 + warp * 2.1 + ( vec2( fbm( at * 5.5 ), fbm( at * 5.5 + 31.0 ) ) - .5 ) * .75;
  vec2 pl = plates( q );
  float churn = fbm( at * 2.0 + flow * 2.0 + warp * 2.0 );
  float flick = .86 + .14 * grain( at * 2.6 + vec2( seconds * 2.7, -seconds * 1.9 ) ) + .05 * sin( seconds * 11.0 + pl.y * 31.0 );

  // Open melt in the middle; it closes over as the pool ages.
  float open_ = smoothstep( .28, .62, s + ( churn - .5 ) * .9 - cool * .75 );
  float wide = mix( .11, .022, cool ) * ( .15 + 1.7 * grain( at * 3.3 ) );
  // Some seams have healed over, others gape.
  float vein = .12 + .88 * smoothstep( .3, .68, fbm( at * 1.9 + 41.0 ) );
  float crack = ( 1.0 - smoothstep( wide * .35, wide + .025, pl.x ) );
  float glowNear = exp( -pl.x * mix( 7.0, 16.0, cool ) ) * vein;

  float tooth = fbm( at * 13.0 );
  vec3 crust = vec3( .017, .012, .01 ) * ( .5 + 1.4 * tooth ) * ( .75 + .5 * pl.y );
  crust += vec3( .014, .011, .01 ) * smoothstep( .55, .8, grain( at * 27.0 ) ) * cool; // ash
  float warm = 1.0 - smoothstep( .3, .95, age );
  crust += vec3( .22, .018, .002 ) * glowNear * ( .25 + .75 * warm );

  vec3 seamHot = mix( vec3( .42, .024, .002 ), mix( vec3( 1.2, .12, .004 ), vec3( 1.9, .48, .022 ), smoothstep( .35, .85, churn ) ), warm );
  vec3 c = mix( crust, seamHot * flick, crack * vein * smoothstep( -.02, .2, s + .08 ) * ( 1.0 - .45 * smoothstep( .6, 1.0, age ) ) );

  // The bright core: streaked, with dark skins riding on it.
  float ribbon = 1.0 - abs( fbm( at * 3.4 + flow * 3.0 + warp * 3.0 ) - .5 ) * 2.0;
  vec3 melt = mix( vec3( .55, .032, .002 ), vec3( 1.5, .25, .006 ), smoothstep( .5, .96, ribbon ) );
  melt += vec3( 1.0, .55, .05 ) * smoothstep( .9, 1.0, ribbon ) * ( 1.0 - cool );
  float skin = smoothstep( .47, .62, fbm( at * 4.6 + warp * 2.0 - flow * 2.0 ) );
  melt = mix( melt, vec3( .07, .008, .002 ), skin * ( .7 + .25 * cool ) );
  c = mix( c, melt * flick, open_ );
  // A thick lip of cooled rock at the edge, with the heat showing under it here and there.
  float lip = 1.0 - smoothstep( .06, .24, s );
  c = mix( c, crust * .65, lip * .85 );
  c += vec3( .8, .09, .004 ) * warm * flick * smoothstep( .55, .8, grain( at * 7.0 + 3.0 ) ) * ( 1.0 - smoothstep( .0, .09, abs( s - .045 ) ) );

  // Scorched stone and spatter round about.
  float drop = smoothstep( .76, .86, grain( at * 9.0 + 11.0 ) ) * smoothstep( .25, .8, halo ) * ( 1.0 - body );
  vec3 around = mix( vec3( .006, .003, .002 ), vec3( 1.1, .14, .006 ) * flick * warm + vec3( .015, .006, .004 ), drop );
  float a = max( body * .98, max( halo * .55, drop * .9 ) ) * fade;
  if ( a < .004 ) discard;
  gl_FragColor = vec4( mix( around, c, body ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * a, a );
}`;

export class Lava {
  readonly mesh: THREE.Mesh;
  private readonly pools = Array.from({ length: MOST_POOLS }, () => new THREE.Vector4());
  private readonly ends = Array.from({ length: MOST_POOLS }, () => new THREE.Vector2());
  private readonly uniforms = { ends: { value: this.ends }, pools: { value: this.pools }, count: { value: 0 }, seconds: { value: 0 } };

  constructor(scene: THREE.Scene) {
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(
      flat,
      new THREE.ShaderMaterial({
        vertexShader: V,
        fragmentShader: F,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3; // under rings, shadows and bars
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(pools: readonly Pool[], seconds: number): void {
    const n = Math.min(pools.length, MOST_POOLS);
    this.uniforms.count.value = n;
    this.uniforms.seconds.value = seconds;
    this.mesh.visible = n > 0;
    if (!n) return;
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const { x, y, r, left, total, toX = x, toY = y } = pools[i];
      this.ends[i].set(toX, toY);
      this.pools[i].set(x, y, r, Math.min(1, Math.max(0, 1 - left / total)));
      const room = r * SPILL;
      [x0, x1, y0, y1] = [Math.min(x0, x - room, toX - room), Math.max(x1, x + room, toX + room), Math.min(y0, y - room, toY - room), Math.max(y1, y + room, toY + room)];
    }
    this.mesh.position.set((x0 + x1) / 2, 0.017, (y0 + y1) / 2);
    this.mesh.scale.set((x1 - x0) / 2, 1, (y1 - y0) / 2);
  }
}
