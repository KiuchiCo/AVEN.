'use client';

import { useEffect, useRef, useState } from 'react';
import { countFrame } from './core';
import { motionMs, useMotionLevel } from './use-motion';

/**
 * A number that counts from its previous value when the real value changes (full level only; never on first showing).
 * Screen readers always get the true value. `format` may be a new function on every render without restarting the count.
 */
export function CountUp({ value, format = String }: { value: number; format?: (value: number) => string }) {
  const animate = useMotionLevel() === 'full';
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  if (!animate && !Object.is(shown, value)) setShown(value); // !== would loop forever on NaN

  useEffect(() => {
    const from = current.current;
    if (!animate || from === value || !Number.isFinite(from) || !Number.isFinite(value)) { current.current = value; return; }
    const duration = motionMs('--mo-dur-chart', 550);
    let frame = 0; let start = 0;
    const step = (now: number) => {
      start ||= now;
      current.current = countFrame(from, value, (now - start) / duration);
      setShown(current.current);
      if (current.current !== value) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, animate]);

  if (!animate || Object.is(shown, value)) return <span>{format(value)}</span>;
  return <span><span aria-hidden="true">{format(shown)}</span><span className="visually-hidden">{format(value)}</span></span>;
}
