import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { FxQuality, ThemeMode } from '../../types/brief';

interface AmbientBackdropProps {
  theme: ThemeMode;
  fxQuality: FxQuality;
  analyzing: boolean;
  rippleTrigger?: number;
}

/**
 * Full-viewport GLSL silk gradient shader with pointer glow,
 * expanding ripple on analyze/confirm, and subtle dithering.
 */
export function AmbientBackdrop({
  theme,
  fxQuality,
  analyzing,
  rippleTrigger = 0,
}: AmbientBackdropProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ theme, analyzing });
  const rippleStartRef = useRef<number>(-10);
  const startClockRef = useRef<number>(0);

  useEffect(() => {
    stateRef.current = { theme, analyzing };
  }, [theme, analyzing]);

  useEffect(() => {
    if (rippleTrigger > 0 && startClockRef.current > 0) {
      rippleStartRef.current = (performance.now() - startClockRef.current) / 1000;
    }
  }, [rippleTrigger]);

  useEffect(() => {
    if (fxQuality === 'eco') return;
    const host = hostRef.current;
    if (!host) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isMobile =
      window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: true,
        powerPreference: isMobile ? 'default' : 'low-power',
      });
    } catch {
      return;
    }

    const width = Math.max(320, window.innerWidth);
    const height = Math.max(240, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.0 : 1.4));
    renderer.setSize(width, height);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uRawTime: { value: 0 },
        uRippleTime: { value: -10.0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
        uResolution: { value: new THREE.Vector2(width, height) },
        uDark: { value: stateRef.current.theme === 'dark' ? 1.0 : 0.0 },
        uPulse: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uRawTime;
        uniform float uRippleTime;
        uniform vec2 uMouse;
        uniform vec2 uResolution;
        uniform float uDark;
        uniform float uPulse;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float fieldFn(vec2 p, float t) {
          vec2 q = p;
          for (int i = 1; i < 4; i++) {
            float fi = float(i);
            q.x += 0.32 / fi * sin(fi * 2.0 * q.y + t * 0.45 + fi * 1.3);
            q.y += 0.28 / fi * cos(fi * 1.85 * q.x + t * 0.38 + fi * 0.8);
          }
          return sin(q.x * 1.15 + q.y * 0.92 + t * 0.5) * 0.5 + 0.5;
        }

        void main() {
          vec2 uv = vUv;
          float aspect = uResolution.x / max(1.0, uResolution.y);
          vec2 centered = (uv - 0.5) * vec2(aspect, 1.0);

          // Radial ripple triggered on analyze or confirm
          float rippleAge = uRawTime - uRippleTime;
          float rippleRing = 0.0;
          vec2 rippleDistort = vec2(0.0);
          if (rippleAge > 0.0 && rippleAge < 2.2) {
            float dist = length(centered);
            float radius = rippleAge * 0.95;
            float env = exp(-pow((dist - radius) * 7.5, 2.0)) * (1.0 - rippleAge / 2.2);
            rippleRing = env;
            rippleDistort = normalize(centered + 0.0001) * env * 0.04;
          }

          float t = uTime * 0.3;
          vec2 p = centered * 1.25 + (uMouse - 0.5) * 0.24 + rippleDistort;

          // Surface normal from finite differences for subtle specular sheen
          float eps = 0.015;
          float h  = fieldFn(p, t);
          float hx = fieldFn(p + vec2(eps, 0.0), t);
          float hy = fieldFn(p + vec2(0.0, eps), t);
          vec3 normal = normalize(vec3((h - hx) * 18.0, (h - hy) * 18.0, 1.0));

          vec3 lightDir = normalize(vec3((uMouse.x - 0.5) * 1.6, (uMouse.y - 0.5) * 1.4, 0.85));
          vec3 viewDir = vec3(0.0, 0.0, 1.0);
          vec3 halfVec = normalize(lightDir + viewDir);
          float spec = pow(max(dot(normal, halfVec), 0.0), 28.0);
          float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.4);

          // Soft broad volumetric lobes
          float lobeA = smoothstep(0.12, 0.92, h);
          float lobeB = smoothstep(0.18, 0.9, fieldFn(p * 0.85 - vec2(1.4, 0.7), t * 0.75 + 2.1));
          float cursorGlow = exp(-length((uv - uMouse) * vec2(aspect, 1.0)) * 2.1);

          // Subtle luminous ribbon crest
          float crest = smoothstep(0.82, 0.99, sin((p.x * 1.8 - p.y * 1.2 + h * 1.9) * 2.0) * 0.5 + 0.5) * 0.22;

          // Light theme palette
          vec3 lBase = vec3(0.992, 0.992, 0.988);
          vec3 lSky  = vec3(0.835, 0.89, 0.985);
          vec3 lWarm = vec3(0.975, 0.935, 0.87);
          vec3 lSage = vec3(0.855, 0.94, 0.90);
          vec3 lSpec = vec3(0.94, 0.965, 1.0);

          vec3 lightCol = lBase;
          lightCol = mix(lightCol, lSky,  lobeA * 0.52);
          lightCol = mix(lightCol, lWarm, lobeB * 0.44);
          lightCol = mix(lightCol, lSage, fresnel * 0.26);
          lightCol += lSpec * (spec * 0.14 + crest * 0.25);
          lightCol = mix(lightCol, lSky, cursorGlow * (0.14 + uPulse * 0.18));
          lightCol = mix(lightCol, vec3(0.80, 0.88, 1.0), rippleRing * 0.35);

          // Dark theme palette
          vec3 dBase  = vec3(0.055, 0.055, 0.052);
          vec3 dSlate = vec3(0.095, 0.125, 0.195);
          vec3 dWarm  = vec3(0.135, 0.105, 0.075);
          vec3 dSage  = vec3(0.072, 0.112, 0.098);
          vec3 dSpec  = vec3(0.42, 0.54, 0.86);

          vec3 darkCol = dBase;
          darkCol = mix(darkCol, dSlate, lobeA * 0.46);
          darkCol = mix(darkCol, dWarm,  lobeB * 0.34);
          darkCol = mix(darkCol, dSage,  fresnel * 0.24);
          darkCol += dSpec * (spec * 0.07 + crest * 0.09);
          darkCol += vec3(0.26, 0.38, 0.72) * (cursorGlow * (0.06 + uPulse * 0.11));
          darkCol += vec3(0.38, 0.56, 0.96) * (rippleRing * 0.24);

          vec3 col = mix(lightCol, darkCol, uDark);

          // Light grain to prevent 8-bit gradient banding
          float grain = (hash(uv * uResolution + fract(uRawTime) * 53.0) - 0.5) * mix(0.015, 0.022, uDark);
          col += grain;

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });

    const mesh = new THREE.Mesh(quadGeo, mat);
    scene.add(mesh);

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = Math.max(320, window.innerWidth);
      const h = Math.max(240, window.innerHeight);
      renderer.setSize(w, h);
      mat.uniforms.uResolution.value.set(w, h);
    };
    window.addEventListener('resize', onResize, { passive: true });

    let rafId = 0;
    let active = !document.hidden;
    const startMs = performance.now();
    startClockRef.current = startMs;
    let accumTime = 0;
    let lastFrameMs = startMs;

    const animate = () => {
      if (!active) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const nowMs = performance.now();
      const dt = Math.min(0.08, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;
      const rawT = (nowMs - startMs) / 1000;
      const s = stateRef.current;

      const speed = prefersReduced ? 0.12 : s.analyzing ? 2.4 : 1.0;
      accumTime += dt * speed;

      const dampFast = 1.0 - Math.exp(-dt * 10.0);
      const dampSlow = 1.0 - Math.exp(-dt * 4.5);

      mouse.x += (mouse.tx - mouse.x) * dampSlow;
      mouse.y += (mouse.ty - mouse.y) * dampSlow;

      mat.uniforms.uTime.value = accumTime;
      mat.uniforms.uRawTime.value = rawT;
      mat.uniforms.uRippleTime.value = rippleStartRef.current;
      mat.uniforms.uMouse.value.set(mouse.x, mouse.y);
      mat.uniforms.uDark.value += ((s.theme === 'dark' ? 1.0 : 0.0) - mat.uniforms.uDark.value) * dampFast;
      mat.uniforms.uPulse.value += ((s.analyzing ? 1.0 : 0.0) - mat.uniforms.uPulse.value) * dampFast;

      renderer.render(scene, camera);
    };

    const onVisibility = () => {
      active = !document.hidden;
      if (active && !rafId) {
        lastFrameMs = performance.now();
        animate();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      renderer.dispose();
      quadGeo.dispose();
      mat.dispose();
    };
  }, [fxQuality]);

  if (fxQuality === 'eco') return null;

  return (
    <div
      ref={hostRef}
      className="no-print fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    />
  );
}
