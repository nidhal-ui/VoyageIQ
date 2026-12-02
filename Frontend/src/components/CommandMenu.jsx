import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { User, Mail, Phone } from 'lucide-react';
import { BrandEmblem } from './NavElements';
import { useAuth } from '../context/AuthContext';
import { getSavedTours } from '../services/savedService';

/* ── Reference 4-Card Flanking Images (from Image 4) ─────────────────── */
const LEFT_IMAGES = [
  {
    title: 'Bagan Temples',
    src: 'https://images.unsplash.com/photo-1544644181-1484b3fdfc62?q=80&w=600&auto=format&fit=crop',
    alt: 'Ancient Bagan temples in morning mist',
    path: '/destinations',
  },
  {
    title: 'Emerald Valley',
    src: 'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=600&auto=format&fit=crop',
    alt: 'Canoeing down emerald pine river',
    path: '/destinations',
  },
];

const RIGHT_IMAGES = [
  {
    title: 'Cappadocia Sunrise',
    src: 'https://images.unsplash.com/photo-1586348943529-beaae6c28db9?q=80&w=600&auto=format&fit=crop',
    alt: 'Hot air balloons rising over Cappadocia',
    path: '/destinations',
  },
  {
    title: 'Cliff Waterfall Pool',
    src: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=600&auto=format&fit=crop',
    alt: 'Swimmers in natural mountain infinity pool',
    path: '/destinations',
  },
];

const MENU_ITEMS = [
  { id: 'trips', label: 'My trips', path: '/trips', requiresAuth: true },
  { id: 'saved', label: 'Saved (4)', path: '/destinations?tab=saved' },
  { id: 'booking', label: 'Booking', path: '/planner' },
  { id: 'popular', label: 'Popular', path: '/destinations' },
  { id: 'news', label: 'News', action: 'news' },
  { id: 'contact', label: 'Contact', action: 'contact' },
  { id: 'account', label: 'Account', path: '/profile', requiresAuth: true },
];

const CURATOR_MENU_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', path: '/organizer' },
  { id: 'curations', label: 'Active Curations', path: '/organizer/trips' },
  { id: 'clients', label: 'Traveler Clients', path: '/organizer/clients' },
  { id: 'intel', label: 'AI Planner & Studio', path: '/organizer/intel' },
  { id: 'settings', label: 'Studio Settings', path: '/organizer/settings' },
  { id: 'account', label: 'Concierge Profile', path: '/profile' },
];

const CURATOR_LEFT_IMAGES = [
  {
    title: 'Swiss Alps',
    src: 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=600&auto=format&fit=crop',
    alt: 'Swiss Alps mountain peaks',
    path: '/organizer/intel?dest=Switzerland',
  },
  {
    title: 'Lofoten Fjords',
    src: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?q=80&w=600&auto=format&fit=crop',
    alt: 'Lofoten Islands coastal fjord',
    path: '/organizer/intel?dest=Lofoten',
  },
];

const CURATOR_RIGHT_IMAGES = [
  {
    title: 'Amalfi Coast',
    src: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=600&auto=format&fit=crop',
    alt: 'Amalfi Coast cliffs and turquoise sea',
    path: '/organizer/intel?dest=Amalfi',
  },
  {
    title: 'Serengeti Plains',
    src: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=600&auto=format&fit=crop',
    alt: 'Serengeti safari landscape at sunrise',
    path: '/organizer/intel?dest=Serengeti',
  },
];

export default function CommandMenu({ isOpen, onClose }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();
  const [contactOpen, setContactOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState(null);
  const [savedCount, setSavedCount] = useState(() => getSavedTours().length);

  useEffect(() => {
    function onSavedChanged(e) {
      if (typeof e.detail?.count === 'number') {
        setSavedCount(e.detail.count);
      } else {
        setSavedCount(getSavedTours().length);
      }
    }
    window.addEventListener('voyageiq:saved-changed', onSavedChanged);
    return () => window.removeEventListener('voyageiq:saved-changed', onSavedChanged);
  }, []);

  const isOrganizer = user?.role === 'organizer';
  const dynamicTravelerMenuItems = useMemo(() => {
    return MENU_ITEMS.map((item) => {
      if (item.id === 'saved') {
        return { ...item, label: `Saved (${savedCount})` };
      }
      return item;
    });
  }, [savedCount]);

  const displayedMenuItems = isOrganizer ? CURATOR_MENU_ITEMS : dynamicTravelerMenuItems;
  const displayedLeftImages = isOrganizer ? CURATOR_LEFT_IMAGES : LEFT_IMAGES;
  const displayedRightImages = isOrganizer ? CURATOR_RIGHT_IMAGES : RIGHT_IMAGES;

  /* Automatically compute active item based on current page route */
  const currentRouteId = useMemo(() => {
    const path = location.pathname;
    const search = location.search;
    if (isOrganizer) {
      if (path.startsWith('/organizer/trips') || path.startsWith('/organizer/trip')) return 'curations';
      if (path.startsWith('/organizer/clients') || path.startsWith('/organizer/client')) return 'clients';
      if (path.startsWith('/organizer/intel')) return 'intel';
      if (path.startsWith('/organizer/settings')) return 'settings';
      if (path.startsWith('/profile')) return 'account';
      return 'dashboard';
    }
    if (search.includes('tab=saved')) return 'saved';
    if (path.startsWith('/trips') || path.startsWith('/trip')) return 'trips';
    if (path.startsWith('/planner')) return 'booking';
    if (path.startsWith('/destinations') || path.startsWith('/destination')) return 'popular';
    if (path.startsWith('/profile') || path.startsWith('/login') || path.startsWith('/preferences') || path.startsWith('/onboarding')) return 'account';
    return 'popular';
  }, [location.pathname, location.search, isOrganizer]);

  const activeId = hoveredId || currentRouteId;

  /* Lock body scroll cleanly while open */
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  /* Cleanly close when route changes */
  useEffect(() => {
    if (isOpen) {
      onClose();
    }
  }, [location.pathname, location.search]);

  /* Escape key closes cleanly */
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  /* Prevent any ghost overlays when closed */
  if (!isOpen) return null;

  function handleNav(href) {
    onClose();
    if (href) {
      navigate(href);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: '#969696',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(8px, 2.2vw, 24px)',
        boxSizing: 'border-box',
        animation: 'menuOverlayFadeIn 0.24s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      }}
      onClick={onClose}
    >
      {/* ── INNER OBSIDIAN WINDOW CONTAINER ─────────────────────────── */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          maxWidth: 1600,
          maxHeight: 960,
          borderRadius: 28,
          overflow: 'hidden',
          backgroundColor: '#0D141B',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 32px 84px rgba(0,0,0,0.5)',
          fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
          userSelect: 'none',
          animation: 'menuContainerPopIn 0.32s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── TOP BAR ───────────────────────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '36px 44px 0',
            flexShrink: 0,
            zIndex: 20,
          }}
        >
          {/* White Brand Emblem (Home Button) */}
          <button
            type="button"
            onClick={() => handleNav(isOrganizer ? '/organizer' : '/')}
            aria-label="Navigate to Home"
            title={isOrganizer ? "Return to Curator Hub" : "Return to Home"}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 4,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              outline: 'none',
              transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.08)'}
            onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
          >
            <BrandEmblem dark={true} size={28} />
          </button>

          {/* Top-Right Action Hub: Profile + Close Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {/* Quick Profile / Account Button */}
            <button
              type="button"
              onClick={() => handleNav(isAuthenticated ? '/profile' : '/login')}
              aria-label="Profile"
              title={isAuthenticated ? `Profile (${user?.name || 'User'})` : 'Sign In / Account'}
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: '50%',
                width: 36,
                height: 36,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#FFFFFF',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                outline: 'none',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.2)';
                e.currentTarget.style.transform = 'scale(1.08)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.08)';
                e.currentTarget.style.transform = 'scale(1)';
              }}
            >
              <User size={18} color="#FFFFFF" />
            </button>

            {/* Minimalist ✕ Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'rgba(255,255,255,0.85)',
                fontSize: '1.4rem',
                lineHeight: 1,
                padding: 6,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
                outline: 'none',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#FFFFFF';
                e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)';
                e.currentTarget.style.transform = 'scale(1.1) rotate(90deg)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'rgba(255,255,255,0.85)';
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.transform = 'scale(1) rotate(0deg)';
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* ── MAIN CONTENT: 3-COLUMN REFERENCE LAYOUT ─────────────────── */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 44px',
            position: 'relative',
          }}
        >
          {/* LEFT COLUMN: 2 FLANKING IMAGE CARDS */}
          <div
            style={{
              display: 'flex',
              gap: 16,
              alignItems: 'center',
              flex: 1,
              justifyContent: 'flex-start',
              paddingLeft: 'clamp(0px, 3vw, 40px)',
            }}
          >
            {displayedLeftImages.map((img, i) => (
              <div
                key={i}
                onClick={() => handleNav(img.path)}
                style={{
                  width: 'clamp(120px, 11vw, 155px)',
                  height: 'clamp(160px, 16vw, 215px)',
                  borderRadius: 18,
                  overflow: 'hidden',
                  cursor: 'pointer',
                  boxShadow: '0 16px 40px rgba(0,0,0,0.6)',
                  flexShrink: 0,
                  animation: `flankLeftIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) ${0.08 + i * 0.07}s both`,
                  transition: 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.35s ease, filter 0.3s ease',
                  willChange: 'transform, box-shadow',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-8px) scale(1.03)';
                  e.currentTarget.style.boxShadow = '0 24px 50px rgba(0,0,0,0.85)';
                  e.currentTarget.style.filter = 'brightness(1.06)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0) scale(1)';
                  e.currentTarget.style.boxShadow = '0 16px 40px rgba(0,0,0,0.6)';
                  e.currentTarget.style.filter = 'brightness(1)';
                }}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  draggable={false}
                />
              </div>
            ))}
          </div>

          {/* CENTER COLUMN: DYNAMIC ANIMATED NAVIGATION STACK */}
          <nav
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              zIndex: 10,
              minWidth: 320,
            }}
            onMouseLeave={() => setHoveredId(null)}
          >
            {displayedMenuItems.map((item, index) => {
              const isSelected = activeId === item.id;
              return (
                <div
                  key={item.id}
                  style={{
                    animation: `menuItemStaggerIn 0.42s cubic-bezier(0.16, 1, 0.3, 1) ${index * 0.035}s both`,
                    display: 'flex',
                    justifyContent: 'center',
                    width: '100%',
                  }}
                >
                  <button
                    onClick={() => {
                      if (item.action === 'news') setNewsOpen(true);
                      else if (item.action === 'contact') setContactOpen(true);
                      else handleNav(item.requiresAuth && !isAuthenticated ? '/login' : item.path);
                    }}
                    onMouseEnter={() => setHoveredId(item.id)}
                    style={{
                      backgroundColor: isSelected ? '#FFFFFF' : 'transparent',
                      color: isSelected ? '#0D141B' : 'rgba(255,255,255,0.7)',
                      borderRadius: 14,
                      padding: '5px 30px',
                      fontSize: 'clamp(2rem, 3.6vw, 2.85rem)',
                      fontWeight: 600,
                      letterSpacing: '-0.035em',
                      lineHeight: 1.25,
                      border: 'none',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      margin: '1px 0',
                      boxShadow: isSelected
                        ? '0 12px 32px rgba(255,255,255,0.22), 0 2px 8px rgba(0,0,0,0.18)'
                        : 'none',
                      transform: isSelected ? 'scale3d(1.035, 1.035, 1)' : 'scale3d(1, 1, 1)',
                      transition: 'background-color 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), color 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.24s cubic-bezier(0.2, 0.8, 0.2, 1)',
                      outline: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      willChange: 'transform, background-color, color, box-shadow',
                      backfaceVisibility: 'hidden',
                      WebkitFontSmoothing: 'subpixel-antialiased',
                    }}
                  >
                    {item.label}
                  </button>
                </div>
              );
            })}
          </nav>

          {/* RIGHT COLUMN: 2 FLANKING IMAGE CARDS */}
          <div
            style={{
              display: 'flex',
              gap: 16,
              alignItems: 'center',
              flex: 1,
              justifyContent: 'flex-end',
              paddingRight: 'clamp(0px, 3vw, 40px)',
            }}
          >
            {displayedRightImages.map((img, i) => (
              <div
                key={i}
                onClick={() => handleNav(img.path)}
                style={{
                  width: 'clamp(120px, 11vw, 155px)',
                  height: 'clamp(160px, 16vw, 215px)',
                  borderRadius: 18,
                  overflow: 'hidden',
                  cursor: 'pointer',
                  boxShadow: '0 16px 40px rgba(0,0,0,0.6)',
                  flexShrink: 0,
                  animation: `flankRightIn 0.45s cubic-bezier(0.16, 1, 0.3, 1) ${0.08 + i * 0.07}s both`,
                  transition: 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.35s ease, filter 0.3s ease',
                  willChange: 'transform, box-shadow',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-8px) scale(1.03)';
                  e.currentTarget.style.boxShadow = '0 24px 50px rgba(0,0,0,0.85)';
                  e.currentTarget.style.filter = 'brightness(1.06)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0) scale(1)';
                  e.currentTarget.style.boxShadow = '0 16px 40px rgba(0,0,0,0.6)';
                  e.currentTarget.style.filter = 'brightness(1)';
                }}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  draggable={false}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── MODALS: CONTACT & NEWS ────────────────────────────────────── */}
      {contactOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10002,
            backgroundColor: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
          onClick={() => setContactOpen(false)}
        >
          <div
            style={{
              backgroundColor: '#F3ECE5',
              borderRadius: 24,
              padding: 32,
              maxWidth: 440,
              width: '100%',
              boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0E1318', margin: '0 0 10px' }}>
              Contact VoyageIQ Concierge
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#555', lineHeight: 1.6, margin: '0 0 18px' }}>
              Need personalized assistance or custom tour curation? Reach out directly to our travel specialists:
            </p>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 600, color: '#0E1318', margin: '0 0 8px' }}>
              <Mail size={15} color="#0E1318" /> concierge@voyageiq.com
            </p>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 600, color: '#0E1318', margin: '0 0 20px' }}>
              <Phone size={15} color="#0E1318" /> +1 (800) 555-VOYAGE
            </p>
            <button
              onClick={() => setContactOpen(false)}
              style={{
                width: '100%',
                backgroundColor: '#0E1318',
                color: '#FFFFFF',
                borderRadius: 12,
                padding: '10px 0',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {newsOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10002,
            backgroundColor: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
          onClick={() => setNewsOpen(false)}
        >
          <div
            style={{
              backgroundColor: '#F3ECE5',
              borderRadius: 24,
              padding: 32,
              maxWidth: 480,
              width: '100%',
              boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0E1318', margin: '0 0 10px' }}>
              VoyageIQ Journal & Updates
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#555', lineHeight: 1.6, margin: '0 0 14px' }}>
              • <strong>Tri-Source AI Released:</strong> Google Places live reviews and collaborative peer traveler signals now power all recommendations.
            </p>
            <p style={{ fontSize: '0.85rem', color: '#555', lineHeight: 1.6, margin: '0 0 18px' }}>
              • <strong>Scenic Review Loop:</strong> Review your journeys in our scenic panoramic window modal with verified pacing ratings.
            </p>
            <button
              onClick={() => setNewsOpen(false)}
              style={{
                width: '100%',
                backgroundColor: '#0E1318',
                color: '#FFFFFF',
                borderRadius: 12,
                padding: '10px 0',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const menuItemStyle = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: '#FFFFFF',
  fontSize: 'clamp(2.1rem, 3.8vw, 3rem)',
  fontWeight: 500,
  letterSpacing: '-0.035em',
  lineHeight: 1.25,
  fontFamily: 'inherit',
  padding: '2px 16px',
  transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s',
  outline: 'none',
  display: 'inline-block',
};

function hoverIn(e) {
  e.currentTarget.style.transform = 'scale(1.08)';
  e.currentTarget.style.opacity = '1';
}

function hoverOut(e) {
  e.currentTarget.style.transform = 'scale(1)';
  e.currentTarget.style.opacity = '0.9';
}
