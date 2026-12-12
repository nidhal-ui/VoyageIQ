/**
 * OrganizerLayout.jsx — Curator Studio Workspace Shell with Adaptive Light & Dark Themes.
 *
 * Provides the signature VoyageIQ luxury navigation, curator metrics, and theme switcher.
 */
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { BrandEmblem } from '../../components/NavElements';
import SignOutModal from '../../components/SignOutModal';
import { 
  LayoutDashboard, 
  Inbox, 
  Compass, 
  Users, 
  Sparkles, 
  BarChart3,
  LogOut,
  ChevronRight,
  Sun,
  Moon,
  User,
  Settings,
  ChevronUp,
  MoreVertical
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Dashboard',            display: '/ Dashboard',            href: '/organizer',           icon: LayoutDashboard, exact: true },
  { label: 'Active Curations',     display: '/ Active Curations',     href: '/organizer/trips',     icon: Compass },
  { label: 'Traveler Clients',     display: '/ Traveler Clients',     href: '/organizer/clients',   icon: Users },
  { label: 'AI Planner & Studio',  display: '/ AI Planner & Studio',  href: '/organizer/intel',     icon: Sparkles },
  { label: 'Settings',             display: '/ Settings',             href: '/organizer/settings',  icon: Settings },
];

export function OrgSidebar({ active }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const profileMenuRef = useRef(null);

  const fullPath = location.pathname + (location.search || '');
  const currentPath = active || fullPath;

  // Close profile popup when clicking outside or pressing Escape
  useEffect(() => {
    function handleClickOutside(e) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setIsProfileMenuOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setIsProfileMenuOpen(false);
    }
    if (isProfileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);

  return (
    <aside style={{
      width: 270, height: '100%', flexShrink: 0,
      backgroundColor: t.sidebarBg,
      borderRight: `1px solid ${t.sidebarBorder}`,
      display: 'flex', flexDirection: 'column',
      padding: '28px 0 20px',
      zIndex: 20,
      userSelect: 'none',
      boxShadow: isDark ? '4px 0 32px rgba(0,0,0,0.4)' : '2px 0 24px rgba(13,20,27,0.03)',
      transition: 'background-color 0.2s ease, border-color 0.2s ease',
    }}>
      {/* Brand Header */}
      <div style={{ padding: '0 24px 24px', borderBottom: `1px solid ${t.divider}` }}>
        <Link to="/organizer" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#0D141B',
            border: `1px solid ${isDark ? 'rgba(196,161,91,0.35)' : '#0D141B'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
          }}>
            <BrandEmblem dark={true} size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{
                fontSize: '0.92rem', fontWeight: 700, letterSpacing: '0.1em',
                textTransform: 'uppercase', color: t.text,
              }}>
                VoyageIQ
              </span>
            </div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              marginTop: 2, padding: '2px 7px', borderRadius: 4,
              backgroundColor: isDark ? 'rgba(196,161,91,0.14)' : 'rgba(196,161,91,0.18)',
              border: '1px solid rgba(196,161,91,0.35)',
            }}>
              <Sparkles size={9} color="#C4A15B" />
              <span style={{
                fontSize: '0.62rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025',
                letterSpacing: '0.08em', textTransform: 'uppercase',
              }}>
                Curator Studio
              </span>
            </div>
          </div>
        </Link>
      </div>

      {/* Specialist Workspace Tag */}
      <div style={{
        padding: '16px 22px 12px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <p style={{
          fontSize: '0.65rem', fontWeight: 600, color: t.textSubtle,
          letterSpacing: '0.12em', textTransform: 'uppercase', margin: 0,
        }}>
          Curator Workspace
        </p>
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: 5,
          fontSize: '0.64rem', fontWeight: 600, color: '#16a34a',
        }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#22c55e' }} />
          Online
        </span>
      </div>

      {/* Nav Items */}
      <nav style={{ flex: 1, padding: '0 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {NAV_ITEMS.map(item => {
          const Icon = item.icon;
          const isActive = item.exact 
            ? currentPath.split('?')[0] === item.href 
            : currentPath.split('?')[0].startsWith(item.href);

          return (
            <Link
              key={item.href}
              to={item.href}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 18px',
                borderRadius: 9999, // Pill style as in reference images
                textDecoration: 'none',
                color: isActive 
                  ? (isDark ? '#0D141B' : '#F2EBE4') 
                  : (isDark ? 'rgba(242,235,228,0.7)' : '#27272a'),
                fontSize: '0.82rem',
                fontWeight: isActive ? 600 : 500,
                letterSpacing: '0.01em',
                backgroundColor: isActive 
                  ? (isDark ? '#F2EBE4' : '#0D141B') 
                  : 'transparent',
                boxShadow: isActive ? (isDark ? '0 2px 10px rgba(255,255,255,0.1)' : '0 2px 12px rgba(13,20,27,0.25)') : 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              onMouseEnter={e => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(13, 20, 27, 0.05)';
                  e.currentTarget.style.color = t.text;
                }
              }}
              onMouseLeave={e => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.color = isDark ? 'rgba(242,235,228,0.7)' : '#27272a';
                }
              }}
            >
              <span style={{
                fontSize: '0.82rem', fontWeight: isActive ? 600 : 500,
                display: 'flex', alignItems: 'center', gap: 8
              }}>
                <span style={{ opacity: isActive ? 0.9 : 0.5, fontSize: '0.75rem' }}>/</span>
                <span>{item.label}</span>
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom Inspiration Tagline (from reference images) */}
      <div style={{ padding: '0 22px 14px' }}>
        <p style={{
          fontSize: '0.7rem',
          lineHeight: 1.45,
          color: isDark ? 'rgba(242,235,228,0.45)' : '#6b7280',
          margin: 0,
          fontStyle: 'normal'
        }}>
          Curating unique travel experiences tailored to the rhythm of the spirit.
        </p>
      </div>

      {/* Specialist Profile Card at Bottom (Interactive Popover Trigger) */}
      <div 
        ref={profileMenuRef}
        style={{
          padding: '14px 16px 0',
          borderTop: `1px solid ${t.divider}`,
          position: 'relative',
        }}
      >
        {/* Floating Profile & Account Options Window */}
        {isProfileMenuOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 10px)',
              left: 12,
              right: 12,
              backgroundColor: isDark ? '#141E28' : '#FFFFFF',
              border: `1px solid ${t.cardBorder}`,
              borderRadius: 18,
              boxShadow: isDark 
                ? '0 16px 44px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.08)' 
                : '0 16px 44px rgba(13,20,27,0.14), 0 0 0 1px rgba(13,20,27,0.04)',
              padding: '14px',
              zIndex: 100,
              userSelect: 'none',
              animation: 'menuContainerPopIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
            }}
          >
            {/* Header: Curator Identity */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 6px 12px', borderBottom: `1px solid ${t.divider}` }}>
              <div style={{
                width: 36, height: 36, borderRadius: '50%',
                backgroundColor: '#C4A15B', color: '#0D141B',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 700, fontSize: '0.86rem', flexShrink: 0
              }}>
                {(user?.name || 'OR').slice(0, 2).toUpperCase()}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.name || 'Travel Concierge'}
                </p>
                <p style={{ margin: 0, fontSize: '0.7rem', color: t.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user?.email || 'organizer@voyageiq.com'}
                </p>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4,
                  padding: '2px 6px', borderRadius: 4,
                  backgroundColor: isDark ? 'rgba(196,161,91,0.18)' : 'rgba(196,161,91,0.15)',
                  border: '1px solid rgba(196,161,91,0.3)',
                  fontSize: '0.62rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025'
                }}>
                  <Sparkles size={9} />
                  <span>Verified Concierge</span>
                </div>
              </div>
            </div>

            {/* Menu Action Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 0' }}>
              {/* Profile Option */}
              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  navigate('/profile');
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  width: '100%', padding: '9px 10px', borderRadius: 10,
                  border: 'none', backgroundColor: 'transparent',
                  cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(13,20,27,0.05)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <User size={15} color="#C4A15B" />
                <div style={{ textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: t.text }}>My Profile</span>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: t.textMuted }}>Credentials & agency info</span>
                </div>
              </button>

              {/* Settings Option */}
              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  navigate('/organizer/settings');
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  width: '100%', padding: '9px 10px', borderRadius: 10,
                  border: 'none', backgroundColor: 'transparent',
                  cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(13,20,27,0.05)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <Settings size={15} color={isDark ? '#FFFFFF' : '#0D141B'} />
                <div style={{ textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: t.text }}>Studio Settings</span>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: t.textMuted }}>Customization & presets</span>
                </div>
              </button>

              {/* Quick Theme Switch */}
              <button
                type="button"
                onClick={toggleTheme}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  width: '100%', padding: '9px 10px', borderRadius: 10,
                  border: 'none', backgroundColor: 'transparent',
                  cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(13,20,27,0.05)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                {isDark ? <Sun size={15} color="#C4A15B" /> : <Moon size={15} color="#0D141B" />}
                <div style={{ textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: t.text }}>
                    {isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                  </span>
                  <span style={{ display: 'block', fontSize: '0.68rem', color: t.textMuted }}>
                    {isDark ? 'Warm Ivory' : 'Obsidian Night'}
                  </span>
                </div>
              </button>
            </div>

            {/* Sign Out Option */}
            <div style={{ paddingTop: 6, borderTop: `1px solid ${t.divider}` }}>
              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen(false);
                  setShowSignOutModal(true);
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  width: '100%', padding: '8px 10px', borderRadius: 8,
                  border: 'none', backgroundColor: 'transparent',
                  cursor: 'pointer', fontFamily: 'inherit',
                  color: '#ef4444',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.08)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <LogOut size={14} color="#ef4444" />
                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Sign Out of Studio</span>
              </button>
            </div>
          </div>
        )}

        {/* Profile Card Trigger Button */}
        <button
          type="button"
          onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
          aria-expanded={isProfileMenuOpen}
          aria-label="Concierge Account & Settings"
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: 12,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#FFFFFF',
            border: `1px solid ${isProfileMenuOpen ? '#C4A15B' : t.cardBorder}`,
            display: 'flex', alignItems: 'center', gap: 10,
            cursor: 'pointer', fontFamily: 'inherit',
            boxShadow: isDark ? 'none' : '0 2px 8px rgba(13,20,27,0.03)',
            transition: 'all 0.18s ease'
          }}
          onMouseEnter={e => {
            e.currentTarget.style.borderColor = 'rgba(196, 161, 91, 0.4)';
          }}
          onMouseLeave={e => {
            if (!isProfileMenuOpen) e.currentTarget.style.borderColor = t.cardBorder;
          }}
        >
          <div style={{
            width: 34, height: 34, borderRadius: '50%',
            backgroundColor: '#C4A15B', color: '#0D141B',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 700, fontSize: '0.84rem', flexShrink: 0
          }}>
            {(user?.name || 'OR').slice(0, 2).toUpperCase()}
          </div>
          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
            <p style={{ margin: 0, fontSize: '0.84rem', fontWeight: 600, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name || 'Travel Concierge'}
            </p>
            <p style={{ margin: 0, fontSize: '0.68rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 500 }}>
              Destination Specialist
            </p>
          </div>
          <ChevronUp 
            size={14} 
            color={t.textMuted} 
            style={{ 
              transform: isProfileMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              flexShrink: 0
            }} 
          />
        </button>
      </div>

      {/* Sign Out Confirmation Dialog */}
      <SignOutModal
        isOpen={showSignOutModal}
        onConfirm={() => {
          setShowSignOutModal(false);
          logout();
          navigate('/');
        }}
        onCancel={() => setShowSignOutModal(false)}
        role="organizer"
        userName={user?.name || user?.email || 'Travel Concierge'}
      />
    </aside>
  );
}

export default function OrganizerLayout({ children, active }) {
  const { tokens: t } = useCuratorTheme();

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active={active} />
      <main style={{ flex: 1, height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {children}
      </main>
    </div>
  );
}
