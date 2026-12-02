import React, { useState } from 'react';

/* ─────────────────────────────────────────────────────────────────────────────
   Inline style objects — used for ALL structural/layout properties so
   Tailwind's JIT never touches the critical layout plumbing.
───────────────────────────────────────────────────────────────────────────── */
const styles = {
  root: {
    display:             'grid',
    gridTemplateColumns: '1fr 1fr',
    gridTemplateRows:    '100vh',
    width:               '100vw',
    height:              '100vh',
    overflow:            'hidden',
    backgroundColor:     '#F2EBE4',
    fontFamily:          "'Inter', system-ui, sans-serif",
    color:               '#0D141B',
  },

  // ── Left panel ──────────────────────────────────────────────────────────
  leftPanel: {
    position:       'relative',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    padding:        '3rem',
    overflow:       'hidden',
  },

  centerText: {
    textAlign: 'center',
    zIndex:    1,
  },

  eyebrow: {
    marginBottom:   '1.5rem',
    fontSize:       '0.6875rem',
    letterSpacing:  '0.18em',
    color:          '#969696',
    textTransform:  'uppercase',
  },

  h1: {
    marginBottom:   '1.75rem',
    fontSize:       'clamp(2.4rem, 4.5vw, 4.5rem)',
    fontWeight:     600,
    lineHeight:     1.08,
    letterSpacing:  '-0.02em',
    color:          '#0D141B',
  },

  subtitle: {
    fontSize:      '0.6875rem',
    letterSpacing: '0.18em',
    color:         '#969696',
    textTransform: 'uppercase',
  },

  nav: {
    position:      'absolute',
    bottom:        '3rem',
    left:          '3rem',
    display:       'flex',
    flexDirection: 'column',
    gap:           '0.75rem',
  },

  navItemBase: {
    fontSize:      '0.6875rem',
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    background:    'none',
    border:        'none',
    padding:       0,
    cursor:        'pointer',
    textAlign:     'left',
  },

  pageCounter: {
    position:      'absolute',
    bottom:        '3rem',
    right:         '3rem',
    fontSize:      '0.6875rem',
    letterSpacing: '0.08em',
    color:         '#969696',
  },

  // ── Right panel ─────────────────────────────────────────────────────────
  rightPanel: {
    position: 'relative',
    height:   '100%',
    overflow: 'hidden',
  },

  image: {
    position:   'absolute',
    inset:      0,
    width:      '100%',
    height:     '100%',
    objectFit:  'cover',
  },

  vignette: {
    position:       'absolute',
    inset:          0,
    background:     'linear-gradient(to bottom, transparent 40%, rgba(13,20,27,0.24) 100%)',
    pointerEvents:  'none',
  },

  badge: {
    position:             'absolute',
    top:                  '2rem',
    right:                '2rem',
    zIndex:               10,
    display:              'flex',
    alignItems:           'center',
    gap:                  '0.5rem',
    borderRadius:         '9999px',
    padding:              '0.375rem 0.875rem',
    backgroundColor:      'rgba(242,235,228,0.15)',
    backdropFilter:       'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    border:               '1px solid rgba(242,235,228,0.26)',
  },

  badgeDot: {
    width:           6,
    height:          6,
    borderRadius:    '50%',
    backgroundColor: '#C4A15B',
    flexShrink:      0,
  },

  badgeLabel: {
    fontSize:      '0.625rem',
    fontWeight:    600,
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    color:         '#F2EBE4',
  },

  card: {
    position:        'absolute',
    bottom:          '3rem',
    right:           '3rem',
    zIndex:          10,
    width:           '19rem',
    borderRadius:    '1.75rem',
    backgroundColor: '#F2EBE4',
    padding:         '2rem',
    boxShadow:       '0 2px 24px rgba(13,20,27,0.11)',
  },

  cardEyebrow: {
    marginBottom:  '1.25rem',
    fontSize:      '0.625rem',
    letterSpacing: '0.18em',
    textTransform: 'uppercase',
    color:         '#969696',
  },

  divider: {
    height:          1,
    backgroundColor: 'rgba(13,20,27,0.08)',
    marginBottom:    '1.25rem',
  },

  rowLabel: {
    fontSize:      '0.6875rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color:         '#969696',
  },

  rowValue: {
    fontSize:   '0.875rem',
    fontWeight: 500,
    color:      '#0D141B',
  },

  priceValue: {
    fontSize:      '1.5rem',
    fontWeight:    600,
    color:         '#0D141B',
    letterSpacing: '-0.02em',
  },

  ctaButton: {
    width:          '100%',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    gap:            '0.5rem',
    borderRadius:   '9999px',
    padding:        '0.9rem 0',
    fontSize:       '0.6875rem',
    fontWeight:     600,
    letterSpacing:  '0.14em',
    textTransform:  'uppercase',
    color:          '#F2EBE4',
    border:         'none',
    cursor:         'pointer',
    transition:     'background-color 0.3s ease',
  },

  finePrint: {
    marginTop:  '0.875rem',
    textAlign:  'center',
    fontSize:   '0.6875rem',
    color:      '#969696',
    lineHeight: 1.5,
  },
};

/* ─────────────────────────────────────────────────────────────────────────────
   Responsive override — injects a tiny <style> block so mobile layout
   is handled by real CSS media queries, not Tailwind JIT.
───────────────────────────────────────────────────────────────────────────── */
const RESPONSIVE_CSS = `
  @media (max-width: 767px) {
    #cpv-root {
      grid-template-columns: 1fr !important;
      grid-template-rows: auto 55vh !important;
      height: auto !important;
      min-height: 100vh !important;
    }
    #cpv-left {
      padding: 3rem 2rem 7rem 2rem !important;
    }
    #cpv-nav {
      bottom: 1.75rem !important;
      left:   2rem    !important;
    }
    #cpv-counter { display: none !important; }
    #cpv-right { height: 55vh !important; }
    #cpv-card {
      bottom: 1.25rem !important;
      right:  1.25rem !important;
      width:  calc(100% - 2.5rem) !important;
      max-width: 18rem !important;
      padding: 1.25rem !important;
    }
    #cpv-badge { top: 1rem !important; right: 1rem !important; }
  }

  @media (min-width: 768px) and (max-width: 1023px) {
    #cpv-h1 { font-size: clamp(2rem, 3.5vw, 3rem) !important; }
    #cpv-card { bottom: 1.5rem !important; right: 1.5rem !important; width: 17rem !important; }
  }
`;

/* ─────────────────────────────────────────────────────────────────────────────
   Component
───────────────────────────────────────────────────────────────────────────── */
const NAV_ITEMS = ['Overview', 'Itinerary', 'Quote', 'Approve'];

export default function ClientProposalView() {
  const [active,   setActive]   = useState(0);
  const [accepted, setAccepted] = useState(false);

  return (
    <>
      {/* Inject responsive overrides */}
      <style>{RESPONSIVE_CSS}</style>

      <div id="cpv-root" style={styles.root}>

        {/* ── LEFT PANEL ──────────────────────────────────────────────────── */}
        <div id="cpv-left" style={styles.leftPanel}>

          {/* Brand */}
          <div style={{ position: 'absolute', top: '2rem', left: '2rem', display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: '#0D141B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ color: '#F2EBE4', fontSize: '0.7rem', fontWeight: 700 }}>V</span>
            </div>
            <span style={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#969696' }}>VoyageIQ</span>
          </div>

          {/* Center text */}
          <div style={styles.centerText}>
            <p style={styles.eyebrow}>Client Proposal · October 2026</p>
            <h1 id="cpv-h1" style={styles.h1}>
              Curated Swiss<br />Alps Retreat
            </h1>
            <p style={styles.subtitle}>Private Journey · 8 Days</p>
          </div>

          {/* Vertical nav */}
          <nav id="cpv-nav" style={styles.nav}>
            {NAV_ITEMS.map((label, idx) => (
              <button
                key={label}
                id={`nav-${label.toLowerCase()}`}
                onClick={() => setActive(idx)}
                style={{
                  ...styles.navItemBase,
                  color:      idx === active ? '#0D141B' : '#969696',
                  fontWeight: idx === active ? 700 : 400,
                }}
              >
                {String(idx + 1).padStart(2, '0')} — {label}
              </button>
            ))}
          </nav>

          {/* Page counter */}
          <div id="cpv-counter" style={styles.pageCounter}>
            <span style={{ color: '#0D141B', fontWeight: 600 }}>01</span>
            <span style={{ margin: '0 4px' }}>/</span>
            <span>04</span>
          </div>

        </div>

        {/* ── RIGHT PANEL ─────────────────────────────────────────────────── */}
        <div id="cpv-right" style={styles.rightPanel}>

          {/* Full-bleed image */}
          <img
            src="/swiss-alps.jpg"
            alt="Swiss Alps luxury retreat"
            style={styles.image}
            draggable={false}
            onError={e => { e.target.src = 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=2000&auto=format&fit=crop'; }}
          />

          {/* Gradient vignette */}
          <div style={styles.vignette} />

          {/* Luxury badge */}
          <div id="cpv-badge" style={styles.badge}>
            <div style={styles.badgeDot} />
            <span style={styles.badgeLabel}>Luxury Collection</span>
          </div>

          {/* Quote card */}
          <div id="cpv-card" style={styles.card}>

            <p style={styles.cardEyebrow}>Quote Summary</p>
            <div style={styles.divider} />

            {/* Total Price */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.625rem' }}>
              <span style={styles.rowLabel}>Total Price</span>
              <span style={styles.priceValue}>$28,400</span>
            </div>

            {/* Travelers */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
              <span style={styles.rowLabel}>Travelers</span>
              <span style={styles.rowValue}>4 Guests</span>
            </div>

            {/* Rooms */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
              <span style={styles.rowLabel}>Rooms</span>
              <span style={styles.rowValue}>2 × Deluxe Twin</span>
            </div>

            <div style={styles.divider} />

            {/* CTA */}
            <button
              id="btn-accept-quote"
              onClick={() => setAccepted(p => !p)}
              style={{ ...styles.ctaButton, backgroundColor: accepted ? '#356B48' : '#0D141B' }}
            >
              {accepted ? (
                <>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Quote Accepted
                </>
              ) : 'Accept Quote'}
            </button>

            <p style={styles.finePrint}>Subject to availability · Prices in USD</p>
          </div>

        </div>
      </div>
    </>
  );
}
