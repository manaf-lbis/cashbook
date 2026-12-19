'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useSpring, useMotionValueEvent } from 'framer-motion';
import { formatINR } from '@/lib/format';

interface RollingNumberProps {
  value: number;
  prefix?: string;
  className?: string;
}

export function RollingNumber({ value, prefix = '', className = '' }: RollingNumberProps) {
  const spring = useSpring(value, {
    stiffness: 120,
    damping: 20,
    mass: 0.8,
  });

  const [display, setDisplay] = useState(() => formatINR(value));
  const [pulse, setPulse] = useState(false);
  const prevRef = useRef(value);

  useEffect(() => {
    spring.set(value);
    if (prevRef.current !== value) {
      prevRef.current = value;
      setPulse(true);
      const t = setTimeout(() => setPulse(false), 500);
      return () => clearTimeout(t);
    }
  }, [value, spring]);

  useMotionValueEvent(spring, 'change', (latest) => {
    setDisplay(formatINR(Math.round(latest)));
  });

  return (
    <span
      className={`inline-block font-mono tabular-nums transition-colors duration-300 ${
        pulse ? 'text-emerald-500 dark:text-emerald-300' : ''
      } ${className}`}
    >
      {prefix}
      {display}
    </span>
  );
}
