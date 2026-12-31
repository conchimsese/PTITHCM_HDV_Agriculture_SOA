import { useEffect, useRef } from 'react';
import * as THREE from 'three';

// ─── Tunable Visual & Wind Parameters ─────────────────────────────
const IMAGE_URL = '/images/login-bg-rice-closeup.webp';
// 1.14x + slight top-left bias ensures clean parallax/wind bleed AND fully pushes
// the small bottom-right corner star (~5–7.5% inward) outside the viewport.
const BASE_SCALE = 1.14;
const CROP_BIAS_X = 0.24; // 0 = anchor left (crop right), 0.5 = centered, 1 = anchor right.
const CROP_BIAS_Y = 0.26; // 0 = anchor bottom (crop top), 0.5 = centered, 1 = anchor top.

// Horizon & background lock mask (in texture UV space, 0 = bottom, 1 = top).
const RICE_MASK_TOP = 0.64; // At or above 0.64: sky, sun, and palm treeline stay 100% frozen.
const RICE_MASK_BOTTOM = 0.42; // At or below 0.42: full swaying intensity in foreground rice.
const ROOT_FADE_TOP = 0.16; // Gently damp motion toward bottom edge (stems anchored in soil).

// Setting sun position measured directly from the close-up photo.
const SUN_UV = new THREE.Vector2(0.6, 0.74);

// Two-tier wind animation (travels left -> right matching foreground panicle sway).
const WIND_SPEED = 1.1; // Primary gust speed (secondary flutter runs at 2x = 2.2).
const WIND_STRENGTH_X = 0.0055; // Horizontal UV sway amplitude (recommended 0.0045 - 0.0065).
const WIND_STRENGTH_Y = 0.001; // Subtle vertical UV dip amplitude.

const PARALLAX_STRENGTH = 0.012; // Gentle mouse parallax inside bleed margins.
const PARALLAX_LERP = 0.04; // Smooth lerp factor per 60fps frame.

const PARTICLE_COUNT = 80; // Sparse golden sunlit dust motes drifting with the breeze.
const PARTICLE_DRIFT_SPEED = 0.014; // Horizontal drift speed in NDC units/sec (left -> right).

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform vec2 uTextureSize;
  uniform vec2 uParallax;
  uniform vec2 uSunUv;
  uniform float uBaseScale;
  uniform vec2 uCropBias;
  uniform float uTime;
  uniform float uWindSpeed;
  uniform float uWindStrengthX;
  uniform float uWindStrengthY;
  uniform float uMaskTop;
  uniform float uMaskBottom;
  uniform float uRootFadeTop;

  varying vec2 vUv;

  vec2 computeCoverUv(vec2 screenUv, vec2 res, vec2 texSize, float scale, vec2 bias) {
    float screenAspect = res.x / max(res.y, 1.0);
    float texAspect = texSize.x / max(texSize.y, 1.0);

    vec2 coverRatio = vec2(1.0);
    if (screenAspect > texAspect) {
      coverRatio.y = texAspect / screenAspect;
    } else {
      coverRatio.x = screenAspect / texAspect;
    }

    vec2 scaledSpan = coverRatio / scale;
    vec2 leftover = vec2(1.0) - scaledSpan;
    vec2 offset = vec2(leftover.x * bias.x, leftover.y * (1.0 - bias.y));
    return screenUv * scaledSpan + offset;
  }

  void main() {
    // 1. Object-fit cover UV with slight zoom bleed + subtle mouse parallax.
    vec2 texUv = computeCoverUv(vUv, uResolution, uTextureSize, uBaseScale, uCropBias);
    texUv += uParallax;

    // 2. riceMask: strictly 0.0 for sky, sun & coconut palms (y >= uMaskTop = 0.64),
    //    strongest across golden panicle tips (y ≈ 0.15 - 0.55), gentler at rooted bottom edge.
    float horizonLock = smoothstep(uMaskTop, uMaskBottom, texUv.y);
    float rootWeight = mix(0.14, 1.0, smoothstep(0.0, uRootFadeTop, texUv.y));
    float riceMask = horizonLock * rootWeight;

    // 3. Two-tier wind displacement moving left -> right:
    //    Primary slow gust + higher-frequency out-of-phase leaf/grain flutter.
    float primaryGust = sin(texUv.x * 5.0 - uTime * uWindSpeed);
    float secondaryFlutter =
      sin(texUv.x * 16.0 + texUv.y * 8.0 - uTime * (uWindSpeed * 2.0)) * 0.35;
    float combinedWind = primaryGust + secondaryFlutter;

    vec2 windOffset = vec2(
      combinedWind * uWindStrengthX,
      combinedWind * uWindStrengthY
    ) * riceMask;

    vec2 sampleUv = clamp(texUv + windOffset, vec2(0.001), vec2(0.999));
    vec3 col = texture2D(uTexture, sampleUv).rgb;

    // Delicate golden highlight rippling gently across swaying grain heads.
    float shimmer = smoothstep(0.3, 1.05, primaryGust) * riceMask;
    col += vec3(0.024, 0.017, 0.004) * shimmer;

    // 4. Soft breathing sunset glow locked directly to SUN_UV (0.60, 0.74) in texture space.
    float texAspect = uTextureSize.x / max(uTextureSize.y, 1.0);
    vec2 sunDelta = texUv - uSunUv;
    vec2 sunMetric = vec2(sunDelta.x * texAspect, sunDelta.y);
    float sunDist = length(sunMetric);

    float breathe = 0.88 + 0.12 * sin(uTime * 0.72);
    float sunHalo = exp(-sunDist * 3.0) * 0.12 * breathe;
    float sunCore = exp(-sunDist * 9.5) * 0.15 * breathe;

    // Very soft upper-sky radiance fan around the sun.
    float angle = atan(sunMetric.y, sunMetric.x);
    float rayPattern = pow(max(0.0, sin(angle * 6.0 + uTime * 0.06) * 0.5 + 0.5), 4.0);
    float rayMask = exp(-sunDist * 2.3) * smoothstep(uMaskTop - 0.14, uMaskTop + 0.06, texUv.y);
    float rays = rayPattern * rayMask * 0.045 * breathe;

    col += vec3(1.0, 0.83, 0.50) * (sunHalo + rays);
    col += vec3(1.0, 0.94, 0.76) * sunCore;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Soft radial glow texture for warm drifting afternoon particles. */
function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255, 248, 214, 1)');
    gradient.addColorStop(0.32, 'rgba(255, 218, 128, 0.75)');
    gradient.addColorStop(0.7, 'rgba(246, 186, 80, 0.18)');
    gradient.addColorStop(1, 'rgba(246, 186, 80, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/** Deterministic PRNG so mote placement is balanced across StrictMode remounts. */
function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

export function SunsetRiceFieldBackground() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const getWidth = () => Math.max(container.clientWidth || window.innerWidth, 1);
    const getHeight = () => Math.max(container.clientHeight || window.innerHeight, 1);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(getWidth(), getHeight(), false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.opacity = '0';
    canvas.style.transition = 'opacity 420ms ease-out';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    let disposed = false;
    let textureLoaded = false;

    // 1. Fullscreen Photo Plane with Cover UV + Two-Tier Rice Sway Shader
    const planeGeo = new THREE.PlaneGeometry(2, 2);
    const planeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTexture: { value: null },
        uResolution: { value: new THREE.Vector2(getWidth(), getHeight()) },
        uTextureSize: { value: new THREE.Vector2(16, 9) },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uSunUv: { value: SUN_UV.clone() },
        uBaseScale: { value: BASE_SCALE },
        uCropBias: { value: new THREE.Vector2(CROP_BIAS_X, CROP_BIAS_Y) },
        uTime: { value: 0 },
        uWindSpeed: { value: WIND_SPEED },
        uWindStrengthX: { value: WIND_STRENGTH_X },
        uWindStrengthY: { value: WIND_STRENGTH_Y },
        uMaskTop: { value: RICE_MASK_TOP },
        uMaskBottom: { value: RICE_MASK_BOTTOM },
        uRootFadeTop: { value: ROOT_FADE_TOP },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
    });
    const quad = new THREE.Mesh(planeGeo, planeMat);
    quad.frustumCulled = false;
    scene.add(quad);
    geometries.push(planeGeo);
    materials.push(planeMat);

    // 2. Sparse Warm Afternoon Motes drifting left -> right with the wind
    const rng = createSeededRandom(20261231);
    const motePositions = new Float32Array(PARTICLE_COUNT * 3);
    const moteBaseY = new Float32Array(PARTICLE_COUNT);
    const moteSpeed = new Float32Array(PARTICLE_COUNT);
    const motePhase = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      motePositions[i * 3] = (rng() - 0.5) * 2.2;
      // Bias motes across the golden foreground rice & low sunset air.
      const y = -0.95 + rng() * 1.45;
      motePositions[i * 3 + 1] = y;
      motePositions[i * 3 + 2] = 0;
      moteBaseY[i] = y;
      moteSpeed[i] = 0.55 + rng() * 1.05;
      motePhase[i] = rng() * Math.PI * 2;
    }

    const moteGeo = new THREE.BufferGeometry();
    const moteAttr = new THREE.BufferAttribute(motePositions, 3);
    moteGeo.setAttribute('position', moteAttr);
    const glowTexture = createGlowSpriteTexture();
    const moteMat = new THREE.PointsMaterial({
      color: 0xffe59e,
      map: glowTexture,
      size: 6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.renderOrder = 2;
    scene.add(motes);
    geometries.push(moteGeo);
    materials.push(moteMat);
    textures.push(glowTexture);

    // 3. Load Close-Up Rice Texture safely (StrictMode-safe disposal if unmounted mid-load)
    const loader = new THREE.TextureLoader();
    let photoTexture: THREE.Texture | null = null;
    loader.load(
      IMAGE_URL,
      (loaded) => {
        if (disposed) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.minFilter = THREE.LinearFilter;
        loaded.magFilter = THREE.LinearFilter;
        loaded.generateMipmaps = false;
        photoTexture = loaded;
        textures.push(loaded);

        const img = loaded.image as { width?: number; height?: number } | undefined;
        planeMat.uniforms.uTexture.value = loaded;
        if (img?.width && img?.height) {
          planeMat.uniforms.uTextureSize.value.set(img.width, img.height);
        }
        textureLoaded = true;
        renderFrame(elapsed);
        canvas.style.opacity = '1';
        startLoop();
      },
      undefined,
      () => {
        // Leave CSS fallback background-image visible cleanly on load failure.
      },
    );

    // 4. Animation Loop, Subtle Parallax & Lifecycle Guards
    let targetMouseX = 0;
    let targetMouseY = 0;
    let currentMouseX = 0;
    let currentMouseY = 0;
    let elapsed = 0;
    let lastTimestamp = 0;
    let rafId = 0;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    const renderFrame = (time: number, dt = 0) => {
      if (!textureLoaded) return;
      planeMat.uniforms.uTime.value = time;
      planeMat.uniforms.uParallax.value.set(
        currentMouseX * PARALLAX_STRENGTH,
        currentMouseY * PARALLAX_STRENGTH * 0.72,
      );

      const arr = moteAttr.array as Float32Array;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const idx = i * 3;
        let x = arr[idx] + dt * PARTICLE_DRIFT_SPEED * moteSpeed[i];
        if (x > 1.15) x = -1.15;
        arr[idx] = x;
        arr[idx + 1] = moteBaseY[i] + Math.sin(time * 0.48 * moteSpeed[i] + motePhase[i]) * 0.035;
      }
      moteAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const animate = (timestamp: number) => {
      if (disposed || reducedMotion || document.visibilityState === 'hidden' || !textureLoaded) {
        rafId = 0;
        return;
      }
      if (!lastTimestamp) lastTimestamp = timestamp;
      const delta = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
      lastTimestamp = timestamp;
      elapsed += delta;

      const alpha = 1 - Math.pow(1 - PARALLAX_LERP, delta * 60);
      currentMouseX += (targetMouseX - currentMouseX) * alpha;
      currentMouseY += (targetMouseY - currentMouseY) * alpha;

      renderFrame(elapsed, delta);
      rafId = window.requestAnimationFrame(animate);
    };

    const startLoop = () => {
      if (
        disposed ||
        reducedMotion ||
        document.visibilityState === 'hidden' ||
        !textureLoaded ||
        rafId
      ) {
        return;
      }
      lastTimestamp = 0;
      rafId = window.requestAnimationFrame(animate);
    };

    const handleResize = () => {
      if (disposed) return;
      const width = getWidth();
      const height = getHeight();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      planeMat.uniforms.uResolution.value.set(width, height);
      moteMat.size = Math.round(5.5 * (dpr > 1 ? 1.15 : 1));
      if (reducedMotion && textureLoaded) renderFrame(elapsed);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reducedMotion) return;
      targetMouseX = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      targetMouseY = -((event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') stopLoop();
      else startLoop();
    };

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      if (reducedMotion) {
        stopLoop();
        targetMouseX = 0;
        targetMouseY = 0;
        currentMouseX = 0;
        currentMouseY = 0;
        renderFrame(elapsed);
      } else {
        startLoop();
      }
    };

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      stopLoop();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    motionQuery.addEventListener('change', handleReducedMotionChange);
    canvas.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      disposed = true;
      stopLoop();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      motionQuery.removeEventListener('change', handleReducedMotionChange);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      if (photoTexture && !textures.includes(photoTexture)) photoTexture.dispose();
      renderer.dispose();

      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return <div ref={containerRef} className="auth-three-bg" aria-hidden="true" />;
}
