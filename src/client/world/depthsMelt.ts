/** Opaque molten surface inside the baked sluice. Movement is driven by snapshot time. */
import * as THREE from 'three';

export function meltMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { flowTime: { value: 0 } },
    vertexShader: `varying vec2 vat;
      void main() {
        vat = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec2 vat; uniform float flowTime;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float grain(vec2 p) {
        vec2 b = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(b), hash(b + vec2(1,0)), f.x), mix(hash(b + vec2(0,1)), hash(b + 1.), f.x), f.y);
      }
      void main() {
        // Different velocities break and join the incandescent ribbons around cooler slag.
        vec2 p = vec2(4.2 * vat.x - flowTime * 2.4, 7.8 * vat.y);
        p.y += .64 * grain(p * .79 - vec2(0., flowTime * .3));
        float terrain = grain(p) * .67 + grain(p * 2.1) * .23 + .1 * grain(p * 5.);
        float fissure = abs(terrain - .51);
        float broad = 1. - smoothstep(.035, .184, fissure);
        float core = 1. - smoothstep(.002, .064, fissure);
        float bank = smoothstep(0., .11, min(vat.y, 1. - vat.y));
        vec3 crust = vec3(.18, .014, .004) * (.8 + .9 * grain(p * 12.));
        vec3 lava = crust + vec3(1.13, .095, .009) * broad + vec3(1.63, .52, .033) * core;
        gl_FragColor = vec4(lava * mix(.43, 1., bank), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
