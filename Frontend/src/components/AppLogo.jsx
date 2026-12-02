import React from 'react';
import { Link } from 'react-router-dom';

/**
 * VoyageIQ Official App Logo.
 * Inspired by the organic landscape squircle badge (rolling hills + golden sun)
 * with a bold, modern geometric wordmark.
 *
 * NOTE: The in-app profile icon (BrandEmblem) in NavElements.jsx is separate
 * and represents user identity/account settings.
 */
export function AppLogoIcon({ size = 32, style = {} }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        display: 'block',
        flexShrink: 0,
        filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.12))',
        ...style,
      }}
    >
      <defs>
        <clipPath id="appLogoSquircleClip">
          <rect width="64" height="64" rx="16" />
        </clipPath>
        <linearGradient id="appLogoSunGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FCD34D" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="appLogoLeftMoss" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#73974C" />
          <stop offset="100%" stopColor="#557538" />
        </linearGradient>
        <linearGradient id="appLogoRightEmerald" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#145A48" />
          <stop offset="100%" stopColor="#09382C" />
        </linearGradient>
      </defs>

      {/* Squircle Base in Soft Luxury Ivory */}
      <rect width="64" height="64" rx="16" fill="#FAF6EE" />

      {/* Landscape: Golden Sun & Alpine Valley */}
      <g clipPath="url(#appLogoSquircleClip)">
        {/* Golden Rising Sun */}
        <circle cx="36" cy="22" r="9" fill="url(#appLogoSunGrad)" />

        {/* Left Foreground Moss Hill */}
        <path
          d="M -4 68 L -4 36 C 4 28 18 26 30 36 C 38 42 44 52 46 68 Z"
          fill="url(#appLogoLeftMoss)"
        />

        {/* Subtle organic texture lines on left hill */}
        <path d="M 2 40 C 10 32 20 32 28 40" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        <path d="M 0 47 C 10 39 22 40 32 49" stroke="rgba(0,0,0,0.12)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        <path d="M 0 54 C 8 47 20 48 30 58" stroke="rgba(0,0,0,0.14)" strokeWidth="1.2" strokeLinecap="round" fill="none" />

        {/* Right Background Emerald Mountain */}
        <path
          d="M 20 68 C 24 50 36 31 50 31 C 58 31 65 37 70 45 L 70 68 Z"
          fill="url(#appLogoRightEmerald)"
        />

        {/* Subtle contour lines on right mountain */}
        <path d="M 32 58 C 38 44 48 37 56 38" stroke="rgba(255,255,255,0.15)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        <path d="M 40 66 C 45 54 53 47 62 48" stroke="rgba(0,0,0,0.18)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}

export default function AppLogo({
  size = 34,
  showWordmark = false,
  wordmarkVariant = 'lowercase', // 'lowercase' ('voyageiq') | 'brand' ('VoyageIQ')
  dark = false,
  to = null,
  style = {},
}) {
  const textColor = dark ? '#FFFFFF' : '#121417';

  const content = (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: Math.round(size * 0.32),
        textDecoration: 'none',
        userSelect: 'none',
        ...style,
      }}
    >
      <AppLogoIcon size={size} />

      {showWordmark && (
        <span
          style={{
            fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
            fontSize: `${Math.round(size * 0.68)}px`,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            color: textColor,
            lineHeight: 1,
            display: 'flex',
            alignItems: 'baseline',
          }}
        >
          {wordmarkVariant === 'lowercase' ? (
            <>
              voyage<span style={{ fontWeight: 900, color: dark ? '#FAF6EE' : '#0B4435' }}>iq</span>
            </>
          ) : (
            <>
              Voyage<span style={{ fontWeight: 900, color: dark ? '#FAF6EE' : '#0B4435' }}>IQ</span>
            </>
          )}
        </span>
      )}
    </div>
  );

  if (to) {
    return (
      <Link to={to} style={{ textDecoration: 'none', display: 'inline-block' }}>
        {content}
      </Link>
    );
  }

  return content;
}
