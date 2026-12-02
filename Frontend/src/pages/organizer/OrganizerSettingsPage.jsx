import React, { useState, useEffect } from 'react';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { useAuth } from '../../context/AuthContext';
import { 
  Sun, 
  Moon, 
  Sliders, 
  Check, 
  Sparkles, 
  DollarSign, 
  Bell, 
  ShieldCheck, 
  Palette, 
  Layout, 
  Building2, 
  Save, 
  RotateCcw,
  CheckCircle2
} from 'lucide-react';

const DEFAULT_PREFS = {
  theme: 'light',
  currency: 'USD',
  refreshInterval: '15',
  showWeatherCards: true,
  showTravelerInquiries: true,
  showWeatherHelper: true,
  showSuggestionsBank: true,
  showReviewsRadar: true,
  agencyName: 'VoyageIQ Private Atelier',
  specialistTitle: 'Senior Destination Specialist',
  defaultMarkupPercent: 15,
  alertGaleWarnings: true,
  alertTravelerLiveDetours: true,
  alertNewReviews: true,
};

export default function OrganizerSettingsPage() {
  const { user } = useAuth();
  const { isDark, toggleTheme, tokens: t } = useCuratorTheme();

  const [prefs, setPrefs] = useState(() => {
    try {
      const stored = localStorage.getItem('voyageiq_curator_settings');
      return stored ? { ...DEFAULT_PREFS, ...JSON.parse(stored) } : DEFAULT_PREFS;
    } catch {
      return DEFAULT_PREFS;
    }
  });

  const [savedNotice, setSavedNotice] = useState(false);

  const updatePref = (key, value) => {
    setPrefs(prev => ({ ...prev, [key]: value }));
  };

  const handleSelectTheme = (mode) => {
    if ((mode === 'dark' && !isDark) || (mode === 'light' && isDark)) {
      toggleTheme();
    }
  };

  const handleSave = (e) => {
    if (e) e.preventDefault();
    try {
      localStorage.setItem('voyageiq_curator_settings', JSON.stringify(prefs));
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch {
      // ignore
    }
  };

  const handleReset = () => {
    setPrefs(DEFAULT_PREFS);
    localStorage.removeItem('voyageiq_curator_settings');
    if (isDark) toggleTheme(); // reset to light
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active="/organizer/settings" />

      <div
        className="no-scrollbar"
        style={{
          flex: 1, height: '100%', overflowY: 'auto',
          padding: '36px 44px 60px', boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* Ambient Top Glow */}
        <div style={{
          position: 'absolute', top: -120, right: 60, width: 500, height: 500,
          background: t.bgGradient,
          pointerEvents: 'none',
        }} />

        {/* Header */}
        <header style={{
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          marginBottom: 32, position: 'relative', zIndex: 1,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{
                fontSize: '0.68rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025',
                letterSpacing: '0.12em', textTransform: 'uppercase',
              }}>
                Curator Studio / Preferences
              </span>
            </div>
            <h1 style={{
              fontSize: '2.4rem', fontWeight: 700, color: t.text,
              letterSpacing: '-0.04em', margin: 0, lineHeight: 1.15,
            }}>
              Studio Settings
            </h1>
            <p style={{ fontSize: '0.86rem', color: t.textMuted, margin: '4px 0 0' }}>
              Customize your workspace appearance, operational dashboard widgets, and agency presets.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {savedNotice && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 16px', borderRadius: 9999,
                backgroundColor: isDark ? 'rgba(74, 222, 128, 0.15)' : '#dcfce7',
                border: '1px solid #86efac',
                color: '#15803d', fontSize: '0.82rem', fontWeight: 600,
              }}>
                <CheckCircle2 size={16} />
                <span>Preferences Saved</span>
              </div>
            )}

            <button
              onClick={handleSave}
              style={{
                display: 'flex', alignItems: 'center', gap: 7,
                padding: '11px 22px', borderRadius: 9999,
                backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                color: isDark ? '#0D141B' : '#F2EBE4',
                border: 'none', fontSize: '0.82rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'inherit',
                boxShadow: '0 4px 18px rgba(13, 20, 27, 0.25)',
                transition: 'all 0.18s ease',
              }}
            >
              <Save size={15} />
              <span>Save Changes</span>
            </button>
          </div>
        </header>

        {/* SETTINGS SECTIONS GRID */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32, maxWidth: 960, position: 'relative', zIndex: 1 }}>

          {/* ── 1. APPEARANCE & THEME CUSTOMIZATION ── */}
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px solid ${t.cardBorder}`,
            borderRadius: 20,
            padding: '28px 32px',
            boxShadow: t.cardShadow,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                backgroundColor: isDark ? 'rgba(196,161,91,0.2)' : 'rgba(196,161,91,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#C4A15B'
              }}>
                <Palette size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: t.text, margin: 0 }}>
                Appearance & Theme
              </h2>
            </div>
            <p style={{ fontSize: '0.82rem', color: t.textMuted, margin: '0 0 22px 42px' }}>
              Select the visual atmosphere for your curator workstation. Changes take effect instantly across all views.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18, marginLeft: 42 }}>
              {/* Warm Ivory (Light) */}
              <div
                onClick={() => handleSelectTheme('light')}
                style={{
                  padding: '20px 22px',
                  borderRadius: 16,
                  backgroundColor: '#F2EBE4',
                  border: !isDark ? '2px solid #0D141B' : '1px solid rgba(0,0,0,0.12)',
                  cursor: 'pointer',
                  position: 'relative',
                  boxShadow: !isDark ? '0 6px 20px rgba(13,20,27,0.12)' : 'none',
                  transition: 'all 0.18s ease',
                }}
              >
                {!isDark && (
                  <div style={{
                    position: 'absolute', top: 12, right: 12,
                    width: 22, height: 22, borderRadius: '50%',
                    backgroundColor: '#0D141B', color: '#F2EBE4',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <Check size={13} strokeWidth={3} />
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Sun size={18} color="#0D141B" />
                  <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0D141B' }}>
                    Warm Ivory
                  </span>
                  <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#937025', backgroundColor: 'rgba(196,161,91,0.2)', padding: '2px 6px', borderRadius: 4 }}>
                    Signature
                  </span>
                </div>
                <p style={{ fontSize: '0.76rem', color: '#52525b', margin: 0, lineHeight: 1.4 }}>
                  Daylight editorial aesthetic with warm paper ivory tones, rich obsidian typography, and gold highlights.
                </p>
              </div>

              {/* Obsidian Night (Dark) */}
              <div
                onClick={() => handleSelectTheme('dark')}
                style={{
                  padding: '20px 22px',
                  borderRadius: 16,
                  backgroundColor: '#0D141B',
                  border: isDark ? '2px solid #C4A15B' : '1px solid rgba(255,255,255,0.15)',
                  cursor: 'pointer',
                  position: 'relative',
                  boxShadow: isDark ? '0 6px 24px rgba(0,0,0,0.45)' : 'none',
                  transition: 'all 0.18s ease',
                }}
              >
                {isDark && (
                  <div style={{
                    position: 'absolute', top: 12, right: 12,
                    width: 22, height: 22, borderRadius: '50%',
                    backgroundColor: '#C4A15B', color: '#0D141B',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <Check size={13} strokeWidth={3} />
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Moon size={18} color="#C4A15B" />
                  <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F2EBE4' }}>
                    Obsidian Night
                  </span>
                  <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#C4A15B', backgroundColor: 'rgba(196,161,91,0.18)', padding: '2px 6px', borderRadius: 4 }}>
                    Low Glare
                  </span>
                </div>
                <p style={{ fontSize: '0.76rem', color: 'rgba(242,235,228,0.6)', margin: 0, lineHeight: 1.4 }}>
                  High-contrast darkroom aesthetic for evening curations, deep jet black backgrounds and illuminated gold accents.
                </p>
              </div>
            </div>
          </div>

          {/* ── 2. DASHBOARD WIDGETS & MODULES ── */}
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px solid ${t.cardBorder}`,
            borderRadius: 20,
            padding: '28px 32px',
            boxShadow: t.cardShadow,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                backgroundColor: isDark ? 'rgba(196,161,91,0.2)' : 'rgba(196,161,91,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#C4A15B'
              }}>
                <Layout size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: t.text, margin: 0 }}>
                Dashboard Customization
              </h2>
            </div>
            <p style={{ fontSize: '0.82rem', color: t.textMuted, margin: '0 0 22px 42px' }}>
              Choose which operational modules appear on your main Curator Hub overview.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginLeft: 42 }}>
              {[
                { key: 'showWeatherCards', title: 'Destination Conditions (Weather & Status Cards)', desc: 'Real-time 4-day forecast cards, high-season tags, and gale alerts for active destinations.' },
                { key: 'showTravelerInquiries', title: 'Traveler Live Inquiries & Assistance', desc: 'Live feed of on-trip traveler questions, rain detour requests, and incoming queue claims.' },
                { key: 'showWeatherHelper', title: 'Weather & Alert Helper', desc: 'Instant rainy-day and high-wind backup activity suggestions with 1-click addition to itineraries.' },
                { key: 'showSuggestionsBank', title: 'Itinerary Suggestions Bank & Backup Hotspots', desc: 'Pre-vetted indoor spa, museum, and scenic hotspot cards ready for instant quick-sharing.' },
                { key: 'showReviewsRadar', title: 'Traveler Reviews & Suggestions Radar', desc: 'Recent post-trip traveler review cards with star ratings and adjustment recommendations.' },
              ].map(item => (
                <label
                  key={item.key}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '14px 18px', borderRadius: 12,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(13,20,27,0.02)',
                    border: `1px solid ${t.cardBorder}`,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ maxWidth: '80%' }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, color: t.text }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: t.textMuted, marginTop: 2 }}>
                      {item.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!prefs[item.key]}
                    onChange={e => updatePref(item.key, e.target.checked)}
                    style={{
                      width: 18, height: 18, cursor: 'pointer',
                      accentColor: '#C4A15B',
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* ── 3. CURRENCY & OPERATIONAL PRESETS ── */}
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px solid ${t.cardBorder}`,
            borderRadius: 20,
            padding: '28px 32px',
            boxShadow: t.cardShadow,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                backgroundColor: isDark ? 'rgba(196,161,91,0.2)' : 'rgba(196,161,91,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#C4A15B'
              }}>
                <DollarSign size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: t.text, margin: 0 }}>
                Currency & Commercial Presets
              </h2>
            </div>
            <p style={{ fontSize: '0.82rem', color: t.textMuted, margin: '0 0 22px 42px' }}>
              Configure base quotation currency and concierge agency commission markup.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20, marginLeft: 42 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: t.text, marginBottom: 6 }}>
                  Default Pricing Currency
                </label>
                <select
                  value={prefs.currency}
                  onChange={e => updatePref('currency', e.target.value)}
                  style={{
                    width: '100%', padding: '10px 14px', borderRadius: 10,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF',
                    border: `1px solid ${t.cardBorder}`,
                    color: t.text, fontSize: '0.84rem', fontFamily: 'inherit',
                    outline: 'none',
                  }}
                >
                  <option value="USD">USD ($) — United States Dollar</option>
                  <option value="EUR">EUR (€) — Euro</option>
                  <option value="GBP">GBP (£) — British Pound</option>
                  <option value="CHF">CHF (Fr) — Swiss Franc</option>
                  <option value="JPY">JPY (¥) — Japanese Yen</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: t.text, marginBottom: 6 }}>
                  Standard Curation Markup (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={prefs.defaultMarkupPercent}
                  onChange={e => updatePref('defaultMarkupPercent', Number(e.target.value))}
                  style={{
                    width: '100%', padding: '10px 14px', borderRadius: 10,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF',
                    border: `1px solid ${t.cardBorder}`,
                    color: t.text, fontSize: '0.84rem', fontFamily: 'inherit',
                    outline: 'none', boxSizing: 'border-box'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: t.text, marginBottom: 6 }}>
                  Weather & Inquiries Auto-Refresh
                </label>
                <select
                  value={prefs.refreshInterval}
                  onChange={e => updatePref('refreshInterval', e.target.value)}
                  style={{
                    width: '100%', padding: '10px 14px', borderRadius: 10,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF',
                    border: `1px solid ${t.cardBorder}`,
                    color: t.text, fontSize: '0.84rem', fontFamily: 'inherit',
                    outline: 'none',
                  }}
                >
                  <option value="5">Every 5 minutes</option>
                  <option value="15">Every 15 minutes (Recommended)</option>
                  <option value="30">Every 30 minutes</option>
                  <option value="manual">Manual refresh only</option>
                </select>
              </div>
            </div>
          </div>

          {/* ── 4. NOTIFICATION PREFERENCES ── */}
          <div style={{
            backgroundColor: t.cardBg,
            border: `1px solid ${t.cardBorder}`,
            borderRadius: 20,
            padding: '28px 32px',
            boxShadow: t.cardShadow,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 8,
                backgroundColor: isDark ? 'rgba(196,161,91,0.2)' : 'rgba(196,161,91,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#C4A15B'
              }}>
                <Bell size={18} />
              </div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: t.text, margin: 0 }}>
                Real-Time Alerts & Notification Bell
              </h2>
            </div>
            <p style={{ fontSize: '0.82rem', color: t.textMuted, margin: '0 0 22px 42px' }}>
              Control which operational events trigger alerts in your top-right notification center.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginLeft: 42 }}>
              {[
                { key: 'alertGaleWarnings', title: 'Severe Weather & Trail Closures', desc: 'Notify immediately when severe storms or gale advisories affect active client locations.' },
                { key: 'alertTravelerLiveDetours', title: 'Traveler Detour & Indoor Backup Requests', desc: 'Alert when an on-trip traveler asks for quick itinerary adjustments or rainy-day backup spots.' },
                { key: 'alertNewReviews', title: 'New Traveler Reviews & Feedback', desc: 'Alert when a traveler completes a trip and submits experience ratings and recommendations.' },
              ].map(item => (
                <label
                  key={item.key}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '12px 16px', borderRadius: 10,
                    backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(13,20,27,0.02)',
                    border: `1px solid ${t.cardBorder}`,
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '0.84rem', fontWeight: 600, color: t.text }}>{item.title}</span>
                    <p style={{ fontSize: '0.72rem', color: t.textMuted, margin: '2px 0 0' }}>{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!prefs[item.key]}
                    onChange={e => updatePref(item.key, e.target.checked)}
                    style={{ width: 17, height: 17, cursor: 'pointer', accentColor: '#C4A15B' }}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* ── 5. ACTIONS: SAVE / RESET ── */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            paddingTop: 12, borderTop: `1px solid ${t.divider}`
          }}>
            <button
              onClick={handleReset}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 18px', borderRadius: 8,
                backgroundColor: 'transparent',
                border: `1px solid ${t.cardBorder}`,
                color: t.textMuted, fontSize: '0.78rem', fontWeight: 500,
                cursor: 'pointer', fontFamily: 'inherit',
                transition: 'all 0.16s ease'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.color = '#ef4444';
                e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.color = t.textMuted;
                e.currentTarget.style.borderColor = t.cardBorder;
              }}
            >
              <RotateCcw size={14} />
              <span>Reset to Defaults</span>
            </button>

            <button
              onClick={handleSave}
              style={{
                display: 'flex', alignItems: 'center', gap: 7,
                padding: '11px 26px', borderRadius: 9999,
                backgroundColor: isDark ? '#FFFFFF' : '#0D141B',
                color: isDark ? '#0D141B' : '#F2EBE4',
                border: 'none', fontSize: '0.84rem', fontWeight: 700,
                cursor: 'pointer', fontFamily: 'inherit',
                boxShadow: '0 4px 18px rgba(13, 20, 27, 0.25)',
                transition: 'all 0.18s ease',
              }}
            >
              <Save size={15} />
              <span>Save Preferences</span>
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

