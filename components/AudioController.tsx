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
  skipPortalSfx: () => void;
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
 * Returns a stop() handle so "Skip intro" can silence it immediately.
 */
function triggerPortalSfxNodes(ctx: AudioContext, offsetSec = 0): () => void {
  const stopHandles: (() => void)[] = [];
  try {
    const totalDur = TIMELINE_CONFIG.STAGE_6_EXPAND_END;
    if (offsetSec >= totalDur - 0.25) return () => {};

    const now = ctx.currentTime;
    const t0 = now - offsetSec;
    const remaining = totalDur - offsetSec;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.7, now + 0.06);
    master.connect(ctx.destination);
    stopHandles.push(() => {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
        master.disconnect();
      } catch {
        // Ignore
      }
    });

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
  return () => {
    stopHandles.forEach((fn) => fn());
  };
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
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const pendingPortalSfxAtRef = useRef<number | null>(null);
  const portalElapsedGetterRef = useRef<(() => number) | null>(null);
  const stopPortalSfxRef = useRef<(() => void) | null>(null);
  const clockDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const portalSfxFiredRef = useRef(false);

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

  const attemptStartAudio = useCallback(
    (fromUserGesture: boolean) => {
      if (hasStartedRef.current || startingRef.current || isMutedRef.current) return;
      startingRef.current = true;

      // Without a user gesture, test autoplay cleanly with HTMLAudioElement
      if (!fromUserGesture) {
        startFallbackSync(true);
        return;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      // If Web Audio API or pre-fetched buffer isn't ready, unlock synchronously via <audio>
      if (!AudioCtx || !rawBufferRef.current) {
        startFallbackSync(true);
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

        const gain = gainNodeRef.current ?? ctx.createGain();
        if (!gainNodeRef.current) {
          gain.connect(ctx.destination);
          gainNodeRef.current = gain;
        }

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

            // Do not mark started if iOS/Android still kept AudioContext suspended
            if (ctx.state !== 'running') {
              startingRef.current = false;
              return;
            }

            const startClockNow = () => {
              if (isMutedRef.current || bufferSourceRef.current) return;
              const src = ctx.createBufferSource();
              src.buffer = decoded;
              src.loop = true;

              // Lock loopEnd to whole seconds (15.0s) so 60 BPM beats never drift from AAC padding
              const wholeLoopSec = Math.floor(decoded.duration);
              if (wholeLoopSec >= 1) {
                src.loopStart = 0;
                src.loopEnd = wholeLoopSec;
              }

              // Align audio's 0.5s beat offset to the exact wall-clock second boundary
              const msIntoSecond = Date.now() % 1000;
              const alignedOffset = (0.5 + msIntoSecond / 1000) % 1.0;

              src.connect(gain);

              const now = ctx.currentTime;
              gain.gain.cancelScheduledValues(now);
              gain.gain.setValueAtTime(0, now);
              gain.gain.linearRampToValueAtTime(
                TIMELINE_CONFIG.AUDIO_TARGET_VOLUME,
                now + 1.5
              );

              src.start(0, alignedOffset);
              bufferSourceRef.current = src;
            };

            usingFallbackRef.current = false;
            hasStartedRef.current = true;
            startingRef.current = false;
            setHasStarted(true);

            // Check if the portal is still opening; if so, play ONLY portal SFX now
            // and delay the clock sound until the portal finishes opening.
            const offsetSec = portalElapsedGetterRef.current
              ? portalElapsedGetterRef.current()
              : pendingPortalSfxAtRef.current !== null
                ? (performance.now() - pendingPortalSfxAtRef.current) / 1000
                : TIMELINE_CONFIG.STAGE_6_EXPAND_END;
            pendingPortalSfxAtRef.current = null;

            const remainingPortalSec = TIMELINE_CONFIG.STAGE_6_EXPAND_END - offsetSec;

            if (remainingPortalSec > 0.25) {
              if (!portalSfxFiredRef.current) {
                portalSfxFiredRef.current = true;
                stopPortalSfxRef.current = triggerPortalSfxNodes(ctx, Math.max(0, offsetSec));
              }
              if (clockDelayTimerRef.current) clearTimeout(clockDelayTimerRef.current);
              clockDelayTimerRef.current = setTimeout(() => {
                clockDelayTimerRef.current = null;
                startClockNow();
              }, Math.round(remainingPortalSec * 1000));
            } else {
              startClockNow();
            }
          })
          .catch(() => {
            startFallbackSync(true);
          });
      } catch {
        startFallbackSync(true);
      }
    },
    [startFallbackSync]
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
      if (clockDelayTimerRef.current) clearTimeout(clockDelayTimerRef.current);
      if (stopPortalSfxRef.current) stopPortalSfxRef.current();
      el.pause();
      if (bufferSourceRef.current) {
        try {
          bufferSourceRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (webAudioCtxRef.current) {
        webAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, [attemptStartAudio]);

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
        if (clockDelayTimerRef.current) {
          clearTimeout(clockDelayTimerRef.current);
          clockDelayTimerRef.current = null;
        }
        if (stopPortalSfxRef.current) {
          stopPortalSfxRef.current();
          stopPortalSfxRef.current = null;
        }
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(0, ctx.currentTime);
        ctx.suspend().catch(() => {});
      } else {
        ctx.resume()
          .then(() => {
            if (bufferSourceRef.current) {
              gain.gain.cancelScheduledValues(ctx.currentTime);
              gain.gain.setValueAtTime(TIMELINE_CONFIG.AUDIO_TARGET_VOLUME, ctx.currentTime);
            } else if (decodedBufferRef.current) {
              // Start clock immediately if user unmuted after portal finished
              const src = ctx.createBufferSource();
              src.buffer = decodedBufferRef.current;
              src.loop = true;
              const wholeLoopSec = Math.floor(decodedBufferRef.current.duration);
              if (wholeLoopSec >= 1) {
                src.loopStart = 0;
                src.loopEnd = wholeLoopSec;
              }
              const msIntoSecond = Date.now() % 1000;
              const alignedOffset = (0.5 + msIntoSecond / 1000) % 1.0;
              src.connect(gain);
              gain.gain.cancelScheduledValues(ctx.currentTime);
              gain.gain.setValueAtTime(TIMELINE_CONFIG.AUDIO_TARGET_VOLUME, ctx.currentTime);
              src.start(0, alignedOffset);
              bufferSourceRef.current = src;
            }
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

  const playPortalSfx = useCallback((getElapsedSec?: () => number) => {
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
        // Queue SFX to fire as soon as first user gesture unlocks AudioContext
        pendingPortalSfxAtRef.current = performance.now();
        return;
      }

      pendingPortalSfxAtRef.current = null;
      if (!portalSfxFiredRef.current) {
        portalSfxFiredRef.current = true;
        const offsetSec = getElapsedSec ? getElapsedSec() : 0;
        stopPortalSfxRef.current = triggerPortalSfxNodes(ctx, offsetSec);
      }
    } catch {
      // Ignore Web Audio errors
    }
  }, []);

  const skipPortalSfx = useCallback(() => {
    if (stopPortalSfxRef.current) {
      stopPortalSfxRef.current();
      stopPortalSfxRef.current = null;
    }
    if (clockDelayTimerRef.current) {
      clearTimeout(clockDelayTimerRef.current);
      clockDelayTimerRef.current = null;
    }

    if (isMutedRef.current) return;
    const ctx = webAudioCtxRef.current;
    const gain = gainNodeRef.current;
    const decoded = decodedBufferRef.current;
    if (ctx && gain && decoded && !bufferSourceRef.current && ctx.state === 'running') {
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.loop = true;
      const wholeLoopSec = Math.floor(decoded.duration);
      if (wholeLoopSec >= 1) {
        src.loopStart = 0;
        src.loopEnd = wholeLoopSec;
      }
      const msIntoSecond = Date.now() % 1000;
      const alignedOffset = (0.5 + msIntoSecond / 1000) % 1.0;
      src.connect(gain);
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(TIMELINE_CONFIG.AUDIO_TARGET_VOLUME, ctx.currentTime + 1.0);
      src.start(0, alignedOffset);
      bufferSourceRef.current = src;
    }
  }, []);

  const showTapHint = !hasStarted && !isMuted;

  return (
    <AudioCtrlContext.Provider value={{ isMuted, hasStarted, toggleMute, playPortalSfx, skipPortalSfx }}>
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
