// Every custom material of the hall. Per-rack state (glow, last data pulse, last power
// surge, morph) lives in a 1-row float texture so a shader can look it up by rack index.

import {
  AdditiveBlending,
  BackSide,
  Color,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

const COMMON = /* glsl */ `
  float hash11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  vec4 rackState(sampler2D tex, float rack) { return rack < 0. ? vec4(0., -10., -10., 0.) : texelFetch(tex, ivec2(int(rack), 0), 0); }
  // Lines close to the lens fade out instead of slicing through it; a lit rack lets you get closer
  float nearFade(float depth, float glow) { return mix(smoothstep(1., 2.8, depth), smoothstep(.25, 1.5, depth), glow); }
  // On load, a front sweeps down the aisle and the hall draws itself behind it, with a bright edge
  float reveal(float d, float front) { return smoothstep(front, front - 2.5, d) + .9 * exp(-abs(d - front) * 2.5) * step(d, front + .4); }
`;

/** Theme-dependent knobs shared by the custom materials. */
export type Look = {
  dark: boolean;
  accent: Color;
  ok: Color;
  ink: Color;
  bg: Color;
};

/** Light adds up on the dark theme; on paper it has to be painted over. */
const blend = (m: ShaderMaterial, dark: boolean) => {
  m.blending = dark ? AdditiveBlending : NormalBlending;
};

// ---------- Wireframe details: trays, rack frames, unit lines ----------

// Per layer: alpha at rest (light theme), at rest (dark theme), when lit, fog start, fog end
// 0 floor · 1 overhead · 2 rack frame · 3 rack detail · 4 pillars
const LAYERS = [
  [0.2, 0.26, 0.3, 2.5, 19],
  [0.22, 0.26, 0.85, 2.5, 18],
  [0.45, 0.5, 1, 3, 22],
  [0.3, 0.36, 0.85, 1.5, 10],
  [0.16, 0.2, 0.16, 4, 24],
];

export function wireMaterial(racks: Texture) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uRacks: { value: racks },
      uColor: { value: new Color() },
      uGain: { value: 1 },
      uFocus: { value: 0 },
      uReveal: { value: 1e4 },
      uLayers: { value: LAYERS.map(([l, , lit, a, b]) => new Vector4(l, lit, a, b)) },
    },
    vertexShader: /* glsl */ `
      ${COMMON}
      attribute float aRack;
      attribute float aLayer;
      uniform sampler2D uRacks;
      uniform vec4 uLayers[5];
      uniform float uFocus, uReveal;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float glow = rackState(uRacks, aRack).r;
        vec4 L = uLayers[int(aLayer + .5)];
        float fog = 1. - smoothstep(L.z, mix(L.w, max(L.w, 18.), glow), depth);
        float near = aRack < 0. ? smoothstep(.25, 1.5, depth) : nearFade(depth, glow);
        float dim = 1. - .4 * uFocus;
        vAlpha = mix(L.x, L.y, glow) * fog * near * (dim + (1. - dim) * glow) * reveal(-position.z, uReveal);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      void main() { gl_FragColor = vec4(uColor * uGain, vAlpha); }`,
  });
}

export function setWireLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent);
  m.uniforms.uGain.value = look.dark ? 1.6 : 1;
  (m.uniforms.uLayers.value as Vector4[]).forEach((v, i) => (v.x = LAYERS[i][look.dark ? 1 : 0]));
  blend(m, look.dark);
}

// ---------- Status LEDs, blinking from a hash, swept by data and power pulses ----------

export function ledMaterial(racks: Texture) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uRacks: { value: racks },
      uTime: { value: 0 },
      uFocus: { value: 0 },
      uReveal: { value: 1e4 },
      uScale: { value: 600 },
      uDpr: { value: 1 },
      uColor: { value: new Color() },
      uOk: { value: new Color() },
      uGain: { value: 1 },
    },
    vertexShader: /* glsl */ `
      ${COMMON}
      attribute float aRack;
      attribute float aKind; // 0 status, 1 gpu activity, 2 switch port, 3 light strip (steady)
      attribute float aSeed;
      uniform sampler2D uRacks;
      uniform float uTime, uFocus, uReveal, uScale, uDpr;
      varying float vAlpha;
      varying float vKind;
      varying float vWave;
      void main() {
        vec4 rack = rackState(uRacks, aRack);
        float glow = rack.r;
        bool strip = aKind > 2.5;
        float rate = aKind > 1.5 ? 7. : aKind > .5 ? 2.5 : .35;
        float duty = aKind > 1.5 ? .45 : aKind > .5 ? .55 : .8;
        float tick = floor(uTime * rate * (.7 + hash11(aSeed * 1.7) * .6) + hash11(aSeed * 3.1) * 10.);
        float on = strip ? 1. : step(hash12(vec2(aSeed, tick)), duty + (.95 - duty) * glow);
        // A data packet sweeps the rack top-down, a power surge bottom-up
        float h = (2.3 - position.y) / 2.3;
        float w = (uTime - rack.g) * 1.7;
        float s = (uTime - rack.b) * 1.4;
        float wave = (w >= 0. && w < 1.3 && abs(w - h) < .09) || (s >= 0. && s < 1.3 && abs(s - (1. - h)) < .09) ? 1. : 0.;
        on = max(on, wave);
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float fog = 1. - smoothstep(1.5, 12. + 8. * glow, depth);
        // Light strips breathe slowly, a soft wave running down the hall
        float level = strip ? .4 * (.75 + .25 * sin(uTime * .7 + position.z * .35)) : wave > 0. ? 1. : .5 + .5 * glow;
        vAlpha = on * level * fog * nearFade(depth, glow) * (1. - .4 * uFocus * (1. - glow));
        vAlpha *= smoothstep(uReveal, uReveal - 1.5, -position.z);
        vKind = aKind;
        vWave = wave;
        float size = wave > 0. ? .022 : strip ? .018 : .015;
        gl_PointSize = vAlpha <= .01 ? 0. : clamp(uScale * size / depth, 1.2, 5.) * uDpr;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uOk;
      uniform float uGain;
      varying float vAlpha;
      varying float vKind;
      varying float vWave;
      void main() {
        float d = length(gl_PointCoord - .5);
        float core = smoothstep(.5, .1, d);
        vec3 c = vKind < .5 && vWave < .5 ? uOk : uColor;
        gl_FragColor = vec4(c * uGain * (1. + vWave), vAlpha * core);
      }`,
  });
}

export function setLedLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent);
  m.uniforms.uOk.value.copy(look.ok);
  m.uniforms.uGain.value = look.dark ? 3.2 : 1;
  blend(m, look.dark);
}

// ---------- Volumetric light shaft, raymarched through its bounding box ----------

export const BEAM_STEPS = 8;

/**
 * The mesh is the beam's bounding box, apex at the origin and the beam along -y.
 * Each pixel marches the camera ray across the box and integrates a soft cone of haze.
 * Back faces with no depth test, so the beam still shows when the camera is inside the box;
 * the floor and anything below it are cut by the world-space height fade instead.
 */
export function beamMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: BackSide,
    uniforms: {
      uTime: { value: 0 },
      uFrame: { value: 0 },
      uColor: { value: new Color() },
      uIntensity: { value: 0 },
      uDensity: { value: 1.6 },
      uLength: { value: 3 },
      uR0: { value: 0.07 },
      uR1: { value: 0.62 },
      uCamLocal: { value: new Vector3() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      ${COMMON}
      #define STEPS ${BEAM_STEPS}
      uniform mat4 modelMatrix;
      uniform float uTime, uFrame, uIntensity, uDensity, uLength, uR0, uR1;
      uniform vec3 uColor, uCamLocal;
      varying vec3 vLocal;
      // Interleaved gradient noise: jitters the samples so 8 steps read as grain, not slices
      float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main() {
        vec3 ro = uCamLocal;
        vec3 rd = normalize(vLocal - ro);
        vec3 lo = vec3(-uR1, -uLength, -uR1);
        vec3 hi = vec3(uR1, 0., uR1);
        vec3 inv = 1. / rd;
        vec3 a = (lo - ro) * inv, b = (hi - ro) * inv;
        vec3 tmin = min(a, b), tmax = max(a, b);
        float t0 = max(max(max(tmin.x, tmin.y), tmin.z), 0.);
        float t1 = min(min(tmax.x, tmax.y), tmax.z);
        if (t1 <= t0) discard;
        float dt = (t1 - t0) / float(STEPS);
        float j = ign(gl_FragCoord.xy + mod(uFrame, 64.) * 5.588);
        float sum = 0.;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * (t0 + dt * (float(i) + j));
          float h = clamp(-p.y / uLength, 0., 1.);
          float r = mix(uR0, uR1, h);
          float core = 1. - smoothstep(r * .2, r, length(p.xz));
          float fall = smoothstep(0., .04, h) * pow(1. - h, 1.2);
          float y = (modelMatrix * vec4(p, 1.)).y;
          // Streaks hang vertically and drift down slowly
          float streak = vnoise(vec3(p.x * 6., p.y * .9 + uTime * .18, p.z * 6.));
          sum += core * fall * smoothstep(0., .35, y) * mix(.45, 1.7, streak);
        }
        float alpha = 1. - exp(-sum * dt * uDensity);
        float dist = t0 + (t1 - t0) * .5;
        alpha *= (1. - smoothstep(5., 20., dist)) * smoothstep(.3, 1.2, t0 + .3);
        gl_FragColor = vec4(uColor, alpha * uIntensity);
      }`,
  });
}

export function setBeamLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent).lerp(new Color(1, 1, 1), look.dark ? 0.35 : 0);
  blend(m, look.dark);
}

// ---------- Light from a column's LED strip spilling onto the wall around it ----------

export function washMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new Color() }, uGain: { value: 0.1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain, uTime;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        float across = exp(-abs(vUv.x - .5) * 9.);
        float up = smoothstep(0., .25, vUv.y) * smoothstep(1., .82, vUv.y) * (.55 + .45 * vUv.y);
        float fog = 1. - smoothstep(4., 18., vDepth);
        gl_FragColor = vec4(uColor, uGain * across * up * fog);
      }`,
  });
}

export function setWashLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent);
  m.uniforms.uGain.value = look.dark ? 0.16 : 0.05;
  blend(m, look.dark);
}

// ---------- Motes falling through a lit beam, and only visible in it ----------

export function beamDustMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uScale: { value: 600 },
      uDpr: { value: 1 },
      uColor: { value: new Color() },
      uGain: { value: 1 },
      uApex: { value: new Vector3() },
      uAxis: { value: new Vector3() },
      uSide: { value: new Vector3() },
      uFront: { value: new Vector3() },
      uLength: { value: 3 },
      uR0: { value: 0.07 },
      uR1: { value: 0.62 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCyl; // height 0..1, angle, radius fraction
      attribute float aSeed;
      uniform float uTime, uEnergy, uScale, uDpr, uLength, uR0, uR1;
      uniform vec3 uApex, uAxis, uSide, uFront;
      varying float vAlpha;
      void main() {
        float v = .7 + .6 * aSeed;
        float h = fract(aCyl.x + uTime * .035 * v);
        float ang = aCyl.y + sin(uTime * .21 * v + aSeed * 6.283) * .35;
        float r = mix(uR0, uR1, h) * aCyl.z;
        vec3 p = uApex + uAxis * (h * uLength) + (uSide * cos(ang) + uFront * sin(ang)) * r;
        p += vec3(sin(uTime * .4 * v + aSeed * 20.), 0., cos(uTime * .35 * v + aSeed * 13.)) * .025;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float sparkle = mix(1., 2.5 * pow(.5 + .5 * sin(2.3 * v * uTime + aSeed * 40.), 4.), .6);
        float a = uEnergy * sparkle * smoothstep(0., .08, h) * (1. - .65 * h) * (1. - .6 * aCyl.z * aCyl.z) * smoothstep(0., .2, p.y);
        vAlpha = clamp(a * (1. - smoothstep(4., 16., depth)) * smoothstep(.3, 1.2, depth), 0., 1.);
        float size = mix(.008, .026, fract(aSeed * 7.31));
        gl_PointSize = vAlpha <= .01 ? 0. : clamp(uScale * size / depth, .8, 5.) * uDpr;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - .5);
        gl_FragColor = vec4(uColor * uGain, vAlpha * smoothstep(.5, .1, d));
      }`,
  });
}

// ---------- Suspended dust and the cold air rising from the perforated tiles ----------

export function dustMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 600 },
      uDpr: { value: 1 },
      uColor: { value: new Color() },
      uGain: { value: 1 },
      uRest: { value: 0.3 },
      uCamD: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aType; // 0 suspended dust, 1 rising air
      attribute float aLife;
      attribute vec3 aVel;
      uniform float uTime, uScale, uDpr, uRest, uCamD;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float a;
        if (aType < .5) {
          // A slow Lissajous drift, wrapped to a window that travels with the camera
          float t = uTime + aSeed * 100.;
          p += vec3(sin(t * .13) * .18, sin(t * .09 + 2.) * .14, cos(t * .11) * .18);
          float start = uCamD - 4.;
          p.z = -(start + mod(-p.z - start, 26.));
          a = uRest;
        } else {
          // Born on a perforated tile, drifts up and toward the racks, fades out
          float age = mod(uTime + aSeed * aLife, aLife);
          p += aVel * age;
          a = .9 * sin(3.14159 * age / aLife);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        vAlpha = clamp(a * (1. - smoothstep(1.5, 12., depth)) * smoothstep(.3, 1.4, depth), 0., 1.);
        gl_PointSize = vAlpha <= .01 ? 0. : clamp(uScale * .012 / depth, .8, 3.) * uDpr;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - .5);
        gl_FragColor = vec4(uColor * uGain, vAlpha * smoothstep(.5, 0., d));
      }`,
  });
}

export function setDustLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent).lerp(look.ink, look.dark ? 0.35 : 0);
  m.uniforms.uGain.value = look.dark ? 1.4 : 0.8;
  if ('uRest' in m.uniforms) m.uniforms.uRest.value = look.dark ? 0.32 : 0.26;
  blend(m, look.dark);
}

// ---------- The post's tag, morphing out of the rack front as a cloud of points ----------

export function glyphMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uGlow: { value: 0 },
      uScale: { value: 600 },
      uDpr: { value: 1 },
      uColor: { value: new Color() },
      uGain: { value: 1 },
      uAisle: { value: new Vector3() }, // from the rack toward the aisle
    },
    vertexShader: /* glsl */ `
      ${COMMON}
      attribute vec3 aTo;
      attribute float aSeed;
      attribute float aOrder; // height rank, 1 at the top: both shapes are paired by it
      uniform float uTime, uMorph, uGlow, uScale, uDpr;
      uniform vec3 uAisle;
      varying float vAlpha;
      varying float vGlint;
      void main() {
        // Mostly a sweep from the top of the rack down, a little random so the edge isn't a line
        float delay = mix(aSeed, 1. - aOrder, .75);
        float s = .45;
        float p = clamp((uMorph - delay * (1. - s)) / s, 0., 1.);
        float e = p < .5 ? .5 * pow(2. * p, 3.) : 1. - .5 * pow(2. - 2. * p, 3.);
        vec3 pos = mix(position, aTo, e);
        // On the way, points bow out into the aisle and churn, then settle
        float arc = sin(3.14159 * e) * mix(.4, 1., aSeed);
        pos += arc * (uAisle * .55 + vec3(0., .15, 0.));
        vec3 q = pos * 2.3 + vec3(0., 0., uTime * .5);
        vec3 churn = vec3(vnoise(q), vnoise(q + 17.1), vnoise(q + 41.7)) - .5;
        pos += churn * .7 * sqrt(sin(3.14159 * p));
        // Formed, the glyph breathes
        pos.y += e * sin(uTime * 1.3 + aSeed * 40.) * .006;
        vec4 mv = modelViewMatrix * vec4(pos, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        float twinkle = .7 + .3 * sin(uTime * (1.5 + aSeed * 2.) + aSeed * 60.);
        vGlint = e * step(hash12(vec2(aSeed * 917., floor(uTime * 12.))), .04);
        float rest = .08 + .2 * uGlow;
        vAlpha = mix(rest, 1., e) * twinkle * (1. - smoothstep(3., 16., depth)) * smoothstep(.4, 1.6, depth);
        gl_PointSize = vAlpha <= .01 ? 0. : clamp(uScale * mix(.008, .013, e) * (1. + vGlint) / depth, .8, 5.) * uDpr;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      varying float vGlint;
      void main() {
        float d = length(gl_PointCoord - .5);
        gl_FragColor = vec4(uColor * uGain * (1. + 2. * vGlint), vAlpha * smoothstep(.5, .05, d));
      }`,
  });
}

export function setGlyphLook(m: ShaderMaterial, look: Look) {
  m.uniforms.uColor.value.copy(look.accent);
  m.uniforms.uGain.value = look.dark ? 2.2 : 1;
  blend(m, look.dark);
}

// ---------- Packets: comet trails along their route, with a bright head ----------

export function trailMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new Color() }, uGain: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        vAlpha = aAlpha * (1. - smoothstep(3., 22., depth)) * smoothstep(.3, 1.6, depth);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      void main() { gl_FragColor = vec4(uColor * uGain, vAlpha); }`,
  });
}

export function sparkMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new Color() }, uGain: { value: 1 }, uScale: { value: 600 }, uDpr: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      uniform float uScale, uDpr;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        vAlpha = aAlpha * (1. - smoothstep(3., 22., depth)) * smoothstep(.3, 1.6, depth);
        gl_PointSize = clamp(uScale * .035 / depth, 2., 9.) * uDpr;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uGain;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - .5);
        gl_FragColor = vec4(uColor * uGain, vAlpha * pow(smoothstep(.5, 0., d), 2.));
      }`,
  });
}

export function setTrailLook(m: ShaderMaterial, look: Look, gain: number) {
  m.uniforms.uColor.value.copy(look.accent);
  m.uniforms.uGain.value = look.dark ? gain : 1;
  blend(m, look.dark);
}

// ---------- Raised floor: tile joints, perforated tiles and a slow scan, in the shader ----------

export function floorMaterial(length: number) {
  const m = new MeshStandardMaterial({ roughness: 0.42, metalness: 0.1 });
  const uniforms = {
    uLine: { value: new Color() },
    uLineA: { value: 0.3 },
    uHoleA: { value: 0.4 },
    uDarken: { value: 0 },
    uLength: { value: length },
    uTime: { value: 0 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vFloor;
        uniform vec3 uLine;
        uniform float uLineA, uHoleA, uDarken, uLength, uTime;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec2 g = vFloor / .6;
          vec2 w = fwidth(g);
          vec2 e = abs(fract(g - .5) - .5) / max(w, 1e-4);
          // Once a tile shrinks to a few pixels, fade the joints rather than let them moiré
          float joint = (1. - min(min(e.x, e.y), 1.)) * (1. - smoothstep(.08, .3, max(w.x, w.y)));
          // Perforated tiles: the row in front of each rack, in the cold aisle
          float ax = abs(vFloor.x);
          float d = -vFloor.y;
          float dc = (floor(d / .6) + .5) * .6;
          float zone = step(1.2, ax) * step(ax, 1.8) * step(mod(dc, 1.15), .75) * step(0., dc) * step(dc, uLength);
          vec2 q = fract(vec2(ax - 1.2, d) / .6 * 7.) - .5;
          float hw = fwidth(length(q)) + .02;
          float hole = (1. - smoothstep(.2 - hw, .2 + hw, length(q))) * zone * (1. - smoothstep(.15, .5, hw));
          // A scan line rolls slowly down the aisle
          float scan = mix(.55, 1.6, pow(.5 + .5 * sin(6.2832 * (d * .045 - uTime * .035)), 7.));
          float ink = (joint * uLineA + hole * uHoleA) * mix(1., scan, 1. - uDarken);
          totalEmissiveRadiance += uLine * ink * (1. - uDarken);
          diffuseColor.rgb *= 1. - ink * uDarken;
        }`,
      );
  };
  return { material: m, uniforms };
}

// ---------- Glossy floor: a low-resolution mirror, blurred and weighted by Fresnel ----------

export const ReflectionShader = {
  name: 'DatacenterReflection',
  uniforms: {
    color: { value: null as Color | null },
    tDiffuse: { value: null as Texture | null },
    textureMatrix: { value: null },
    uStrength: { value: 1 },
    uTexel: { value: new Vector2(1 / 512, 1 / 512) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.);
      vWorld = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform vec2 uTexel;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vec2 uv = vUv.xy / vUv.w;
      // Rough floor: blur grows with distance so far reflections smear into streaks
      float dist = length(cameraPosition - vWorld);
      float r = mix(1.5, 4., smoothstep(2., 12., dist));
      vec3 c = texture2D(tDiffuse, uv).rgb * .2;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * .785398 + .39;
        vec2 o = vec2(cos(a), sin(a) * 2.2) * uTexel * r * (mod(float(i), 2.) < .5 ? 1. : 2.);
        c += texture2D(tDiffuse, uv + o).rgb * .1;
      }
      vec3 V = normalize(cameraPosition - vWorld);
      float fresnel = .04 + .96 * pow(1. - max(V.y, 0.), 5.);
      float fog = 1. - smoothstep(3., 20., dist);
      gl_FragColor = vec4(c * uStrength * fresnel * fog, 1.);
    }`,
};

// ---------- Final pass: chromatic fringe, vignette toward the page, film grain ----------

export const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as Texture | null },
    uTime: { value: 0 },
    uBg: { value: new Color() },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.5 },
    uFringe: { value: 0.0025 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uFringe;
    uniform vec3 uBg;
    varying vec2 vUv;
    float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - .5;
      float r2 = dot(d, d);
      vec2 off = d * r2 * uFringe * 4.;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // Fade the frame into the page color rather than to black, so it sits in the page
      c = mix(c, uBg, smoothstep(.12, .62, r2 * 2.) * uVignette);
      // Film grain at 24 fps, strongest in the midtones so the empty page around stays clean
      float L = dot(c, vec3(.2126, .7152, .0722));
      float f = floor(uTime * 24.);
      float n = rand(gl_FragCoord.xy + f * 17.13) + rand(gl_FragCoord.xy * 1.37 + f * 3.71) - 1.;
      c += n * uGrain * mix(1., 4. * L * (1. - L), .75);
      gl_FragColor = vec4(c, 1.);
    }`,
};
