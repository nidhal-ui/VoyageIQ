import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export const HUMAN_RATING_LABELS = {
  0: { label: 'Tap a star to rate', desc: 'How did the trip feel overall?' },
  1: { label: 'Disappointing', desc: 'Ran into too many issues to recommend this one.' },
  2: { label: 'Not great', desc: 'Didn’t quite live up to what you were hoping for.' },
  3: { label: 'It was okay', desc: 'Enjoyed parts of it, though a few things could be better.' },
  4: { label: 'Really good', desc: 'Great trip overall with lots of memorable moments.' },
  5: { label: 'Loved it', desc: 'Unforgettable experience — would go back in a heartbeat.' },
};

/**
 * Material-inspired softly rounded star icon (zero sharp needle points).
 * Combines a plump rounded SVG silhouette with rounded joins for a warm tactile feel.
 */
function SoftMaterialStar({ filled, hovered, size = 38, delayMs = 0 }) {
  const active = filled || hovered;
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      animate={{
        scale: hovered ? 1.16 : filled ? 1.04 : 1,
        rotate: hovered ? [0, -4, 3, 0] : 0,
      }}
      transition={{
        type: 'spring',
        stiffness: 420,
        damping: 22,
        delay: delayMs / 1000,
      }}
      style={{
        display: 'block',
        filter: active
          ? 'drop-shadow(0 4px 10px rgba(245, 158, 11, 0.34))'
          : 'drop-shadow(0 1px 2px rgba(13, 20, 27, 0.06))',
      }}
    >
      {/* Softly sculpted Material Rounded star with curved vertices & thick round join */}
      <motion.path
        d="M12 3.15c.46 0 .88.26 1.09.68l2.06 4.18 4.61.67c.47.07.86.41 1 .87.14.45.01.95-.33 1.28l-3.34 3.25.79 4.59c.08.47-.11.94-.5 1.22-.39.28-.9.32-1.32.1L12 17.84l-4.13 2.17c-.42.22-.93.18-1.32-.1-.39-.28-.58-.75-.5-1.22l.79-4.59-3.34-3.25a1.22 1.22 0 0 1-.33-1.28c.14-.46.53-.8 1-.87l4.61-.67 2.06-4.18c.21-.42.63-.68 1.09-.68Z"
        animate={{
          fill: filled
            ? '#F59E0B'
            : hovered
              ? '#FBBF24'
              : '#E5DFD7',
          stroke: filled
            ? '#D97706'
            : hovered
              ? '#F59E0B'
              : '#C9C0B5',
        }}
        transition={{
          duration: 0.24,
          delay: delayMs / 1000,
          ease: [0.16, 1, 0.3, 1],
        }}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </motion.svg>
  );
}

export default function MaterialStarRating({
  value = 0,
  onChange,
  size = 42,
  showPill = true,
  compact = false,
}) {
  const [hoverValue, setHoverValue] = useState(0);
  const [rippleKey, setRippleKey] = useState({ star: 0, tick: 0 });

  const displayValue = hoverValue || value;
  const info = HUMAN_RATING_LABELS[displayValue] || HUMAN_RATING_LABELS[0];

  function handleSelect(star) {
    setRippleKey((prev) => ({ star, tick: prev.tick + 1 }));
    if (onChange) onChange(star);
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: compact ? 10 : 14,
      }}
    >
      <div
        role="radiogroup"
        aria-label="Trip star rating"
        onMouseLeave={() => setHoverValue(0)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: compact ? 8 : 12,
          padding: compact ? '8px 14px' : '12px 22px',
          borderRadius: 9999,
          backgroundColor: 'rgba(255, 255, 255, 0.85)',
          border: '1px solid rgba(13, 20, 27, 0.08)',
          boxShadow: '0 6px 20px rgba(13, 20, 27, 0.05)',
        }}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const isFilled = value >= star;
          const isHovered = hoverValue >= star;
          const isRippleTarget = rippleKey.star === star && rippleKey.tick > 0;

          return (
            <motion.button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              onMouseEnter={() => setHoverValue(star)}
              onFocus={() => setHoverValue(star)}
              onBlur={() => setHoverValue(0)}
              onClick={() => handleSelect(star)}
              whileTap={{ scale: 0.86 }}
              style={{
                position: 'relative',
                background: 'none',
                border: 'none',
                padding: 4,
                margin: 0,
                cursor: 'pointer',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                outline: 'none',
              }}
            >
              {/* Tactile Material ripple ring on click */}
              <AnimatePresence>
                {isRippleTarget && (
                  <motion.span
                    key={rippleKey.tick}
                    initial={{ scale: 0.5, opacity: 0.55 }}
                    animate={{ scale: 1.75, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '50%',
                      backgroundColor: 'rgba(245, 158, 11, 0.35)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
              </AnimatePresence>

              <SoftMaterialStar
                filled={isFilled}
                hovered={isHovered && !isFilled}
                size={size}
                delayMs={(star - 1) * 26}
              />
            </motion.button>
          );
        })}
      </div>

      {showPill && (
        <motion.div
          key={displayValue}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <div
            style={{
              backgroundColor: displayValue > 0 ? '#FFFFFF' : 'rgba(255,255,255,0.6)',
              borderRadius: 9999,
              padding: '6px 18px',
              border: displayValue > 0
                ? '1px solid rgba(245, 158, 11, 0.35)'
                : '1px solid rgba(13, 20, 27, 0.08)',
              boxShadow: displayValue > 0 ? '0 4px 14px rgba(13,20,27,0.05)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {displayValue > 0 && (
              <span style={{ color: '#F59E0B', fontWeight: 700, fontSize: '0.88rem' }}>
                {displayValue}.0 / 5
              </span>
            )}
            <span style={{ fontSize: '0.86rem', fontWeight: 600, color: '#0D141B' }}>
              {displayValue > 0 ? `— ${info.label}` : info.label}
            </span>
          </div>

          <span
            style={{
              fontSize: '0.78rem',
              color: '#6B7280',
              maxWidth: 380,
              textAlign: 'center',
              lineHeight: 1.45,
            }}
          >
            {info.desc}
          </span>
        </motion.div>
      )}
    </div>
  );
}
