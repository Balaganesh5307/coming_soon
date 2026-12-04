/* ==========================================================================
   UDHAYAM IS COMING — Centralized Timeline, Portal, Colors & Layout Config
   Adjust stage timings, portal scale, spark counts, colors, and text sizes.
   ========================================================================== */

export const TIMELINE_CONFIG = {
  AUDIO_SRC: '/assets/doom-clock.m4a',
  AUDIO_TARGET_VOLUME: 0.5,
  AUDIO_FADE_DURATION: 3.0,

  // Master Sequence (starts directly at lightning, ~7.0s total)
  STAGE_2_LIGHTNING_START: 0.0,
  STAGE_2_LIGHTNING_END: 0.8,

  STAGE_3_TRACE_START: 0.8,
  STAGE_3_TRACE_END: 1.6,

  STAGE_4_RING_START: 1.4,
  STAGE_4_RING_END: 2.4,

  STAGE_5_NEBULA_START: 2.2,
  STAGE_5_NEBULA_END: 3.2,

  STAGE_6_EXPAND_START: 3.2,
  STAGE_6_EXPAND_END: 6.4,

  TITLE_REVEAL_START: 5.8,
  TITLE_REVEAL_END: 7.0,

  TOTAL_DURATION: 7.0,

  // Portal geometry & motion
  PORTAL_BASE_DIAMETER_VH: 0.4, // ~40% of smaller viewport side at Stage 3-5
  PORTAL_SCALE_START: 1.0,
  PORTAL_SCALE_END: 7.0,
  PORTAL_ROT_SPEED_IDLE: 0.35,  // rad/s
  PORTAL_ROT_SPEED_MAX: 1.5,    // rad/s during Stage 6
  PORTAL_TILT_DEG: 10,          // initial X/Y tilt in degrees, eases to 0
  LIGHTNING_BOLT_COUNT: 8,      // 6 to 9 bolts
  LIGHTNING_FPS: 18,            // 15 to 20 fps jitter

  // Spark counts
  SPARK_STREAKS_DESKTOP: 420,
  SPARK_STREAKS_MOBILE: 160,
  EMBER_PARTICLES_DESKTOP: 30,
} as const;

export const PORTAL_COLORS = {
  SPARK_CORE: '#eafff0',
  MINT_BRIGHT: '#7dffa8',
  EMERALD: '#2dff7a',
  DEEP_EMERALD: '#0f9d58',
  GOLD_SPARK: '#c9a227',
  NEBULA_NAVY: '#0a1030',
  NEBULA_PURPLE: '#3a1a6e',
  NEBULA_MAGENTA: '#8a2b8a',
} as const;

export const LAYOUT_CONFIG = {
  TARGET_DATE: '2027-02-27T00:00:00',
  DESKTOP_TEXT_TOP_PCT: 76,
  DESKTOP_TEXT_SIZE_CQW: 2.35,
  MOBILE_TEXT_TOP_PCT: 84,
  MOBILE_OBJECT_POSITION: '55% 40%',
} as const;
