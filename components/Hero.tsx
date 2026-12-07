'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import gsap from 'gsap';
import { useAudioController } from '@/components/AudioController';
import { TIMELINE_CONFIG } from '@/lib/timeline';
import CountdownClock from '@/components/CountdownClock';
import type { PortalState } from '@/components/Portal';

const DynamicPortal = dynamic(() => import('@/components/Portal'), {
  ssr: false,
});

type Phase = 'loading' | 'opening' | 'final';

function subscribeMediaQuery(query: string, callback: () => void) {
  const mql = window.matchMedia(query);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => subscribeMediaQuery(query, cb),
    () => window.matchMedia(query).matches,
    () => false
  );
}

function preloadAndDecode(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = src;
    const done = () => resolve();
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done);
      } else {
        done();
      }
    };
    img.onerror = done;
  });
}

export default function Hero() {
  const { playPortalSfx, startClockAudio, stopPortalSfx } = useAudioController();
  const [phase, setPhase] = useState<Phase>('loading');

  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const isMobile = useMediaQuery('(max-width: 768px), (pointer: coarse)');

  const stageShellRef = useRef<HTMLElement>(null);
  const heroImageWrapRef = useRef<HTMLDivElement>(null);
  const collegeRef = useRef<HTMLDivElement>(null);
  const titleDesktopRef = useRef<HTMLDivElement>(null);
  const titleMobileRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const emberCanvasRef = useRef<HTMLCanvasElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const portalStateRef = useRef<PortalState>({
    lightningOpacity: 0,
    traceProgress: 0,
    cameraShake: 0,
    ringOpacity: 0,
    vortexAlpha: 0,
    nebulaMix: 0,
    expandProgress: 0,
    chromaticAmount: 0,
    bloomIntensity: 1.0,
  });

  const finishSequence = useCallback(() => {
    if (stageShellRef.current) {
      stageShellRef.current.style.clipPath = 'none';
    }
    stopPortalSfx();
    startClockAudio();
    setPhase('final');
  }, [startClockAudio, stopPortalSfx]);

  // Wait for orientation-matched hero image to load & decode, then auto-start
  useEffect(() => {
    let cancelled = false;
    const isPortrait = window.matchMedia('(orientation: portrait)').matches;
    const heroSrc = isPortrait ? '/assets/hero-mobile.png' : '/assets/hero-desktop.png';

    preloadAndDecode(heroSrc).then(() => {
      if (cancelled) return;
      setPhase('opening');
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Master 6-Stage GSAP Timeline (~8.0s)
  useEffect(() => {
    if (phase !== 'opening') return;

    const titles = [collegeRef.current, titleDesktopRef.current, titleMobileRef.current].filter(Boolean);

    if (!reducedMotion) {
      playPortalSfx(() => (tlRef.current ? tlRef.current.time() : 0));
    }

    if (reducedMotion) {
      if (stageShellRef.current) stageShellRef.current.style.clipPath = 'none';
      const tl = gsap.timeline({ onComplete: finishSequence });
      tlRef.current = tl;
      tl.fromTo(
        heroImageWrapRef.current,
        { opacity: 0, scale: 1 },
        { opacity: 1, scale: 1, duration: 1.5, ease: 'power1.out' },
        0
      ).fromTo(
        titles,
        { opacity: 0 },
        { opacity: 1, duration: 1.0, ease: 'power1.out' },
        0.5
      );
      return () => {
        tl.kill();
      };
    }

    const syncHoleMask = () => {
      const shellEl = stageShellRef.current;
      if (!shellEl) return;

      const p = portalStateRef.current.expandProgress;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minDim = Math.min(vw, vh);
      const maxDiag = Math.hypot(vw, vh) * 0.65;

      // GPU-composited clip-path circle synced to portal inner hole radius
      const currentScale =
        TIMELINE_CONFIG.PORTAL_SCALE_START +
        (TIMELINE_CONFIG.PORTAL_SCALE_END - TIMELINE_CONFIG.PORTAL_SCALE_START) * p;
      const radius = p > 0.01 ? Math.max(0, minDim * 0.16 * currentScale) : 0;

      if (radius > maxDiag) {
        shellEl.style.clipPath = 'none';
      } else {
        shellEl.style.clipPath = `circle(${radius.toFixed(1)}px at 50% 50%)`;
      }

      // Sync pure CSS fallback ring if WebGL unavailable
      const cssRing = document.querySelector<HTMLDivElement>('.portal-css-ring');
      if (cssRing) {
        cssRing.style.transform = `scale(${(0.25 * currentScale).toFixed(3)}) rotate(${(p * 320).toFixed(1)}deg)`;
        cssRing.style.opacity = String(portalStateRef.current.ringOpacity);
      }
    };

    const tl = gsap.timeline({ onComplete: finishSequence });
    tlRef.current = tl;

    gsap.set(heroImageWrapRef.current, { opacity: 1, scale: 1.35 });
    syncHoleMask();

    // STAGE 2: LIGHTNING BREAKS OUT IMMEDIATELY (0.0s -> 0.8s)
    tl.to(
      portalStateRef.current,
      {
        lightningOpacity: 1,
        chromaticAmount: 1,
        duration: 0.25,
        ease: 'power2.out',
      },
      TIMELINE_CONFIG.STAGE_2_LIGHTNING_START
    )

      // STAGE 3: BOLTS TRACE THE CIRCLE (0.8s -> 1.6s)
      .to(
        portalStateRef.current,
        {
          traceProgress: 1,
          duration: TIMELINE_CONFIG.STAGE_3_TRACE_END - TIMELINE_CONFIG.STAGE_3_TRACE_START,
          ease: 'power2.inOut',
        },
        TIMELINE_CONFIG.STAGE_3_TRACE_START
      )
      .to(
        portalStateRef.current,
        { chromaticAmount: 0, duration: 0.35, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_3_TRACE_START
      )
      .to(
        portalStateRef.current,
        { cameraShake: 1, duration: 0.25, ease: 'power1.in' },
        TIMELINE_CONFIG.STAGE_3_TRACE_START
      )
      .to(
        portalStateRef.current,
        { cameraShake: 0, duration: 0.4, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_3_TRACE_START + 0.35
      )

      // STAGE 4: THE RING FORMS (1.4s -> 2.4s)
      .to(
        portalStateRef.current,
        { lightningOpacity: 0, duration: 0.35, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_4_RING_START
      )
      .to(
        portalStateRef.current,
        { ringOpacity: 1, vortexAlpha: 0.92, duration: 0.55, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_4_RING_START
      )

      // STAGE 5: NEBULA INTERIOR (2.2s -> 3.2s)
      .to(
        portalStateRef.current,
        {
          nebulaMix: 1,
          duration: TIMELINE_CONFIG.STAGE_5_NEBULA_END - TIMELINE_CONFIG.STAGE_5_NEBULA_START,
          ease: 'power1.inOut',
        },
        TIMELINE_CONFIG.STAGE_5_NEBULA_START
      )

      // STAGE 6: PORTAL OPENS & REVEALS POSTER (3.2s -> 6.4s)
      .to(
        portalStateRef.current,
        {
          expandProgress: 1,
          duration: TIMELINE_CONFIG.STAGE_6_EXPAND_END - TIMELINE_CONFIG.STAGE_6_EXPAND_START,
          ease: 'power3.inOut',
          onUpdate: syncHoleMask,
        },
        TIMELINE_CONFIG.STAGE_6_EXPAND_START
      )
      // Nebula interior fades to transparent to reveal the poster
      .to(
        portalStateRef.current,
        { vortexAlpha: 0, duration: 1.0, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_6_EXPAND_START + 0.15
      )
      // Ring fades as it exits screen edges
      .to(
        portalStateRef.current,
        { ringOpacity: 0, duration: 0.9, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_6_EXPAND_END - 1.1
      )
      // Poster settles 1.35 -> 1.0
      .to(
        heroImageWrapRef.current,
        { scale: 1, duration: 2.0, ease: 'power3.out' },
        TIMELINE_CONFIG.STAGE_6_EXPAND_START + 1.2
      )
      // Soft emerald glow swell as ring exits (never harsh white)
      .fromTo(
        flashRef.current,
        { opacity: 0 },
        { opacity: 0.38, duration: 0.45, ease: 'power2.in' },
        TIMELINE_CONFIG.STAGE_6_EXPAND_END - 1.05
      )
      .to(
        flashRef.current,
        { opacity: 0, duration: 0.9, ease: 'power2.out' },
        TIMELINE_CONFIG.STAGE_6_EXPAND_END - 0.6
      )

      // TITLE REVEAL (5.8s -> 7.0s): fade in with 1 brief flicker, then steady
      .fromTo(
        titles,
        { opacity: 0 },
        { opacity: 0.65, duration: 0.35, ease: 'power1.out' },
        TIMELINE_CONFIG.TITLE_REVEAL_START
      )
      .to(titles, { opacity: 0.25, duration: 0.08, ease: 'none' })
      .to(titles, { opacity: 1, duration: 0.77, ease: 'power2.out' });

    return () => {
      tl.kill();
    };
  }, [phase, reducedMotion, finishSequence, playPortalSfx]);

  // Green magical ember particles drifting left-to-right behind text in final state
  useEffect(() => {
    if (phase !== 'final' || reducedMotion) return;
    const canvas = emberCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;

    const resize = () => {
      width = canvas.width = canvas.offsetWidth;
      height = canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const count = isMobile ? 18 : TIMELINE_CONFIG.EMBER_PARTICLES_DESKTOP;
    const mobileCutY = height * 0.25; // 3/4 of the way up from bottom

    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: isMobile
        ? mobileCutY + Math.random() * (height - mobileCutY)
        : Math.random() * height,
      r: 0.9 + Math.random() * 1.6,
      speed: 0.35 + Math.random() * 0.65,
      swayOffset: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.48,
    }));

    const draw = (time: number) => {
      if (!document.hidden && width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);
        const cutY = height * 0.25;
        const fadeStartY = height * 0.35;

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          let drawAlpha = p.alpha;

          if (isMobile) {
            // Mobile: drift bottom to top, fade & disappear at 3/4 height (y <= 25%)
            p.y -= p.speed;
            p.x += Math.sin(time * 0.0012 + p.swayOffset) * 0.28;

            if (p.y <= cutY) {
              p.y = height + 10;
              p.x = Math.random() * width;
            }
            if (p.x < -10) p.x = width + 10;
            if (p.x > width + 10) p.x = -10;

            if (p.y < fadeStartY) {
              const fadeRatio = Math.max(0, (p.y - cutY) / (fadeStartY - cutY));
              drawAlpha = p.alpha * fadeRatio;
            }
          } else {
            // Laptop / Desktop: drift left to right with gentle vertical sway
            p.x += p.speed;
            p.y += Math.sin(time * 0.0012 + p.swayOffset) * 0.28 - 0.06;
            if (p.x > width + 10) {
              p.x = -10;
              p.y = Math.random() * height;
            }
            if (p.y < -10) p.y = height + 10;
            if (p.y > height + 10) p.y = -10;
          }

          if (drawAlpha <= 0.01) continue;

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(45, 255, 122, ${drawAlpha})`;
          ctx.shadowBlur = isMobile ? 5 : 8;
          ctx.shadowColor = '#2dff7a';
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [phase, isMobile, reducedMotion]);

  const handleSkip = useCallback(() => {
    if (tlRef.current) {
      tlRef.current.progress(1);
    } else {
      finishSequence();
    }
  }, [finishSequence]);

  return (
    <main className="hero-root">
      {/* GPU Sharpening Filter for Background Art */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <filter id="hero-sharpen">
            <feConvolveMatrix
              order="3"
              kernelMatrix="0 -0.25 0 -0.25 2 -0.25 0 -0.25 0"
              preserveAlpha="true"
            />
          </filter>
        </defs>
      </svg>

      {/* Hero Poster Stage (Revealed via GPU-composited clip-path) */}
      <section ref={stageShellRef} className="hero-stage-shell" aria-label="Udhayam teaser hero">
        <div
          ref={heroImageWrapRef}
          className={`hero-media-wrap ${phase === 'loading' ? 'is-hidden-load' : ''}`}
        >
          <div className="stage-box">
            <picture className="hero-picture">
              <source media="(orientation: portrait)" srcSet="/assets/hero-mobile.png" />
              <img
                src="/assets/hero-desktop.png"
                alt="Hooded figure silhouetted against an emerald-lit gothic stained glass lattice"
                className={`hero-img ${phase === 'final' && !reducedMotion ? 'is-ken-burns' : ''}`}
                loading="eager"
                decoding="async"
              />
            </picture>

            {phase === 'final' && !reducedMotion && (
              <canvas ref={emberCanvasRef} className="ember-canvas" aria-hidden="true" />
            )}

            <div className="stage-edge-fade" aria-hidden="true" />
            <div className="mobile-bottom-gradient" aria-hidden="true" />

            <div ref={collegeRef} className="college-header">
              <p className="college-name">KIT - KALAIGNARKARUNANIDHI INSTITUTE OF TECHNOLOGY</p>
              <p className="college-city">COIMBATORE</p>
            </div>

            <div ref={titleDesktopRef} className="hero-lockup-desktop">
              <h1 className="hero-title-desktop">UDHAYAM IS COMING</h1>
              <CountdownClock />
            </div>
          </div>

          <div ref={titleMobileRef} className="hero-lockup-mobile">
            <h1 className="hero-title-mobile">UDHAYAM IS COMING</h1>
            <CountdownClock />
          </div>
        </div>
      </section>

      {/* Soft Emerald Glow Swell */}
      <div ref={flashRef} className="emerald-flash" aria-hidden="true" />

      {/* 100% Procedural 3D Portal (Unmounted after sequence) */}
      {phase === 'opening' && (
        <DynamicPortal
          portalStateRef={portalStateRef}
          reducedMotion={reducedMotion}
          isMobile={isMobile}
        />
      )}

      {/* Skip Intro Button */}
      {phase === 'opening' && (
        <button
          type="button"
          className="skip-intro-btn"
          onClick={handleSkip}
          aria-label="Skip intro sequence"
        >
          Skip intro
        </button>
      )}
    </main>
  );
}
