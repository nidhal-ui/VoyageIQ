import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Logo, Hamburger, BottomLeftRoutes } from '../components/NavElements';

const HERO_CARDS = [
  {
    title: 'Hidden Gems',
    desc: 'Explore our handpicked collection of authentic stays and secluded retreats, where nature meets comfort in perfect harmony.',
    image: 'https://images.unsplash.com/photo-1510312305653-8ed496efae75?q=80&w=600&auto=format&fit=crop',
    actionPath: '/destinations',
    btnLabel: 'Explore More',
  },
  {
    title: 'Alpine Solitude',
    desc: 'Pristine wooden chalets and untouched snow peaks in the Swiss Valais, curated for travelers seeking tranquility.',
    image: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=600&auto=format&fit=crop',
    actionPath: '/planner?destination=Swiss%20Alps',
    btnLabel: 'Plan Journey',
  },
  {
    title: 'Nordic Fjords',
    desc: 'Spectacular coastal cabins beneath the dramatic jagged peaks of Lofoten Islands with midnight aurora views.',
    image: 'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=600&auto=format&fit=crop',
    actionPath: '/planner?destination=Lofoten%20Islands',
    btnLabel: 'Plan Journey',
  },
  {
    title: 'Amalfi Coast',
    desc: 'Private cliffside villas along the Mediterranean with sunset boat charters and Ravello terrace dining.',
    image: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=600&auto=format&fit=crop',
    actionPath: '/planner?destination=Amalfi%20Coast',
    btnLabel: 'Plan Journey',
  },
  {
    title: 'Serengeti Haven',
    desc: 'Luxury safari tented camps with open savannah panoramas and unforgettable wildlife encounters.',
    image: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=600&auto=format&fit=crop',
    actionPath: '/planner?destination=Serengeti%20National%20Park',
    btnLabel: 'Plan Journey',
  },
];

const H1_STYLE = {
  margin: 0,
  textAlign: 'center',
  fontSize: 'clamp(2.8rem, 5.8vw, 5rem)',
  fontWeight: 400,
  letterSpacing: '-0.04em',
  lineHeight: 1.06,
  fontFamily: "'Switzer', 'Inter', -apple-system, sans-serif",
};

const SUB_STYLE = {
  marginTop: '1.25rem',
  textAlign: 'center',
  fontSize: '0.78rem',
  lineHeight: 1.65,
  letterSpacing: '0.005em',
  width: '46%',
  maxWidth: 500,
  fontFamily: "'Switzer', 'Inter', -apple-system, sans-serif",
};

function SplitHeadline() {
  function HeadlineInner({ left, isRightSide }) {
    return (
      <div
        style={{
          position: 'absolute',
          width: '200%', // 200% width inside 50% split parent = 100% of the entire viewport
          left,
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <h1
          style={{
            ...H1_STYLE,
            color: isRightSide ? '#FFFFFF' : '#0D141B',
            ...(isRightSide
              ? {
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.76) 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }
              : {}),
          }}
        >
          Discover the beauty<br />of the world around
        </h1>
        <p
          style={{
            ...SUB_STYLE,
            color: isRightSide ? 'rgba(255,255,255,0.92)' : '#525B64',
            ...(isRightSide ? { textShadow: '0 2px 12px rgba(0,0,0,0.42)' } : {}),
          }}
        >
          Skip the tourist traps and find places people genuinely love.
          We help you plan real, memorable trips that move at your own pace.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Left 50% split container */}
      <div
        style={{
          position: 'absolute', top: 0, left: 0,
          width: '50%', height: '100%',
          overflow: 'hidden', zIndex: 10, pointerEvents: 'none',
        }}
      >
        <HeadlineInner left="0" isRightSide={false} />
      </div>

      {/* Right 50% split container */}
      <div
        style={{
          position: 'absolute', top: 0, left: '50%',
          width: '50%', height: '100%',
          overflow: 'hidden', zIndex: 10, pointerEvents: 'none',
        }}
      >
        <HeadlineInner left="-100%" isRightSide={true} />
      </div>
    </>
  );
}

export default function HomePage({ onMenuOpen }) {
  const navigate = useNavigate();
  const [activeCardIdx, setActiveCardIdx] = useState(0);

  const card = HERO_CARDS[activeCardIdx];

  // Mouse wheel scrolling handler with smooth throttle
  const lastWheelTime = useRef(0);
  const handleWheel = useCallback((e) => {
    const now = Date.now();
    if (now - lastWheelTime.current < 260) return; // 260ms throttle prevents rapid spinning

    const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 6) return;

    if (delta > 0) {
      setActiveCardIdx(prev => (prev + 1) % HERO_CARDS.length);
      lastWheelTime.current = now;
    } else {
      setActiveCardIdx(prev => (prev - 1 + HERO_CARDS.length) % HERO_CARDS.length);
      lastWheelTime.current = now;
    }
  }, []);

  // Keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        setActiveCardIdx(prev => (prev + 1) % HERO_CARDS.length);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        setActiveCardIdx(prev => (prev - 1 + HERO_CARDS.length) % HERO_CARDS.length);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      className="page-enter"
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        display: 'flex',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
        userSelect: 'none',
        cursor: 'default',
        backgroundColor: '#F2EBE4',
      }}
    >
      {/* ── BASE LAYER: 50/50 SPLIT ─────────────────────────────────── */}
      {/* Left 50%: Warm cream branding canvas #F2EBE4 */}
      <div style={{ width: '50%', height: '100%', backgroundColor: '#F2EBE4', flexShrink: 0 }} />

      {/* Right 50%: Alpine mountain photography with active mouse wheel scrolling */}
      <div
        onWheel={handleWheel}
        style={{ width: '50%', height: '100%', flexShrink: 0, overflow: 'hidden', position: 'relative' }}
      >
        <img
          src="https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=2000&auto=format&fit=crop"
          alt="Alpine mountain landscape with grazing cows"
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          draggable={false}
        />
        {/* Soft gradient overlay for text readability */}
        <div
          style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(135deg, rgba(0,0,0,0.14) 0%, transparent 60%)',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* ── TOP HEADER ──────────────────────────────────────────────── */}
      {/* Top-left: Minimalist Brand Emblem */}
      <div style={{ position: 'absolute', top: 38, left: 44, zIndex: 30 }}>
        <Logo showName={false} size={28} />
      </div>

      {/* Top-right: Minimalist hamburger icon only */}
      <div style={{ position: 'absolute', top: 38, right: 44, zIndex: 30 }}>
        <Hamburger onOpen={onMenuOpen} light={true} />
      </div>

      {/* ── SPLIT HEADLINE & SUBTITLE ───────────────────────────────── */}
      <SplitHeadline />

      {/* ── BOTTOM-LEFT EDITORIAL ROUTES NAVIGATION ─────────────────── */}
      <BottomLeftRoutes active="about" />

      {/* ── FLOATING HERO CARD (Bottom Right — Clean & Simple) ──────── */}
      <div
        className="animate-slide-up"
        onWheel={handleWheel}
        style={{
          position: 'absolute',
          bottom: 58,
          right: 44,
          zIndex: 25,
          width: 380,
          backgroundColor: '#F2EBE4',
          borderRadius: 24,
          padding: '14px 16px',
          display: 'flex',
          gap: 15,
          alignItems: 'center',
          boxShadow: '0 20px 60px rgba(0,0,0,0.28), 0 4px 16px rgba(0,0,0,0.08)',
          transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.3s ease',
        }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = 'translateY(-4px)';
          e.currentTarget.style.boxShadow = '0 26px 68px rgba(0,0,0,0.34)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = 'translateY(0)';
          e.currentTarget.style.boxShadow = '0 20px 60px rgba(0,0,0,0.28), 0 4px 16px rgba(0,0,0,0.08)';
        }}
      >
        {/* Card Left: Curated Retreat Image Thumbnail */}
        <div
          style={{
            flexShrink: 0,
            width: 135,
            height: 145,
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: '#E5DCD3',
          }}
        >
          <img
            key={card.image}
            src={card.image}
            alt={card.title}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
              transition: 'transform 0.4s ease',
            }}
            draggable={false}
            onMouseEnter={e => (e.currentTarget.style.transform = 'scale(1.06)')}
            onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
          />
        </div>

        {/* Card Right: Title, Description, and Pill Button */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4
            style={{
              fontSize: '0.95rem',
              fontWeight: 600,
              color: '#0D141B',
              margin: '0 0 6px',
              letterSpacing: '-0.02em',
            }}
          >
            {card.title}
          </h4>
          <p
            style={{
              fontSize: '0.72rem',
              color: '#555555',
              lineHeight: 1.55,
              margin: '0 0 14px',
            }}
          >
            {card.desc}
          </p>
          <button
            onClick={() => navigate(card.actionPath)}
            style={{
              backgroundColor: '#0D141B',
              color: '#FFFFFF',
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '9px 22px',
              borderRadius: 9999,
              border: 'none',
              fontFamily: 'inherit',
              cursor: 'pointer',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
              boxShadow: '0 4px 12px rgba(13,20,27,0.22)',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.transform = 'scale(1.04) translateY(-1px)';
              e.currentTarget.style.boxShadow = '0 8px 20px rgba(13,20,27,0.36)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.transform = 'scale(1) translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 12px rgba(13,20,27,0.22)';
            }}
          >
            {card.btnLabel}
          </button>
        </div>
      </div>

      {/* ── PAGINATION DOTS (Below the Floating Card — Clean & Simple) ─ */}
      <div
        onWheel={handleWheel}
        style={{
          position: 'absolute',
          bottom: 24,
          right: 200,
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: 7,
        }}
      >
        {HERO_CARDS.map((_, i) => {
          const isActive = i === activeCardIdx;
          return (
            <button
              key={i}
              onClick={() => setActiveCardIdx(i)}
              aria-label={`Go to slide ${i + 1}`}
              title={HERO_CARDS[i].title}
              style={{
                width: isActive ? 18 : 6,
                height: 6,
                borderRadius: 9999,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                backgroundColor: isActive ? '#FFFFFF' : 'rgba(255,255,255,0.4)',
                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                outline: 'none',
              }}
            />
          );
        })}
      </div>

    </div>
  );
}
