import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { User, Sliders, Compass, Sparkles, LogOut, Home, Inbox, Users, BarChart3, LayoutDashboard, Settings, Bookmark, Globe } from 'lucide-react';
import { getSavedTours } from '../services/savedService';
import SignOutModal from './SignOutModal';
export { default as AppLogo, AppLogoIcon } from './AppLogo';

const popoverItemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '9px 12px',
  borderRadius: 10,
  border: 'none',
  backgroundColor: 'transparent',
  color: '#0D141B',
  fontSize: '0.82rem',
  fontWeight: 500,
  cursor: 'pointer',
  textAlign: 'left',
  fontFamily: 'inherit',
  transition: 'background-color 0.16s ease, transform 0.16s ease',
};

/**
 * Geometric Brand Emblem matching the exact reference icon.
 * Features a top circular crown and lower tapered facet body with an inner notch.
 */
export function BrandEmblem({ dark = false, size = 30 }) {
  const mainColor = dark ? '#FFFFFF' : '#0D141B';
  const notchColor = dark ? '#0D141B' : '#F2EBE4';

  return (
    <svg
      width={Math.round(size * 0.72)}
      height={size}
      viewBox="0 0 24 34"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* Upper sphere / circle */}
      <circle cx="12" cy="7.5" r="4.8" fill={mainColor} />
      
      {/* Lower teardrop body with inverted triangular notch */}
      <path
        d="M 4 16 C 4 16 12 31 12 31 C 12 31 20 16 20 16 L 15.5 16 L 12 20.8 L 8.5 16 Z"
        fill={mainColor}
      />
      <polygon
        points="8.5,16 12,20.8 15.5,16"
        fill={notchColor}
      />
    </svg>
  );
}

/**
 * FAQ Modal opened from bottom-left navigation.
 */
export function FaqModal({ onClose }) {
  const faqs = [
    {
      q: 'How does trip planning work in VoyageIQ?',
      a: 'Tell VoyageIQ where you want to go, your budget, and how fast you like to travel. It pulls real places and local ratings to build a day-by-day plan you can edit.',
    },
    {
      q: 'Where do destination recommendations come from?',
      a: 'Picks combine real Google Places ratings, trip plans shared by other travelers with similar tastes, and community reviews from people who actually went.',
    },
    {
      q: 'Can trip organizers manage client bookings too?',
      a: 'Yes. Travel organizers have their own workspace to manage client trips, update day-by-day itineraries, and put together clear price quotes.',
    },
    {
      q: 'How do I review or edit my review for a trip?',
      a: 'Open any destination on the Destinations page or go to "My Trips", pick a trip, and tap "Write a review" or "Edit your review" anytime.',
    },
  ];

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 10000,
        backgroundColor: 'rgba(14,19,24,0.65)', backdropFilter: 'blur(10px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24, animation: 'pageEnter 0.3s ease forwards',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%', maxWidth: 540,
          backgroundColor: '#F3EDE6', borderRadius: 24,
          padding: 32, boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
          fontFamily: "'Inter', system-ui, sans-serif",
          position: 'relative',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BrandEmblem dark={false} size={24} />
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0E1318', margin: 0 }}>
              Frequently Asked Questions
            </h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', fontSize: '1.2rem',
              color: '#0E1318', cursor: 'pointer', padding: 4, lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {faqs.map((f, i) => (
            <div key={i} style={{ borderBottom: i < faqs.length - 1 ? '1px solid rgba(14,19,24,0.08)' : 'none', paddingBottom: 14 }}>
              <p style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0E1318', margin: '0 0 6px' }}>
                {f.q}
              </p>
              <p style={{ fontSize: '0.8rem', color: '#555555', lineHeight: 1.6, margin: 0 }}>
                {f.a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Editorial Bottom-Left Navigation matching reference design.
 * Renders vertical routes without bullet points. Active route has `/ ` prefix.
 */
export function BottomLeftRoutes({
  active = 'about',
  dark = false,
  inline = false,
  collapsed = false,
  style = {},
}) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [faqOpen, setFaqOpen] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const containerRef = useRef(null);

  const routes = [
    { id: 'about', label: 'About', path: '/' },
    { id: 'destinations', label: 'Destinations', path: '/destinations' },
    { id: 'planner', label: 'Planner', path: '/planner' },
    { id: 'trips', label: 'My Trips', path: '/trips' },
    { id: 'faq', label: 'FAQ', action: 'faq' },
    { id: 'account', label: 'Account', path: isAuthenticated ? '/profile' : '/login' },
  ];

  const currentRoute = routes.find(r => r.id === active) || routes[0];

  // Close popover when clicking outside
  useEffect(() => {
    if (!collapsed || !isOpen) return;
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [collapsed, isOpen]);

  // ── COLLAPSED MODE: Compact interactive route pill ──────────────────────
  if (collapsed) {
    const isHighlighted = isHovered || isOpen;
    return (
      <div
        ref={containerRef}
        style={{
          position: 'relative',
          display: 'inline-block',
          fontFamily: "'Inter', system-ui, sans-serif",
          userSelect: 'none',
          ...style,
        }}
      >
        {/* Collapsed Pill Button */}
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          aria-expanded={isOpen}
          aria-label="Toggle navigation routes"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: isHighlighted ? '#0D141B' : 'rgba(13, 20, 27, 0.06)',
            color: isHighlighted ? '#FFFFFF' : '#0D141B',
            border: isHighlighted ? '1px solid #0D141B' : '1px solid rgba(13, 20, 27, 0.12)',
            borderRadius: 9999,
            padding: '6px 14px 6px 16px',
            fontSize: '0.8rem',
            fontWeight: 600,
            letterSpacing: '0.005em',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            boxShadow: isHighlighted
              ? '0 6px 18px rgba(13, 20, 27, 0.22)'
              : '0 2px 6px rgba(0, 0, 0, 0.04)',
            outline: 'none',
          }}
        >
          <span>/ {currentRoute.label}</span>
          {/* Animated SVG Chevron */}
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              transition: 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), color 0.25s ease',
              transform: isOpen
                ? 'rotate(180deg)'
                : isHovered
                ? 'translateY(1.5px)'
                : 'rotate(0deg)',
              color: isHighlighted ? '#FFFFFF' : 'rgba(13, 20, 27, 0.6)',
              transformOrigin: 'center',
            }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {/* Expanded Popover Menu (opens upwards above the pill) */}
        {isOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 8px)',
              left: 0,
              minWidth: 160,
              backgroundColor: 'rgba(242, 235, 228, 0.96)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid rgba(13, 20, 27, 0.12)',
              borderRadius: 16,
              padding: '6px',
              boxShadow: '0 16px 40px rgba(13, 20, 27, 0.18), 0 4px 12px rgba(0, 0, 0, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              zIndex: 100,
              animation: 'popoverUpIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards',
              willChange: 'transform, opacity',
            }}
          >
            {routes.map(r => {
              const isActive = active === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    if (r.action === 'faq') {
                      setFaqOpen(true);
                    } else if (r.path) {
                      navigate(r.path);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: isActive ? 'rgba(13, 20, 27, 0.08)' : 'transparent',
                    color: '#0D141B',
                    fontSize: '0.8rem',
                    fontWeight: isActive ? 600 : 400,
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    transition: 'background-color 0.18s ease, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), color 0.18s ease',
                  }}
                  onMouseEnter={e => {
                    if (!isActive) e.currentTarget.style.backgroundColor = 'rgba(13, 20, 27, 0.05)';
                    e.currentTarget.style.transform = 'translateX(4px)';
                  }}
                  onMouseLeave={e => {
                    if (!isActive) e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.transform = 'translateX(0)';
                  }}
                >
                  {isActive ? `/ ${r.label}` : r.label}
                </button>
              );
            })}
          </div>
        )}

        {faqOpen && <FaqModal onClose={() => setFaqOpen(false)} />}
      </div>
    );
  }

  // ── UNCOLLAPSED MODE (default for HomePage): Vertical stack ─────────────
  return (
    <>
      <nav
        style={{
          position: inline ? 'relative' : 'absolute',
          bottom: inline ? 'auto' : 38,
          left: inline ? 'auto' : 44,
          zIndex: 30,
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          fontFamily: "'Inter', system-ui, sans-serif",
          userSelect: 'none',
          ...style,
        }}
      >
        {routes.map(r => {
          const isActive = active === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                if (r.action === 'faq') {
                  setFaqOpen(true);
                } else if (r.path) {
                  navigate(r.path);
                }
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                textAlign: 'left',
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: '0.8125rem',
                fontWeight: isActive ? 600 : 400,
                color: dark ? '#FFFFFF' : '#0D141B',
                opacity: isActive ? 1 : 0.65,
                lineHeight: 1.25,
                letterSpacing: '0.005em',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                display: 'inline-flex',
                alignItems: 'center',
                outline: 'none',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.opacity = '1';
                e.currentTarget.style.transform = 'translateX(4px)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.opacity = isActive ? '1' : '0.65';
                e.currentTarget.style.transform = 'translateX(0)';
              }}
            >
              {isActive ? `/ ${r.label}` : r.label}
            </button>
          );
        })}
      </nav>

      {faqOpen && <FaqModal onClose={() => setFaqOpen(false)} />}
    </>
  );
}

/**
 * VoyageIQ Logo & Interactive User Profile Hub.
 * Shows the exact BrandEmblem and interactive account flyout when clicked.
 * `dark` = dark background (used on CommandMenu / right panels)
 */
export function Logo({ dark = false, showName = false, size = 30 }) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const containerRef = useRef(null);

  const [savedCount, setSavedCount] = useState(() => {
    try {
      return getSavedTours().length;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    function onSavedChanged(e) {
      if (typeof e.detail?.count === 'number') {
        setSavedCount(e.detail.count);
      }
    }
    window.addEventListener('voyageiq:saved-changed', onSavedChanged);
    return () => window.removeEventListener('voyageiq:saved-changed', onSavedChanged);
  }, []);

  const textColor = dark ? '#ffffff' : '#0D141B';

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const initial = (user?.name || user?.email || 'V')[0].toUpperCase();

  function handleNavigate(path) {
    setMenuOpen(false);
    navigate(path);
  }

  function handleRequestLogout() {
    setMenuOpen(false);
    setShowSignOutModal(true);
  }

  function handleConfirmLogout() {
    setShowSignOutModal(false);
    logout();
    navigate('/');
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, zIndex: 100 }}>
      {/* Interactive Profile & Account Avatar Button */}
      <button
        type="button"
        onClick={() => setMenuOpen(prev => !prev)}
        aria-label="Toggle profile and account menu"
        title={isAuthenticated ? `${user?.name || 'User'} (Click for profile menu)` : 'VoyageIQ (Click for account menu)'}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          outline: 'none',
          position: 'relative',
          transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.08)'}
        onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
      >
        <BrandEmblem dark={dark} size={size} />

        {/* Online / Active Indicator Dot */}
        {isAuthenticated && (
          <span style={{
            position: 'absolute', bottom: -2, right: -4,
            width: 8, height: 8, borderRadius: '50%',
            backgroundColor: '#10B981',
            border: `2px solid ${dark ? '#0E1318' : '#F3ECE5'}`,
            boxShadow: '0 0 4px #10B981',
          }} />
        )}
      </button>

      {/* Brand Wordmark (optional, hidden by default to match reference) */}
      {showName && (
        <Link
          to="/"
          style={{
            textDecoration: 'none',
            fontSize: '1.05rem',
            fontWeight: 600,
            letterSpacing: '-0.03em',
            color: textColor,
            transition: 'opacity 0.2s ease',
          }}
          onMouseEnter={e => e.currentTarget.style.opacity = '0.75'}
          onMouseLeave={e => e.currentTarget.style.opacity = '1'}
        >
          VoyageIQ
        </Link>
      )}

      {/* ── INTERACTIVE PROFILE & ACCOUNT FLYOUT MENU ────────────────── */}
      {menuOpen && (
        <div
          className="animate-popover"
          style={{
            position: 'absolute',
            top: 48,
            left: 0,
            width: 260,
            backgroundColor: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderRadius: 18,
            boxShadow: '0 20px 48px rgba(13,20,27,0.22), 0 0 0 1px rgba(13,20,27,0.08)',
            padding: '14px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            zIndex: 1000,
            fontFamily: "'Inter', system-ui, sans-serif",
          }}
        >
          {isAuthenticated ? (
            <>
              {/* User header banner */}
              <div style={{
                padding: '8px 10px 12px',
                borderBottom: '1px solid rgba(13,20,27,0.08)',
                marginBottom: 4,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                  <div style={{
                    width: 34, height: 34, borderRadius: '50%',
                    backgroundColor: '#0D141B', color: '#F2EBE4',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 700, fontSize: '0.88rem', flexShrink: 0,
                  }}>
                    {initial}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p style={{ margin: 0, fontSize: '0.88rem', fontWeight: 600, color: '#0D141B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {user?.name || 'Traveler'}
                    </p>
                    <p style={{ margin: 0, fontSize: '0.72rem', color: '#6b7280', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {user?.email}
                    </p>
                  </div>
                </div>
                <div style={{ marginTop: 6 }}>
                  <span style={{
                    display: 'inline-block', fontSize: '0.68rem', fontWeight: 600,
                    backgroundColor: user?.role === 'organizer' ? 'rgba(196,161,91,0.15)' : 'rgba(16,185,129,0.12)',
                    color: user?.role === 'organizer' ? '#C4A15B' : '#059669',
                    border: user?.role === 'organizer' ? '1px solid rgba(196,161,91,0.35)' : 'none',
                    padding: '2px 8px', borderRadius: 9999,
                  }}>
                    {user?.role === 'organizer' ? 'Travel Concierge' : 'Traveler'}
                  </span>
                </div>
              </div>

              {/* Menu items */}
              {user?.role === 'organizer' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate('/organizer')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <LayoutDashboard size={15} color="#C4A15B" />
                    <span style={{ fontWeight: 600 }}>Concierge Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/organizer/trips')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Compass size={15} color="#0D141B" />
                    <span>Curated Journeys</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/organizer/clients')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Users size={15} color="#0D141B" />
                    <span>Traveler Clients</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/organizer/intel')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Sparkles size={15} color="#C4A15B" />
                    <span>AI Planner & Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/organizer/settings')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Settings size={15} color="#0D141B" />
                    <span>Studio Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/profile')}
                    style={popoverItemStyle}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <User size={15} color="#0D141B" />
                    <span>Concierge Profile</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate('/profile')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: location.pathname === '/profile' ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: location.pathname === '/profile' ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = location.pathname === '/profile' ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <User size={15} color="#0D141B" />
                    <span>My Profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/trips')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: (location.pathname.startsWith('/trips') || location.pathname.startsWith('/trip')) ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: (location.pathname.startsWith('/trips') || location.pathname.startsWith('/trip')) ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = (location.pathname.startsWith('/trips') || location.pathname.startsWith('/trip')) ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Compass size={15} color="#0D141B" />
                    <span>My Trips</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/destinations?tab=saved')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: (location.pathname === '/destinations' && location.search.includes('tab=saved')) ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: (location.pathname === '/destinations' && location.search.includes('tab=saved')) ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = (location.pathname === '/destinations' && location.search.includes('tab=saved')) ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Bookmark size={15} color="#0D141B" />
                    <span style={{ flex: 1 }}>Saved Curations</span>
                    {savedCount > 0 && (
                      <span style={{
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        backgroundColor: 'rgba(13,20,27,0.08)',
                        color: '#0D141B',
                        padding: '1px 6px',
                        borderRadius: 9999,
                      }}>
                        {savedCount}
                      </span>
                    )}
                  </button>

                  <div style={{ height: 1, backgroundColor: 'rgba(13,20,27,0.06)', margin: '4px 6px' }} />

                  <button
                    type="button"
                    onClick={() => handleNavigate('/planner')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: location.pathname === '/planner' ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: location.pathname === '/planner' ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = location.pathname === '/planner' ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Sparkles size={15} color="#C4A15B" />
                    <span>AI Travel Architect</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/destinations')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: (location.pathname === '/destinations' && !location.search.includes('tab=saved')) ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: (location.pathname === '/destinations' && !location.search.includes('tab=saved')) ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = (location.pathname === '/destinations' && !location.search.includes('tab=saved')) ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Globe size={15} color="#0D141B" />
                    <span>Explore Destinations</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('/')}
                    style={{
                      ...popoverItemStyle,
                      backgroundColor: location.pathname === '/' ? 'rgba(13,20,27,0.06)' : 'transparent',
                      fontWeight: location.pathname === '/' ? 600 : 500,
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                      e.currentTarget.style.transform = 'translateX(4px)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.backgroundColor = location.pathname === '/' ? 'rgba(13,20,27,0.06)' : 'transparent';
                      e.currentTarget.style.transform = 'translateX(0)';
                    }}
                  >
                    <Home size={15} color="#0D141B" />
                    <span>Home</span>
                  </button>
                </>
              )}

              {/* Sign out */}
              <div style={{ borderTop: '1px solid rgba(13,20,27,0.08)', marginTop: 4, paddingTop: 4 }}>
                <button
                  type="button"
                  onClick={handleRequestLogout}
                  style={{
                    ...popoverItemStyle,
                    color: '#dc2626',
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.08)';
                    e.currentTarget.style.color = '#b91c1c';
                    e.currentTarget.style.transform = 'translateX(4px)';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = '#dc2626';
                    e.currentTarget.style.transform = 'translateX(0)';
                  }}
                >
                  <LogOut size={15} color="currentColor" />
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <div style={{ padding: 8 }}>
              <p style={{ margin: '0 0 10px', fontSize: '0.82rem', fontWeight: 600, color: '#0D141B' }}>
                Welcome to VoyageIQ
              </p>
              <button
                type="button"
                onClick={() => handleNavigate('/')}
                style={{
                  width: '100%', backgroundColor: 'transparent', color: '#0D141B',
                  border: '1px solid rgba(13,20,27,0.15)', borderRadius: 10, padding: '8px 0',
                  fontSize: '0.8rem', fontWeight: 500, cursor: 'pointer',
                  marginBottom: 6,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => e.currentTarget.style.borderColor = '#0D141B'}
                onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(13,20,27,0.15)'}
              >
                <Home size={14} color="#0D141B" />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('/login')}
                style={{
                  width: '100%', backgroundColor: '#0D141B', color: '#F2EBE4',
                  border: 'none', borderRadius: 10, padding: '10px 0',
                  fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer',
                  marginBottom: 6,
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}
              >
                Sign In / Register
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('/destinations')}
                style={{
                  width: '100%', backgroundColor: 'transparent', color: '#0D141B',
                  border: '1px solid rgba(13,20,27,0.15)', borderRadius: 10, padding: '8px 0',
                  fontSize: '0.8rem', fontWeight: 500, cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => e.currentTarget.style.borderColor = '#0D141B'}
                onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(13,20,27,0.15)'}
              >
                Explore Destinations
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sign Out Confirmation Modal */}
      <SignOutModal
        isOpen={showSignOutModal}
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowSignOutModal(false)}
        role={user?.role || 'traveler'}
        userName={user?.name || user?.email || ''}
      />
    </div>
  );
}

/**
 * Hamburger icon (≡) – calls onOpen on click.
 * `light` = white bars (for dark/image backgrounds)
 */
export function Hamburger({ onOpen, light = true }) {
  const barColor = light ? 'rgba(255,255,255,0.9)' : '#0D141B';
  return (
    <button
      onClick={onOpen}
      aria-label="Open navigation menu"
      style={{
        background: 'none', border: 'none', cursor: 'pointer',
        display: 'flex', flexDirection: 'column', gap: 5, padding: 4,
      }}
    >
      {[0, 1, 2].map(i => (
        <span key={i} style={{
          display: 'block', width: 22, height: 1.5,
          backgroundColor: barColor, borderRadius: 2,
          transition: 'opacity 0.2s',
        }} />
      ))}
    </button>
  );
}

/**
 * Pill badge chip
 */
export function Chip({ children, color = '#0D141B', bg = 'rgba(13,20,27,0.07)' }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center',
      padding: '3px 10px', borderRadius: 9999,
      backgroundColor: bg, color,
      fontSize: '0.7rem', fontWeight: 500, letterSpacing: '0.03em',
    }}>
      {children}
    </span>
  );
}

/**
 * Status dot badge
 */
export function StatusBadge({ status, labels }) {
  const info = labels[status] || { label: status, color: '#6b7280' };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 9999,
      backgroundColor: info.color + '18',
      fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.04em',
      color: info.color,
    }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: info.color, display: 'block' }} />
      {info.label}
    </span>
  );
}

/**
 * PageShell — shared header + content wrapper.
 * Keeps consistent nav across all traveler pages.
 */
export function PageShell({ children, onMenuOpen, navItems = [], light = false, style = {} }) {
  return (
    <div style={{
      position: 'relative', width: '100vw', height: '100vh',
      overflow: 'hidden', fontFamily: "'Inter', system-ui, sans-serif",
      userSelect: 'none', ...style,
    }}>
      {children}
    </div>
  );
}

/**
 * Loading spinner
 */
export function Spinner({ size = 32, color = '#0D141B' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      style={{ animation: 'spin 0.9s linear infinite' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2" strokeOpacity="0.18" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * EmptyState — friendly empty message
 */
export function EmptyState({ icon = null, title, subtitle, action }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '60px 32px', textAlign: 'center',
      gap: 12,
    }}>
      {icon ? (
        <div>{icon}</div>
      ) : (
        <Compass size={36} color="#0D141B" style={{ opacity: 0.35 }} />
      )}
      <p style={{ fontSize: '1rem', fontWeight: 600, color: '#0D141B', margin: 0 }}>{title}</p>
      {subtitle && <p style={{ fontSize: '0.825rem', color: '#6b7280', maxWidth: 320, lineHeight: 1.6 }}>{subtitle}</p>}
      {action}
    </div>
  );
}

/**
 * ErrorBanner — inline error display
 */
export function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div style={{
      padding: '12px 16px', borderRadius: 10, backgroundColor: '#fef2f2',
      border: '1px solid #fecaca', color: '#dc2626',
      fontSize: '0.825rem', lineHeight: 1.5,
    }}>
      {message}
    </div>
  );
}

/**
 * PrimaryButton
 */
export function PrimaryButton({ children, onClick, disabled, style = {}, type = 'button' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        backgroundColor: disabled ? '#d1d5db' : '#0D141B',
        color: disabled ? '#9ca3af' : '#F2EBE4',
        border: 'none', borderRadius: 9999,
        padding: '13px 28px',
        fontSize: '0.875rem', fontWeight: 600,
        letterSpacing: '0.02em',
        fontFamily: "'Inter', system-ui, sans-serif",
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'opacity 0.2s',
        ...style,
      }}
      onMouseEnter={e => { if (!disabled) e.currentTarget.style.opacity = '0.85'; }}
      onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
    >
      {children}
    </button>
  );
}

/**
 * OutlineButton
 */
export function OutlineButton({ children, onClick, style = {} }) {
  return (
    <button
      onClick={onClick}
      style={{
        backgroundColor: 'transparent',
        color: '#0D141B',
        border: '1.5px solid rgba(13,20,27,0.25)',
        borderRadius: 9999,
        padding: '11px 24px',
        fontSize: '0.875rem', fontWeight: 500,
        fontFamily: "'Inter', system-ui, sans-serif",
        cursor: 'pointer',
        transition: 'border-color 0.2s, opacity 0.2s',
        ...style,
      }}
      onMouseEnter={e => e.currentTarget.style.borderColor = '#0D141B'}
      onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(13,20,27,0.25)'}
    >
      {children}
    </button>
  );
}
