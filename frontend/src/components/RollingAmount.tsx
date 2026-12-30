import React, { useEffect, useRef, useState } from 'react';
import { formatIDR } from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';

/**
 * NumberFlow-inspired rolling-digit currency display.
 * - Only animates when the underlying numeric value changes (not on unrelated rerenders).
 * - Respects reduced motion and balance masking.
 * - Preserves exact final formatted text in `aria-label` for screen readers.
 */
export function RollingAmount({
  value,
  signed = false,
  masked = false,
  maskedText = 'Rp •••••••',
  className = '',
  style,
}: {
  value: number;
  signed?: boolean;
  masked?: boolean;
  maskedText?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { motion } = useAuth();
  const formatted = masked ? maskedText : formatIDR(value, { signed });
  const prevRef = useRef<string>(formatted);
  const [anim, setAnim] = useState<{
    key: number;
    from: string;
    to: string;
    reverse: boolean;
  } | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = formatted;

    if (
      prev === formatted ||
      masked ||
      prev.includes('•') ||
      motion === 'reduce' ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      setAnim(null);
      return;
    }

    const prevNum = Number(prev.replace(/[^\d-]/g, '')) || 0;
    const nextNum = Number(formatted.replace(/[^\d-]/g, '')) || 0;
    setAnim({
      key: Date.now(),
      from: prev,
      to: formatted,
      reverse: nextNum < prevNum,
    });
  }, [formatted, masked, motion]);

  if (!anim || anim.to !== formatted) {
    return (
      <span className={`mono ${className}`} style={style} aria-label={formatted}>
        {formatted}
      </span>
    );
  }

  const oldDigits = anim.from.replace(/\D/g, '');
  const newDigits = anim.to.replace(/\D/g, '');
  const alignedOld = oldDigits.padStart(newDigits.length, '0').slice(-newDigits.length);
  let digitIndex = 0;

  return (
    <span className={`mono ${className}`} style={style} aria-label={formatted}>
      <span className="roll" aria-hidden="true" key={anim.key}>
        {[...formatted].map((ch, idx) => {
          if (!/\d/.test(ch)) {
            return (
              <span key={idx} className="roll-char">
                {ch}
              </span>
            );
          }
          const prevDigit = alignedOld[digitIndex++] || ch;
          if (prevDigit === ch) {
            return (
              <span key={idx} className="roll-char">
                {ch}
              </span>
            );
          }
          return (
            <span
              key={`${idx}-${ch}`}
              className={`roll-digit ${anim.reverse ? 'reverse' : ''}`}
            >
              <span>
                {anim.reverse ? (
                  <>
                    <span>{ch}</span>
                    <span>{prevDigit}</span>
                  </>
                ) : (
                  <>
                    <span>{prevDigit}</span>
                    <span>{ch}</span>
                  </>
                )}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
