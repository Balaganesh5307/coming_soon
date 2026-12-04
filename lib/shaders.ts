/* ==========================================================================
   UDHAYAM IS COMING — Procedural GLSL Shaders (100% Code, No Image Textures)
   ========================================================================== */

export const COMMON_QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * STAGE 1: Mint-white center spark + soft green halo
 */
export const SPARK_SPRITE_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uPulse;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float core = exp(-r * 9.0);
    float halo = exp(-r * 3.2) * 0.55;
    float intensity = (core + halo) * uPulse;

    vec3 mintWhite = vec3(0.918, 1.0, 0.941); // #eafff0
    vec3 emerald   = vec3(0.176, 1.0, 0.478); // #2dff7a
    vec3 col = mix(emerald, mintWhite, smoothstep(0.15, 0.85, core));

    gl_FragColor = vec4(col * 1.6, intensity * uOpacity);
  }
`;

/**
 * STAGE 1: Thin horizontal anamorphic lens-flare streak
 */
export const ANAMORPHIC_FLARE_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uPulse;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float sx = exp(-abs(p.x) * 2.6);
    float sy = exp(-abs(p.y) * 18.0);
    float streak = sx * sy * uPulse;

    vec3 mintWhite = vec3(0.918, 1.0, 0.941);
    vec3 emerald   = vec3(0.176, 1.0, 0.478);
    vec3 col = mix(emerald, mintWhite, sx * 0.75);

    gl_FragColor = vec4(col * 1.4, streak * uOpacity);
  }
`;

/**
 * STAGE 4 & 6: Irregular cosmic spark-streak ring in polar coordinates
 * Color ramp: #eafff0 -> #7dffa8 -> #2dff7a -> #0f9d58
 */
export const PORTAL_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAngle;
  uniform float uOpacity;
  uniform float uExpand;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float theta = atan(p.y, p.x);

    // Irregular radius & thickness modulated by low-frequency noise
    float angleWave = sin(theta * 2.0 + uAngle * 0.6) * 0.025 + cos(theta * 3.0 - uTime * 0.8) * 0.018;
    float lowFreq = noise(vec2(cos(theta) * 1.8 + uTime * 0.3, sin(theta) * 1.8));
    float targetR = 0.60 + angleWave + (lowFreq - 0.5) * 0.055;

    // Asymmetric "wind" side: thicker & brighter on one side
    float windBias = 0.5 + 0.5 * cos(theta - 0.85);
    float ringWidth = 0.065 + windBias * 0.055 + uExpand * 0.02;

    float dist = abs(r - targetR);
    float baseRing = exp(-pow(dist / ringWidth, 1.75));

    // Fine tangential spiral streaks stretched along angular coordinate & offset by r
    float spiralTheta = theta - uAngle + (r - targetR) * 8.5;
    vec2 streakUv = vec2(spiralTheta * 5.2, r * 22.0 - uTime * 1.6);
    float streaks = fbm(streakUv);
    float fineStreaks = smoothstep(0.32, 0.88, streaks);

    // Outward wisps blown backward on the wind side
    float outwardMask = smoothstep(targetR - 0.03, targetR + 0.28, r) * (1.0 - smoothstep(targetR + 0.12, 0.98, r));
    float wisps = outwardMask * fineStreaks * (0.4 + windBias * 0.85);

    // Soft outer green glow bleed
    float outerBleed = exp(-max(0.0, r - targetR) * 5.5) * 0.28 * (1.0 - smoothstep(0.85, 1.0, r));

    float brightness = baseRing * (0.55 + 0.95 * fineStreaks) + wisps * 0.85 + outerBleed;

    // Color ramp: #eafff0 -> #7dffa8 -> #2dff7a -> #0f9d58
    vec3 coreWhite   = vec3(0.918, 1.000, 0.941); // #eafff0
    vec3 mintBright  = vec3(0.490, 1.000, 0.659); // #7dffa8
    vec3 emerald     = vec3(0.176, 1.000, 0.478); // #2dff7a
    vec3 deepEmerald = vec3(0.059, 0.616, 0.345); // #0f9d58

    vec3 col = mix(deepEmerald, emerald, smoothstep(0.15, 0.55, brightness));
    col = mix(col, mintBright, smoothstep(0.5, 0.95, brightness));
    col = mix(col, coreWhite, smoothstep(0.9, 1.45, brightness));

    float alpha = clamp(brightness, 0.0, 1.0) * (1.0 - smoothstep(0.92, 1.0, r)) * uOpacity;
    if (alpha <= 0.002) discard;

    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

/**
 * STAGE 4 & 5: Inner dark-green log-spiral vortex cross-fading into space nebula
 * Fades to transparent in Stage 6 to reveal the hero poster behind.
 */
export const INNER_VORTEX_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uNebulaMix; // 0 = dark-green spiral, 1 = deep-space nebula
  uniform float uAlpha;     // fades to 0 in Stage 6
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float theta = atan(p.y, p.x);

    // 1. Dark-green log-spiral swirl (Stage 4)
    float logR = log(max(r, 0.02));
    float spiralAngle = theta - 3.2 * logR + uTime * 0.7;
    vec2 spiralUv = vec2(cos(spiralAngle), sin(spiralAngle)) * (1.8 + r * 2.0);
    float swirlNoise = fbm(spiralUv + uTime * 0.15);
    vec3 deepGreen = vec3(0.059, 0.616, 0.345);
    vec3 greenVortex = mix(vec3(0.01, 0.05, 0.03), deepGreen * 0.75, smoothstep(0.25, 0.85, swirlNoise));

    // 2. Deep-space nebula (Stage 5): navy #0a1030, purple #3a1a6e, magenta #8a2b8a + stars
    float nebRot = theta + uTime * 0.12;
    vec2 nebUv = vec2(cos(nebRot), sin(nebRot)) * r * 2.4 + vec2(uTime * 0.05, -uTime * 0.04);
    float n1 = fbm(nebUv);
    float n2 = fbm(nebUv * 1.8 + 3.1);

    vec3 navy    = vec3(0.039, 0.063, 0.188); // #0a1030
    vec3 purple  = vec3(0.227, 0.102, 0.431); // #3a1a6e
    vec3 magenta = vec3(0.541, 0.169, 0.541); // #8a2b8a

    vec3 nebulaCol = mix(navy, purple, smoothstep(0.28, 0.72, n1));
    nebulaCol = mix(nebulaCol, magenta, smoothstep(0.58, 0.88, n2) * 0.55);

    // Tiny twinkling stars
    vec2 starCell = floor(nebUv * 18.0);
    float starRand = hash(starCell);
    float starTwinkle = 0.5 + 0.5 * sin(uTime * 3.5 + starRand * 30.0);
    float star = step(0.972, starRand) * starTwinkle * 0.85;
    nebulaCol += vec3(0.85, 0.92, 1.0) * star;

    vec3 col = mix(greenVortex, nebulaCol, uNebulaMix);

    // Thin dark rim inside the ring edge for depth
    float innerRimShadow = 1.0 - smoothstep(0.78, 0.98, r) * 0.65;
    col *= innerRimShadow;

    float edgeMask = 1.0 - smoothstep(0.88, 1.0, r);
    gl_FragColor = vec4(col, edgeMask * uAlpha);
  }
`;
