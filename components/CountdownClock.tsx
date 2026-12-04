'use client';

import React, { useEffect, useState } from 'react';
import { LAYOUT_CONFIG } from '@/lib/timeline';

interface TimeRemaining {
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function getTimeRemaining(targetIso: string, nowMs: number): TimeRemaining {
  // Snap to nearest whole second so +/-20ms timer jitter never skips a second
  const snappedNowMs = Math.round(nowMs / 1000) * 1000;
  const now = new Date(snappedNowMs);
  const target = new Date(targetIso);

  if (now.getTime() >= target.getTime()) {
    return { months: 0, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  // Step whole calendar months without overshooting target
  let months =
    (target.getFullYear() - now.getFullYear()) * 12 +
    (target.getMonth() - now.getMonth());

  const candidate = new Date(now.getTime());
  candidate.setMonth(candidate.getMonth() + months);
  if (candidate.getTime() > target.getTime()) {
    months -= 1;
    candidate.setTime(now.getTime());
    candidate.setMonth(candidate.getMonth() + months);
  }

  const diffMs = Math.max(0, target.getTime() - candidate.getTime());
  const totalSeconds = Math.round(diffMs / 1000);

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return { months, days, hours, minutes, seconds };
}

function formatTwoDigits(n: number): [string, string] {
  const s = String(n).padStart(2, '0');
  return [s[0], s[1]];
}

const UNITS: { key: keyof TimeRemaining; label: string }[] = [
  { key: 'months', label: 'MONTHS' },
  { key: 'days', label: 'DAYS' },
  { key: 'hours', label: 'HOURS' },
  { key: 'minutes', label: 'MINUTES' },
  { key: 'seconds', label: 'SECONDS' },
];

function getNextSecondDelayMs(): number {
  const rem = 1000 - (Date.now() % 1000);
  // If timer fired slightly early (< 50ms before boundary), wait for the following second
  return rem < 50 ? rem + 1000 : rem;
}

export default function CountdownClock() {
  const [time, setTime] = useState<TimeRemaining | null>(null);
  const [isBeat, setIsBeat] = useState(false);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let beatOffId: ReturnType<typeof setTimeout>;

    const updateAndScheduleNext = () => {
      setTime(getTimeRemaining(LAYOUT_CONFIG.TARGET_DATE, Date.now()));
      setIsBeat(true);
      beatOffId = setTimeout(() => setIsBeat(false), 160);

      timeoutId = setTimeout(updateAndScheduleNext, getNextSecondDelayMs());
    };

    queueMicrotask(() => {
      setTime(getTimeRemaining(LAYOUT_CONFIG.TARGET_DATE, Date.now()));
      timeoutId = setTimeout(updateAndScheduleNext, getNextSecondDelayMs());
    });

    return () => {
      clearTimeout(timeoutId);
      clearTimeout(beatOffId);
    };
  }, []);

  return (
    <div
      className={`countdown-clock ${isBeat ? 'is-beat' : ''}`}
      role="timer"
      aria-live="off"
      aria-label="Countdown to February 27, 2027"
    >
      {UNITS.map((unit, idx) => {
        const [d1, d2] = time ? formatTwoDigits(time[unit.key]) : ['0', '0'];
        return (
          <React.Fragment key={unit.key}>
            <div className="countdown-unit">
              <div className="countdown-digits">
                <span>{d1}</span>
                <span>{d2}</span>
              </div>
              <span className="countdown-label">{unit.label}</span>
            </div>
            {idx < UNITS.length - 1 && (
              <span className="countdown-colon" aria-hidden="true">
                :
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
