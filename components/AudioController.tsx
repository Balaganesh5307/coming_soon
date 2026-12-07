'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { TIMELINE_CONFIG } from '@/lib/timeline';

const STORAGE_KEY_MUTED = 'udhayam_audio_muted';

interface AudioContextValue {
  isMuted: boolean;
  hasStarted: boolean;
  toggleMute: () => void;
  playPortalSfx: (getElapsedSec?: () => number) => void;
  startClockAudio: () => void;
  stopPortalSfx: () => void;
}

const AudioCtrlContext = createContext<AudioContextValue | null>(null);

export function useAudioController(): AudioContextValue {
  const ctx = useContext(AudioCtrlContext);
  if (!ctx) {
    throw new Error('useAudioController must be used inside AudioProvider');
  }
  return ctx;
}

/**
 * Synthesizes a 6.4-second cinematic dimensional-portal soundscape matched to
 * TIMELINE_CONFIG:
 * - 0.0-1.6s: Crisp electric lightning arc snaps
 * - 1.4-3.2s: Warm detuned emerald harmonic drone
 * - 3.2-6.4s: Rising void whoosh + deep sub-bass release impact at 5.4s
 */
function triggerPortalSfxNodes(
  ctx: AudioContext,
  offsetSec = 0,
  onRegisterMaster?: (master: GainNode) => void
) {
  try {
    const totalDur = 6.4;
    if (offsetSec >= totalDur - 0.25) return;

    const now = ctx.currentTime;
    const t0 = now - offsetSec;
    const remaining = totalDur - offsetSec;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.7, now + 0.06);
    master.connect(ctx.destination);
    if (onRegisterMaster) onRegisterMaster(master);

    // 1. Warm detuned harmonic portal drone (sine + triangle, no harsh buzz)
    const droneOscA = ctx.createOscillator();
    const droneOscB = ctx.createOscillator();
    const droneOscOct = ctx.createOscillator();
    const droneFilter = ctx.createBiquadFilter();
    const droneGain = ctx.createGain();

    droneOscA.type = 'sine';
    droneOscB.type = 'triangle';
    droneOscOct.type = 'sine';

    droneOscA.frequency.setValueAtTime(55, Math.max(now, t0));
    droneOscB.frequency.setValueAtTime(55.45, Math.max(now, t0));
    droneOscOct.frequency.setValueAtTime(110, Math.max(now, t0));

    if (t0 + 5.4 > now) {
      droneOscA.frequency.exponentialRampToValueAtTime(73.4, t0 + 5.4);
      droneOscB.frequency.exponentialRampToValueAtTime(74.0, t0 + 5.4);
      droneOscOct.frequency.exponentialRampToValueAtTime(146.8, t0 + 5.4);
    }

    droneFilter.type = 'lowpass';
    droneFilter.Q.setValueAtTime(2.5, Math.max(now, t0));
    droneFilter.frequency.setValueAtTime(140, Math.max(now, t0));
    if (t0 + 3.2 > now) droneFilter.frequency.exponentialRampToValueAtTime(320, t0 + 3.2);
    if (t0 + 5.4 > now) droneFilter.frequency.exponentialRampToValueAtTime(880, t0 + 5.4);
    droneFilter.frequency.exponentialRampToValueAtTime(120, t0 + totalDur);

    droneGain.gain.setValueAtTime(0.001, Math.max(now, t0));
    if (t0 + 1.5 > now) droneGain.gain.linearRampToValueAtTime(0.28, t0 + 1.5);
    if (t0 + 3.4 > now) droneGain.gain.linearRampToValueAtTime(0.42, t0 + 3.4);
    if (t0 + 5.4 > now) droneGain.gain.linearRampToValueAtTime(0.62, t0 + 5.4);
    droneGain.gain.exponentialRampToValueAtTime(0.001, t0 + totalDur);

    droneOscA.connect(droneFilter);
    droneOscB.connect(droneFilter);
    droneOscOct.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    droneOscA.start(now);
    droneOscB.start(now);
    droneOscOct.start(now);
    droneOscA.stop(now + remaining + 0.05);
    droneOscB.stop(now + remaining + 0.05);
    droneOscOct.stop(now + remaining + 0.05);

    // 2. Discrete electric lightning arc snaps during Stage 2 & 3 (0.0s -> 1.6s)
    const snapTimes = [0.05, 0.28, 0.56, 0.92, 1.24, 1.52];
    const sampleRate = ctx.sampleRate;
    const snapLen = Math.floor(sampleRate * 0.14);
    const snapBuf = ctx.createBuffer(1, snapLen, sampleRate);
    const snapData = snapBuf.getChannelData(0);
    for (let i = 0; i < snapLen; i++) {
      snapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.025));
    }

    for (const st of snapTimes) {
      const fireAt = t0 + st;
      if (fireAt < now - 0.05) continue;
      const src = ctx.createBufferSource();
      src.buffer = snapBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + st * 450, Math.max(now, fireAt));
      bp.Q.setValueAtTime(3.2, Math.max(now, fireAt));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.36, Math.max(now, fireAt));
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(Math.max(now, fireAt));
    }

    // 3. Smooth pink-filtered void whoosh (3.0s -> 6.4s)
    const whooshLen = Math.floor(sampleRate * 3.4);
    const whooshBuf = ctx.createBuffer(1, whooshLen, sampleRate);
    const wData = whooshBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < whooshLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      wData[i] = (b0 + b1 + b2 + white * 0.08) * 1.4;
    }

    const whooshStart = t0 + 3.0;
    if (whooshStart + 3.4 > now) {
      const wSrc = ctx.createBufferSource();
      wSrc.buffer = whooshBuf;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.Q.setValueAtTime(1.1, Math.max(now, whooshStart));
      wFilter.frequency.setValueAtTime(220, Math.max(now, whooshStart));
      if (t0 + 5.3 > now) wFilter.frequency.exponentialRampToValueAtTime(1650, t0 + 5.3);
      wFilter.frequency.exponentialRampToValueAtTime(180, t0 + totalDur);

      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.001, Math.max(now, whooshStart));
      if (t0 + 5.3 > now) wGain.gain.linearRampToValueAtTime(0.65, t0 + 5.3);
      wGain.gain.exponentialRampToValueAtTime(0.001, t0 + totalDur);

      wSrc.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(master);
      const wOffset = Math.max(0, now - whooshStart);
      wSrc.start(Math.max(now, whooshStart), wOffset, Math.max(0.05, 3.4 - wOffset));
    }

    // 4. Deep sub-bass impact drop at portal exit (~5.35s)
    const dropAt = t0 + 5.35;
    if (dropAt + 1.0 > now) {
      const dropOsc = ctx.createOscillator();
      const dropGain = ctx.createGain();
      dropOsc.type = 'sine';
      dropOsc.frequency.setValueAtTime(92, Math.max(now, dropAt));
      dropOsc.frequency.exponentialRampToValueAtTime(32, Math.max(now, dropAt) + 0.9);
      dropGain.gain.setValueAtTime(0.001, Math.max(now, dropAt));
      dropGain.gain.linearRampToValueAtTime(0.75, Math.max(now, dropAt) + 0.04);
      dropGain.gain.exponentialRampToValueAtTime(0.001, Math.max(now, dropAt) + 1.0);
      dropOsc.connect(dropGain);
      dropGain.connect(master);
      dropOsc.start(Math.max(now, dropAt));
      dropOsc.stop(Math.max(now, dropAt) + 1.05);
    }
  } catch {
    // Ignore Web Audio errors
  }
}

/**
 * Reliable background audio controller for doom-clock.m4a:
 * - Pre-fetches the audio ArrayBuffer on mount (no AudioContext needed yet).
 * - Tries autoplay on load; if blocked, unlocks synchronously on the first
 *   user gesture (pointerdown, click, touchstart, keydown) for Chrome/Safari/iOS.
 * - Uses Web Audio API AudioBufferSourceNode (loop=true) for gapless looping,
 *   with HTMLAudioElement as synchronous fallback.
 */
export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [isMuted, setIsMuted] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const isMutedRef = useRef(false);
  const hasStartedRef = useRef(false);
  const startingRef = useRef(false);

  const rawBufferRef = useRef<ArrayBuffer | null>(null);
  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeLoopSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const portalMasterGainRef = useRef<GainNode | null>(null);
  const portalActiveRef = useRef<boolean>(true);
  const clockStartedRef = useRef<boolean>(false);
  const pendingPortalSfxAtRef = useRef<number | null>(null);
  const portalElapsedGetterRef = useRef<(() => number) | null>(null);

  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackFadeRafRef = useRef<number | null>(null);
  const usingFallbackRef = useRef(false);

  const fadeFallbackVolume = useCallback((from: number, to: number, durationSec: number) => {
    const el = fallbackAudioRef.current;
    if (!el) return;
    el.volume = from;
    const start = performance.now();
    const durationMs = durationSec * 1000;

    const step = (now: number) => {
      const progress = Math.min((now - start) / durationMs, 1);
      if (!isMutedRef.current) {
        el.volume = from + (to - from) * progress;
      }
      if (progress < 1 && !isMutedRef.current) {
        fallbackFadeRafRef.current = requestAnimationFrame(step);
      }
    };

    if (fallbackFadeRafRef.current) cancelAnimationFrame(fallbackFadeRafRef.current);
    fallbackFadeRafRef.current = requestAnimationFrame(step);
  }, []);

  const startFallbackSync = useCallback(
    (withFade: boolean) => {
      const el = fallbackAudioRef.current;
      if (!el || isMutedRef.current) {
        startingRef.current = false;
        return;
      }

      el.volume = withFade ? 0 : TIMELINE_CONFIG.AUDIO_TARGET_VOLUME;
      // Align HTMLAudioElement fallback to the 0.5s beat offset as well
      try {
        const msIntoSecond = Date.now() % 1000;
        el.currentTime = (0.5 + msIntoSecond / 1000) % 1.0;
      } catch {
        // Ignore if metadata not loaded yet
      }
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            usingFallbackRef.current = true;
            hasStartedRef.current = true;
            startingRef.current = false;
            setHasStarted(true);
            if (withFade) {
              fadeFallbackVolume(
                0,
                TIMELINE_CONFIG.AUDIO_TARGET_VOLUME,
                TIMELINE_CONFIG.AUDIO_FADE_DURATION
              );
            }
          })
          .catch(() => {
            startingRef.current = false;
          });
      } else {
        startingRef.current = false;
      }
    },
    [fadeFallbackVolume]
  );

  const stopAllClockSources = useCallback(() => {
    if (loopTimerRef.current) {
      clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    activeLoopSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    });
    activeLoopSourcesRef.current.clear();
    clockStartedRef.current = false;
  }, []);

  const beginClockLoopOnCtx = useCallback(
    (ctx: AudioContext, decoded: AudioBuffer) => {
      if (clockStartedRef.current || isMutedRef.current || ctx.state !== 'running') return;
      clockStartedRef.current = true;

      const gain = gainNodeRef.current ?? ctx.createGain();
      if (!gainNodeRef.current) {
        gain.connect(ctx.destination);
        gainNodeRef.current = gain;
      }

      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(
        TIMELINE_CONFIG.AUDIO_TARGET_VOLUME,
        now + TIMELINE_CONFIG.AUDIO_FADE_DURATION
      );

      // Use 14.0s (7 full TOCK+TICK pairs: 0.5s..13.5s) with 0.15s crossfade
      // so AAC priming silence at 0.0s & chopped tail at 15.0s are never heard.
      const canCrossfade14s = decoded.duration >= 14.5;
      if (!canCrossfade14s) {
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.loop = true;
        src.connect(gain);
        const alignedOffset = (0.5 + (Date.now() % 1000) / 1000) % 1.0;
        src.start(0, alignedOffset);
        activeLoopSourcesRef.current.add(src);
        usingFallbackRef.current = false;
        return;
      }

      const CYCLE_SEC = 14.0;
      const SLICE_START = 0.35; // 150ms before first TOCK at 0.5s
      const CROSSFADE = 0.15;
      const SLICE_DUR = CYCLE_SEC + CROSSFADE; // 14.15s

      // Compute initial offset inside [0.35, 14.35) aligned to wall-clock second
      const msIntoSecond = Date.now() % 1000;
      const beatPhase = (0.5 + msIntoSecond / 1000) % 1.0; // 0.5s = on the beat
      // Start at first beat-aligned position >= SLICE_START
      let firstOffset = beatPhase;
      while (firstOffset < SLICE_START) firstOffset += 1.0;
      const firstRemaining = CYCLE_SEC + SLICE_START - firstOffset;

      const schedulePass = (
        startAtCtxTime: number,
        offsetInFile: number,
        playDur: number,
        fadeIn: boolean
      ) => {
        if (isMutedRef.current || !clockStartedRef.current) return;

        const src = ctx.createBufferSource();
        src.buffer = decoded;

        const sliceGain = ctx.createGain();
        if (fadeIn) {
          sliceGain.gain.setValueAtTime(0.001, startAtCtxTime);
          sliceGain.gain.linearRampToValueAtTime(1.0, startAtCtxTime + CROSSFADE);
        } else {
          sliceGain.gain.setValueAtTime(1.0, startAtCtxTime);
        }

        const fadeOutAt = startAtCtxTime + playDur - CROSSFADE;
        if (fadeOutAt > startAtCtxTime) {
          sliceGain.gain.setValueAtTime(1.0, fadeOutAt);
          sliceGain.gain.linearRampToValueAtTime(0.001, startAtCtxTime + playDur);
        }

        src.connect(sliceGain);
        sliceGain.connect(gain);
        src.start(startAtCtxTime, offsetInFile, playDur);

        activeLoopSourcesRef.current.add(src);
        src.onended = () => {
          activeLoopSourcesRef.current.delete(src);
        };

        // Schedule next 14.0s pass slightly ahead of handoff
        const nextStartCtxTime = startAtCtxTime + (playDur - CROSSFADE);
        const msUntilNextSchedule = Math.max(
          50,
          (nextStartCtxTime - ctx.currentTime - 0.5) * 1000
        );
        loopTimerRef.current = setTimeout(() => {
          schedulePass(nextStartCtxTime, SLICE_START, SLICE_DUR, true);
        }, msUntilNextSchedule);
      };

      schedulePass(now, firstOffset, firstRemaining + CROSSFADE, false);
      usingFallbackRef.current = false;
    },
    []
  );

  const attemptStartAudio = useCallback(
    (fromUserGesture: boolean) => {
      if (hasStartedRef.current || startingRef.current || isMutedRef.current) return;
      startingRef.current = true;

      // Without a user gesture, only test if portal is already done
      if (!fromUserGesture) {
        if (!portalActiveRef.current) {
          startFallbackSync(true);
        } else {
          startingRef.current = false;
        }
        return;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AudioCtx || !rawBufferRef.current) {
        if (!portalActiveRef.current) {
          startFallbackSync(true);
        } else {
          startingRef.current = false;
        }
        return;
      }

      try {
        const ctx = webAudioCtxRef.current ?? new AudioCtx();
        webAudioCtxRef.current = ctx;

        // Synchronous iOS Safari silent-buffer unlock inside user gesture
        if (ctx.state === 'suspended') {
          try {
            const silent = ctx.createBuffer(1, 1, 22050);
            const unlockSrc = ctx.createBufferSource();
            unlockSrc.buffer = silent;
            unlockSrc.connect(ctx.destination);
            unlockSrc.start(0);
          } catch {
            // Ignore
          }
        }

        const resumePromise = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();

        const decodePromise = decodedBufferRef.current
          ? Promise.resolve(decodedBufferRef.current)
          : ctx.decodeAudioData(rawBufferRef.current.slice(0)).then((d) => {
              decodedBufferRef.current = d;
              return d;
            });

        Promise.all([resumePromise, decodePromise])
          .then(([, decoded]) => {
            if (isMutedRef.current || hasStartedRef.current) {
              startingRef.current = false;
              return;
            }

            if (ctx.state !== 'running') {
              startingRef.current = false;
              return;
            }

            hasStartedRef.current = true;
            startingRef.current = false;
            setHasStarted(true);

            // While portal is opening: play ONLY portal SFX (no clock sound yet)
            if (portalActiveRef.current) {
              const fallbackElapsed =
                pendingPortalSfxAtRef.current !== null
                  ? (performance.now() - pendingPortalSfxAtRef.current) / 1000
                  : 0;
              const offsetSec = portalElapsedGetterRef.current
                ? portalElapsedGetterRef.current()
                : fallbackElapsed;
              pendingPortalSfxAtRef.current = null;
              if (offsetSec < 6.2) {
                triggerPortalSfxNodes(ctx, offsetSec, (m) => {
                  portalMasterGainRef.current = m;
                });
              }
            } else {
              // Portal already finished: start clock sound now
              beginClockLoopOnCtx(ctx, decoded);
            }
          })
          .catch(() => {
            if (!portalActiveRef.current) {
              startFallbackSync(true);
            } else {
              startingRef.current = false;
            }
          });
      } catch {
        if (!portalActiveRef.current) {
          startFallbackSync(true);
        } else {
          startingRef.current = false;
        }
      }
    },
    [startFallbackSync, beginClockLoopOnCtx]
  );

  useEffect(() => {
    let savedMuted = false;
    try {
      savedMuted = localStorage.getItem(STORAGE_KEY_MUTED) === 'true';
      isMutedRef.current = savedMuted;
      queueMicrotask(() => setIsMuted(savedMuted));
    } catch {
      // Ignore storage errors
    }

    // Prepare <audio> element
    const el = new Audio(TIMELINE_CONFIG.AUDIO_SRC);
    el.loop = true;
    el.preload = 'auto';
    fallbackAudioRef.current = el;

    // Pre-fetch audio bytes so gesture unlock is instant
    fetch(TIMELINE_CONFIG.AUDIO_SRC)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (buf) rawBufferRef.current = buf;
      })
      .catch(() => {});

    // Try autoplay on load if not muted
    if (!savedMuted) {
      attemptStartAudio(false);
    }

    // Unlock on valid activation gestures (click, touchend, keydown — iOS Safari requires touchend/click)
    const onFirstGesture = () => {
      if (!hasStartedRef.current && !isMutedRef.current) {
        attemptStartAudio(true);
      }
    };

    const events: (keyof WindowEventMap)[] = ['click', 'touchend', 'keydown'];
    events.forEach((ev) =>
      window.addEventListener(ev, onFirstGesture, { capture: true, passive: true })
    );

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onFirstGesture, { capture: true }));
      if (fallbackFadeRafRef.current) cancelAnimationFrame(fallbackFadeRafRef.current);
      el.pause();
      stopAllClockSources();
      if (webAudioCtxRef.current) {
        webAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [attemptStartAudio, stopAllClockSources]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    try {
      localStorage.setItem(STORAGE_KEY_MUTED, String(nextMuted));
    } catch {
      // Ignore storage errors
    }

    if (!nextMuted && !hasStartedRef.current) {
      attemptStartAudio(true);
      return;
    }

    if (usingFallbackRef.current) {
      const el = fallbackAudioRef.current;
      if (!el) return;
      if (nextMuted) {
        el.pause();
      } else {
        el.volume = TIMELINE_CONFIG.AUDIO_TARGET_VOLUME;
        el.play().catch(() => {});
      }
      return;
    }

    const ctx = webAudioCtxRef.current;
    const gain = gainNodeRef.current;
    if (ctx && gain) {
      if (nextMuted) {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(0, ctx.currentTime);
        ctx.suspend().catch(() => {});
      } else {
        ctx.resume()
          .then(() => {
            gain.gain.cancelScheduledValues(ctx.currentTime);
            gain.gain.setValueAtTime(TIMELINE_CONFIG.AUDIO_TARGET_VOLUME, ctx.currentTime);
          })
          .catch(() => {});
      }
    }
  }, [attemptStartAudio]);

  // Pause when tab hidden, resume when visible unless muted
  useEffect(() => {
    const onVisibility = () => {
      if (!hasStartedRef.current) return;

      if (usingFallbackRef.current) {
        const el = fallbackAudioRef.current;
        if (!el) return;
        if (document.hidden) {
          el.pause();
        } else if (!isMutedRef.current) {
          el.play().catch(() => {});
        }
        return;
      }

      const ctx = webAudioCtxRef.current;
      if (!ctx) return;
      if (document.hidden) {
        ctx.suspend().catch(() => {});
      } else if (!isMutedRef.current) {
        ctx.resume().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const stopPortalSfx = useCallback(() => {
    const m = portalMasterGainRef.current;
    const ctx = webAudioCtxRef.current;
    if (m && ctx) {
      try {
        m.gain.cancelScheduledValues(ctx.currentTime);
        m.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
      } catch {
        // Ignore
      }
    }
    portalMasterGainRef.current = null;
  }, []);

  const startClockAudio = useCallback(() => {
    portalActiveRef.current = false;
    if (isMutedRef.current || clockStartedRef.current) return;

    const ctx = webAudioCtxRef.current;
    const decoded = decodedBufferRef.current;

    if (ctx && ctx.state === 'running' && decoded) {
      hasStartedRef.current = true;
      setHasStarted(true);
      beginClockLoopOnCtx(ctx, decoded);
      return;
    }

    // If audio was unlocked via gesture earlier and buffer is still decoding, decode now
    if (ctx && ctx.state === 'running' && rawBufferRef.current && !decoded) {
      ctx
        .decodeAudioData(rawBufferRef.current.slice(0))
        .then((d) => {
          decodedBufferRef.current = d;
          beginClockLoopOnCtx(ctx, d);
        })
        .catch(() => {
          startFallbackSync(true);
        });
      return;
    }

    // Otherwise try autoplay (if browser allows it) or wait for first user gesture
    attemptStartAudio(false);
  }, [attemptStartAudio, beginClockLoopOnCtx, startFallbackSync]);

  const playPortalSfx = useCallback((getElapsedSec?: () => number) => {
    portalActiveRef.current = true;
    if (isMutedRef.current) return;
    portalElapsedGetterRef.current = getElapsedSec ?? null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = webAudioCtxRef.current ?? new AudioCtx();
      webAudioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        pendingPortalSfxAtRef.current = performance.now();
        return;
      }

      hasStartedRef.current = true;
      setHasStarted(true);
      pendingPortalSfxAtRef.current = null;
      const offsetSec = getElapsedSec ? getElapsedSec() : 0;
      triggerPortalSfxNodes(ctx, offsetSec, (m) => {
        portalMasterGainRef.current = m;
      });
    } catch {
      // Ignore Web Audio errors
    }
  }, []);

  const showTapHint = !hasStarted && !isMuted;

  return (
    <AudioCtrlContext.Provider
      value={{
        isMuted,
        hasStarted,
        toggleMute,
        playPortalSfx,
        startClockAudio,
        stopPortalSfx,
      }}
    >
      {children}

      {/* Top-right Mute / Unmute Button (44x44px min tap target) */}
      <button
        type="button"
        className={`audio-toggle ${isMuted ? 'is-muted' : ''}`}
        onClick={toggleMute}
        aria-label={isMuted ? 'Unmute ambient audio' : 'Mute ambient audio'}
        aria-pressed={isMuted}
        title={isMuted ? 'Unmute audio' : 'Mute audio'}
      >
        {isMuted ? (
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        )}
      </button>

      {/* Bottom-center "Tap for sound" hint when autoplay is blocked */}
      {showTapHint && (
        <button
          type="button"
          className="tap-sound-pill"
          onClick={() => attemptStartAudio(true)}
          aria-label="Tap for sound"
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          </svg>
          <span>Tap for sound</span>
        </button>
      )}
    </AudioCtrlContext.Provider>
  );
}
