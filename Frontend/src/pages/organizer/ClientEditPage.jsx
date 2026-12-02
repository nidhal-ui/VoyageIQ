import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { Spinner, ErrorBanner } from '../../components/NavElements';
import { clientsApi } from '../../services/organizerService';
import {
  ArrowLeft,
  Trash2,
  Sparkles,
  User,
  Mail,
  Phone,
  Compass,
  DollarSign,
  FileText,
  CheckCircle2,
  ShieldCheck,
  TrendingUp,
  Award
} from 'lucide-react';

const VIP_TIERS = [
  'Voyage Signature VIP',
  'Ultra-High-Net-Worth (UHNW)',
  'Curated Family',
  'Bespoke Solo',
  'Executive Explorer',
];

const TRAVEL_AESTHETICS = [
  'Ultra-Luxury & Suites',
  'Alpine & Nature Retreats',
  'Michelin Gastronomy & Wine',
  'Private Yacht & Coastal',
  'Wellness & Spa Sanctuaries',
  'Historic & Cultural Expeditions',
];

const PACE_OPTIONS = [
  { id: 'leisurely', label: 'Leisurely & Relaxed', desc: '1–2 curated stops / day' },
  { id: 'balanced', label: 'Curated & Balanced', desc: '3–4 signature highlights / day' },
  { id: 'exploratory', label: 'High Energy & Exploratory', desc: '5+ immersive stops / day' },
];

const BUDGET_TIERS = [
  '$5,000 – $15,000',
  '$15,000 – $35,000',
  '$35,000 – $75,000',
  '$75,000+ (Unlimited)',
];

export default function ClientEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;
  const { isDark, tokens: t } = useCuratorTheme();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    tier: 'Voyage Signature VIP',
    preferredContact: 'WhatsApp',
    aesthetics: ['Ultra-Luxury & Suites', 'Michelin Gastronomy & Wine'],
    pace: 'Curated & Balanced',
    budget: '$15,000 – $35,000',
    notes: '',
  });

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Load existing client details and metadata when editing
  useEffect(() => {
    if (!isNew) {
      async function loadClient() {
        try {
          const client = await clientsApi.get(id);
          let meta = {};
          try {
            const raw = localStorage.getItem(`voyageiq_client_meta_${id}`);
            if (raw) meta = JSON.parse(raw);
          } catch {
            // ignore
          }

          setFormData({
            name: client.name || '',
            email: client.email || '',
            phone: client.phone || '',
            tier: meta.tier || 'Voyage Signature VIP',
            preferredContact: meta.preferredContact || 'WhatsApp',
            aesthetics: Array.isArray(meta.aesthetics) ? meta.aesthetics : ['Ultra-Luxury & Suites'],
            pace: meta.pace || 'Curated & Balanced',
            budget: meta.budget || '$15,000 – $35,000',
            notes: meta.notes || '',
          });
        } catch (err) {
          setError(err.message || 'Failed to load client details.');
        } finally {
          setLoading(false);
        }
      }
      loadClient();
    }
  }, [id, isNew]);

  function handleToggleAesthetic(aesthetic) {
    setFormData((prev) => {
      const exists = prev.aesthetics.includes(aesthetic);
      if (exists) {
        return { ...prev, aesthetics: prev.aesthetics.filter((a) => a !== aesthetic) };
      } else {
        return { ...prev, aesthetics: [...prev.aesthetics, aesthetic] };
      }
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');

    try {
      const apiPayload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim() || null,
      };

      let targetId = id;
      if (isNew) {
        const newClient = await clientsApi.create(apiPayload);
        targetId = newClient.id;
      } else {
        await clientsApi.update(id, apiPayload);
      }

      // Persist extended luxury profile metadata
      try {
        localStorage.setItem(
          `voyageiq_client_meta_${targetId}`,
          JSON.stringify({
            tier: formData.tier,
            preferredContact: formData.preferredContact,
            aesthetics: formData.aesthetics,
            pace: formData.pace,
            budget: formData.budget,
            notes: formData.notes,
            updatedAt: new Date().toISOString(),
          })
        );
      } catch {
        // ignore
      }

      navigate(`/organizer/clients/${targetId}`);
    } catch (err) {
      setError(err.message || 'Failed to save client details.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Are you certain you wish to delete traveler profile for ${formData.name || 'this client'}?`)) return;
    try {
      await clientsApi.delete(id);
      localStorage.removeItem(`voyageiq_client_meta_${id}`);
      navigate('/organizer/clients');
    } catch (err) {
      setError(err.message || 'Failed to delete client profile.');
    }
  }

  const initials = useMemo(() => {
    if (!formData.name.trim()) return 'VIP';
    const parts = formData.name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }, [formData.name]);

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    border: `1.5px solid ${t.border}`,
    borderRadius: 12,
    padding: '12px 16px',
    fontSize: '0.86rem',
    color: t.text,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FFFFFF',
    fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
    outline: 'none',
    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
  };

  return (
    <div
      style={{
        display: 'flex',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
        backgroundColor: t.bg,
        color: t.text,
        transition: 'background-color 0.2s ease, color 0.2s ease',
      }}
    >
      <OrgSidebar active="/organizer/clients" />

      <div
        className="no-scrollbar"
        style={{
          flex: 1,
          height: '100%',
          overflowY: 'auto',
          padding: '36px 44px 60px',
          boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* ── TOP HEADER (Clean, theme button removed as requested) ───── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 24,
          }}
        >
          <button
            onClick={() => navigate(isNew ? '/organizer/clients' : `/organizer/clients/${id}`)}
            style={{
              background: 'none',
              border: 'none',
              color: t.textMuted,
              fontSize: '0.82rem',
              cursor: 'pointer',
              fontFamily: 'inherit',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 0,
              fontWeight: 500,
              transition: 'color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = t.text)}
            onMouseLeave={(e) => (e.currentTarget.style.color = t.textMuted)}
          >
            <ArrowLeft size={15} />
            <span>Back to Traveler Clients</span>
          </button>

          {/* Luxury Studio Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: 9999,
              backgroundColor: 'rgba(196, 161, 91, 0.1)',
              border: '1px solid rgba(196, 161, 91, 0.28)',
              color: '#C4A15B',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
            }}
          >
            <Sparkles size={12} color="#C4A15B" />
            <span>Curator Studio Client CRM</span>
          </div>
        </div>

        {/* ── PAGE TITLE & INTRO ───────────────────────────────────────── */}
        <div style={{ marginBottom: 28 }}>
          <h1
            style={{
              fontSize: '2.1rem',
              fontWeight: 700,
              color: t.text,
              letterSpacing: '-0.035em',
              margin: '0 0 6px',
            }}
          >
            {isNew ? 'Enroll New Traveler Client' : 'Edit Client Profile'}
          </h1>
          <p
            style={{
              fontSize: '0.86rem',
              color: t.textMuted,
              margin: 0,
              maxWidth: 680,
              lineHeight: 1.5,
            }}
          >
            Create and maintain a dedicated private client dossier. Captured preferences directly inform the AI Travel Architect when generating bespoke custom itineraries and tiered commercial proposals.
          </p>
        </div>

        {loading ? (
          <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}>
            <Spinner size={36} color="#C4A15B" />
          </div>
        ) : error ? (
          <div style={{ marginBottom: 24 }}>
            <ErrorBanner error={error} />
          </div>
        ) : (
          /* ── 2-COLUMN LUXURY GRID (FORM + LIVE DOSSIER PREVIEW & CONTEXT) ── */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.45fr) minmax(360px, 1fr)',
              gap: 32,
              alignItems: 'start',
            }}
          >
            {/* ── COLUMN 1: STRUCTURED CLIENT FORM ─────────────────────── */}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* Card 1: Essential Contact Information */}
              <div
                style={{
                  backgroundColor: t.cardBg,
                  borderRadius: 22,
                  border: `1px solid ${t.cardBorder}`,
                  padding: 28,
                  boxShadow: t.cardShadow,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      backgroundColor: 'rgba(196, 161, 91, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <User size={16} color="#C4A15B" />
                  </div>
                  <div>
                    <h2 style={{ fontSize: '1rem', fontWeight: 700, color: t.text, margin: 0 }}>
                      Primary Identity & Contact
                    </h2>
                    <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: 0 }}>
                      Direct credentials used for booking confirmations and concierge proposals.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.74rem',
                        color: t.textMuted,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: 6,
                        fontWeight: 600,
                      }}
                    >
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Lady Victoria Sterling"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      style={inputStyle}
                      onFocus={(e) => (e.target.style.borderColor = '#C4A15B')}
                      onBlur={(e) => (e.target.style.borderColor = t.border)}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.74rem',
                          color: t.textMuted,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          marginBottom: 6,
                          fontWeight: 600,
                        }}
                      >
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="client@luxuryvoyage.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        style={inputStyle}
                        onFocus={(e) => (e.target.style.borderColor = '#C4A15B')}
                        onBlur={(e) => (e.target.style.borderColor = t.border)}
                      />
                    </div>

                    <div>
                      <label
                        style={{
                          display: 'block',
                          fontSize: '0.74rem',
                          color: t.textMuted,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          marginBottom: 6,
                          fontWeight: 600,
                        }}
                      >
                        Direct Phone / WhatsApp
                      </label>
                      <input
                        type="tel"
                        placeholder="+1 (555) 019-2834"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        style={inputStyle}
                        onFocus={(e) => (e.target.style.borderColor = '#C4A15B')}
                        onBlur={(e) => (e.target.style.borderColor = t.border)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 2: Luxury Travel DNA & Preferences */}
              <div
                style={{
                  backgroundColor: t.cardBg,
                  borderRadius: 22,
                  border: `1px solid ${t.cardBorder}`,
                  padding: 28,
                  boxShadow: t.cardShadow,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      backgroundColor: 'rgba(196, 161, 91, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Compass size={16} color="#C4A15B" />
                  </div>
                  <div>
                    <h2 style={{ fontSize: '1rem', fontWeight: 700, color: t.text, margin: 0 }}>
                      Traveler Tier & Aesthetic DNA
                    </h2>
                    <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: 0 }}>
                      Guides AI destination scoring and personalized amenity suggestions.
                    </p>
                  </div>
                </div>

                {/* VIP Traveler Tier */}
                <div style={{ marginBottom: 20 }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.74rem',
                      color: t.textMuted,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      marginBottom: 8,
                      fontWeight: 600,
                    }}
                  >
                    VIP Traveler Tier
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {VIP_TIERS.map((tier) => {
                      const active = formData.tier === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setFormData({ ...formData, tier })}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 9999,
                            border: active ? '1px solid #C4A15B' : `1px solid ${t.border}`,
                            backgroundColor: active ? 'rgba(196, 161, 91, 0.16)' : 'transparent',
                            color: active ? (isDark ? '#FCD34D' : '#854D0E') : t.textMuted,
                            fontSize: '0.76rem',
                            fontWeight: active ? 700 : 500,
                            cursor: 'pointer',
                            transition: 'all 0.18s ease',
                          }}
                        >
                          {tier}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preferred Aesthetics */}
                <div style={{ marginBottom: 20 }}>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.74rem',
                      color: t.textMuted,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      marginBottom: 8,
                      fontWeight: 600,
                    }}
                  >
                    Signature Travel Aesthetics (Select multiple)
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {TRAVEL_AESTHETICS.map((style) => {
                      const active = formData.aesthetics.includes(style);
                      return (
                        <button
                          key={style}
                          type="button"
                          onClick={() => handleToggleAesthetic(style)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: 9999,
                            border: active ? '1px solid #0D141B' : `1px solid ${t.border}`,
                            backgroundColor: active ? (isDark ? '#FFFFFF' : '#0D141B') : 'transparent',
                            color: active ? (isDark ? '#0D141B' : '#FFFFFF') : t.textMuted,
                            fontSize: '0.76rem',
                            fontWeight: active ? 600 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            transition: 'all 0.18s ease',
                          }}
                        >
                          {active && <CheckCircle2 size={12} />}
                          <span>{style}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preferred Pace & Budget */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.74rem',
                        color: t.textMuted,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: 8,
                        fontWeight: 600,
                      }}
                    >
                      Pacing Style
                    </label>
                    <select
                      value={formData.pace}
                      onChange={(e) => setFormData({ ...formData, pace: e.target.value })}
                      style={{
                        ...inputStyle,
                        cursor: 'pointer',
                        appearance: 'none',
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23C4A15B' stroke-width='2.5'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                        backgroundRepeat: 'no-repeat',
                        backgroundPosition: 'right 14px center',
                      }}
                    >
                      {PACE_OPTIONS.map((p) => (
                        <option key={p.id} value={p.label}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: '0.74rem',
                        color: t.textMuted,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: 8,
                        fontWeight: 600,
                      }}
                    >
                      Trip Budget Profile
                    </label>
                    <select
                      value={formData.budget}
                      onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                      style={{
                        ...inputStyle,
                        cursor: 'pointer',
                        appearance: 'none',
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23C4A15B' stroke-width='2.5'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                        backgroundRepeat: 'no-repeat',
                        backgroundPosition: 'right 14px center',
                      }}
                    >
                      {BUDGET_TIERS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Card 3: Confidential Concierge Notes */}
              <div
                style={{
                  backgroundColor: t.cardBg,
                  borderRadius: 22,
                  border: `1px solid ${t.cardBorder}`,
                  padding: 28,
                  boxShadow: t.cardShadow,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      backgroundColor: 'rgba(196, 161, 91, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <FileText size={16} color="#C4A15B" />
                  </div>
                  <div>
                    <h2 style={{ fontSize: '1rem', fontWeight: 700, color: t.text, margin: 0 }}>
                      Curator Dossier & Confidential Notes
                    </h2>
                    <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: 0 }}>
                      Private to your studio — hotel suite preferences, allergies, airline loyalty, milestone dates.
                    </p>
                  </div>
                </div>

                <textarea
                  rows={4}
                  placeholder="e.g. Prefers high-floor corner suites with alpine views. Strictly gluten-free. Celebrating 15th wedding anniversary in October. Preferred airline: Swiss International First Class."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    minHeight: 90,
                    lineHeight: 1.5,
                  }}
                  onFocus={(e) => (e.target.style.borderColor = '#C4A15B')}
                  onBlur={(e) => (e.target.style.borderColor = t.border)}
                />
              </div>

              {/* Action Buttons Footer */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: 8,
                }}
              >
                {!isNew ? (
                  <button
                    type="button"
                    onClick={handleDelete}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#DC2626',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Delete Client Profile</span>
                  </button>
                ) : (
                  <div />
                )}

                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    type="button"
                    onClick={() => navigate(isNew ? '/organizer/clients' : `/organizer/clients/${id}`)}
                    style={{
                      backgroundColor: 'transparent',
                      border: `1px solid ${t.border}`,
                      borderRadius: 9999,
                      padding: '11px 22px',
                      color: t.textMuted,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      fontWeight: 600,
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = t.text)}
                    onMouseLeave={(e) => (e.currentTarget.style.color = t.textMuted)}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    style={{
                      backgroundColor: '#0D141B',
                      color: '#F2EBE4',
                      border: 'none',
                      borderRadius: 9999,
                      padding: '11px 28px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: saving ? 'not-allowed' : 'pointer',
                      fontFamily: 'inherit',
                      boxShadow: '0 4px 16px rgba(13,20,27,0.22)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      transition: 'transform 0.18s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-1px)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}
                  >
                    {saving ? (
                      <>
                        <Spinner size={14} color="#C4A15B" />
                        <span>Enrolling...</span>
                      </>
                    ) : (
                      <>
                        <span>{isNew ? 'Enroll Client Profile' : 'Save Changes'}</span>
                        <span>→</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* ── COLUMN 2: LIVE DOSSIER PREVIEW & STRATEGIC CONTEXT ───── */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, position: 'sticky', top: 20 }}>
              {/* Card 1: Live Interactive VIP Client Card Preview */}
              <div
                style={{
                  backgroundColor: t.cardBg,
                  borderRadius: 22,
                  border: `1px solid ${t.cardBorder}`,
                  padding: 26,
                  boxShadow: t.cardShadow,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                  <p
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: t.textSubtle,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      margin: 0,
                    }}
                  >
                    Live Dossier Preview
                  </p>
                  <span
                    style={{
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      color: isDark ? '#34D399' : '#059669',
                      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                      padding: '2px 8px',
                      borderRadius: 9999,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    ● Active Client
                  </span>
                </div>

                {/* Avatar & Name Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
                  <div
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: '50%',
                      backgroundColor: '#0D141B',
                      color: '#C4A15B',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                      border: '2px solid rgba(196, 161, 91, 0.4)',
                      flexShrink: 0,
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    }}
                  >
                    {initials}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3
                      style={{
                        fontSize: '1.15rem',
                        fontWeight: 700,
                        color: t.text,
                        margin: '0 0 3px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formData.name.trim() || 'New Traveler Client'}
                    </h3>
                    <p style={{ fontSize: '0.74rem', color: '#C4A15B', fontWeight: 600, margin: 0 }}>
                      {formData.tier}
                    </p>
                  </div>
                </div>

                {/* Contact Pill Details */}
                <div
                  style={{
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(13, 20, 27, 0.03)',
                    borderRadius: 14,
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    marginBottom: 16,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: t.textMuted }}>
                    <Mail size={13} color="#C4A15B" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {formData.email.trim() || 'client@example.com'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', color: t.textMuted }}>
                    <Phone size={13} color="#C4A15B" />
                    <span>{formData.phone.trim() || '+1 (Direct Comms TBD)'}</span>
                  </div>
                </div>

                {/* Selected Aesthetic Tags */}
                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: '0.68rem', fontWeight: 600, color: t.textSubtle, textTransform: 'uppercase', margin: '0 0 8px' }}>
                    Curated Travel Styles
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {formData.aesthetics.length > 0 ? (
                      formData.aesthetics.map((a) => (
                        <span
                          key={a}
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: t.text,
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(13, 20, 27, 0.06)',
                            padding: '3px 10px',
                            borderRadius: 9999,
                          }}
                        >
                          {a}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: '0.74rem', color: t.textSubtle, fontStyle: 'italic' }}>
                        No specific styles selected
                      </span>
                    )}
                  </div>
                </div>

                {/* Pace & Budget Profile */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 14, borderTop: `1px solid ${t.divider}` }}>
                  <div>
                    <span style={{ fontSize: '0.64rem', color: t.textSubtle, textTransform: 'uppercase', fontWeight: 600 }}>Pace</span>
                    <p style={{ fontSize: '0.78rem', fontWeight: 600, color: t.text, margin: '2px 0 0' }}>{formData.pace}</p>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.64rem', color: t.textSubtle, textTransform: 'uppercase', fontWeight: 600 }}>Budget</span>
                    <p style={{ fontSize: '0.78rem', fontWeight: 700, color: '#C4A15B', margin: '2px 0 0' }}>{formData.budget}</p>
                  </div>
                </div>
              </div>

              {/* Card 2: "Why Enroll Clients in VoyageIQ?" Context Panel */}
              <div
                style={{
                  backgroundColor: t.cardBg,
                  borderRadius: 22,
                  border: `1px solid ${t.cardBorder}`,
                  padding: 24,
                  boxShadow: t.cardShadow,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <Award size={16} color="#C4A15B" />
                  <h3 style={{ fontSize: '0.88rem', fontWeight: 700, color: t.text, margin: 0 }}>
                    Why Enroll Traveler Clients?
                  </h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ color: '#C4A15B', fontWeight: 700, fontSize: '0.82rem', flexShrink: 0 }}>01</div>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 600, color: t.text, margin: '0 0 2px' }}>
                        Private Concierge CRM
                      </p>
                      <p style={{ fontSize: '0.72rem', color: t.textMuted, margin: 0, lineHeight: 1.45 }}>
                        Maintain confidential records of your high-net-worth travelers, direct WhatsApp lines, and private anniversary milestones.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ color: '#C4A15B', fontWeight: 700, fontSize: '0.82rem', flexShrink: 0 }}>02</div>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 600, color: t.text, margin: '0 0 2px' }}>
                        Bespoke AI Curation
                      </p>
                      <p style={{ fontSize: '0.72rem', color: t.textMuted, margin: 0, lineHeight: 1.45 }}>
                        Instantly seed the AI Travel Architect with this client's specific aesthetic DNA and budget to generate tailored day-by-day itineraries.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ color: '#C4A15B', fontWeight: 700, fontSize: '0.82rem', flexShrink: 0 }}>03</div>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 600, color: t.text, margin: '0 0 2px' }}>
                        Dual-Tier Commercial Proposals
                      </p>
                      <p style={{ fontSize: '0.72rem', color: t.textMuted, margin: 0, lineHeight: 1.45 }}>
                        Issue branded quote decks comparing Curated Classic (4★) vs VIP Bespoke (5★) with automated concierge agency markup.
                      </p>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <div style={{ color: '#C4A15B', fontWeight: 700, fontSize: '0.82rem', flexShrink: 0 }}>04</div>
                    <div>
                      <p style={{ fontSize: '0.78rem', fontWeight: 600, color: t.text, margin: '0 0 2px' }}>
                        Closed-Loop Traveler Intelligence
                      </p>
                      <p style={{ fontSize: '0.72rem', color: t.textMuted, margin: 0, lineHeight: 1.45 }}>
                        Post-trip reviews and sentiment data feed into your studio analytics to continually refine future destination recommendations.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
