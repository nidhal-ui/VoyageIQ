import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Logo, Hamburger, BrandEmblem } from '../components/NavElements';
import { DESTINATIONS, getDestinationById } from '../data/destinations';
import { getDestinationReviews, getCommunityPlans } from '../services/plannerService';

export default function DestinationDetailPage({ onMenuOpen }) {
  const { id } = useParams();
  const navigate = useNavigate();

  // Retrieve destination or default to Switzerland
  let dest = getDestinationById(id);
  if (!dest || id === 'switzerland') {
    dest = {
      id: 'switzerland',
      name: 'Switzerland',
      region: 'Jungfrau Region',
      rating: 4.9,
      description:
        'Clean mountain air, scenic train rides around Jungfrau, and peaceful afternoons by Lake Brienz — Switzerland blends easygoing comfort with jaw-dropping scenery.',
      heroImage:
        'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=2000&auto=format&fit=crop',
      previewImages: [
        {
          src: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=600&auto=format&fit=crop',
          alt: 'Ridge hike',
        },
        {
          src: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?q=80&w=600&auto=format&fit=crop',
          alt: 'Glacier viewpoint',
        },
      ],
      price: '$3,200',
      bestTime: 'May - Oct',
      visa: 'Schengen / EU',
    };
  }

  const [communityReviews, setCommunityReviews] = useState([]);
  const [communityPlans, setCommunityPlans] = useState([]);

  useEffect(() => {
    const queryName = dest.id === 'switzerland' ? 'Swiss' : dest.name;
    Promise.all([
      getDestinationReviews(queryName).catch(() => []),
      getCommunityPlans(queryName).catch(() => []),
    ]).then(([revs, plans]) => {
      setCommunityReviews(Array.isArray(revs) ? revs : []);
      setCommunityPlans(Array.isArray(plans) ? plans : []);
    });
  }, [dest.id, dest.name]);

  const SPEC_ROWS = [
    { label: 'Avg cost per trip', value: dest.price || '$3,200', highlight: false },
    { label: 'Best time to visit', value: dest.bestTime || 'May - Oct', highlight: false },
    { label: 'Visa', value: dest.visa || 'Schengen / EU', highlight: true },
  ];

  const FRIEND_AVATARS = [
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=120&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=120&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=120&auto=format&fit=crop',
  ];

  return (
    <div
      className="page-enter"
      style={{
        width: '100vw',
        height: '100vh',
        backgroundColor: '#969696', // Branding neutral gray canvas
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(8px, 2.2vw, 24px)',
        boxSizing: 'border-box',
        overflow: 'hidden',
        fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
        userSelect: 'none',
      }}
    >
      {/* ── INNER FULL-BLEED WINDOW CONTAINER ─────────────────────────── */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          maxWidth: 1600,
          maxHeight: 960,
          borderRadius: 28,
          overflow: 'hidden',
          display: 'flex',
          boxShadow: '0 32px 84px rgba(0,0,0,0.22), 0 10px 30px rgba(0,0,0,0.12)',
        }}
      >
        {/* Full-bleed scenic alpine landscape */}
        <img
          src={dest.heroImage}
          alt={`${dest.name} landscape`}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            zIndex: 0,
          }}
          draggable={false}
        />

        {/* Ambient atmospheric lighting gradient */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 1,
            background: 'linear-gradient(to right, rgba(0,0,0,0.2) 0%, transparent 60%)',
            pointerEvents: 'none',
          }}
        />

        {/* ── TOP HEADER ──────────────────────────────────────────────── */}
        <div
          style={{
            position: 'absolute',
            top: 36,
            left: 44,
            right: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            zIndex: 20,
          }}
        >
          <div style={{ cursor: 'pointer' }} onClick={() => navigate('/destinations')}>
            <BrandEmblem dark={true} size={28} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button
              onClick={() => navigate('/destinations')}
              style={{
                background: 'rgba(255,255,255,0.18)',
                border: '1px solid rgba(255,255,255,0.3)',
                color: '#FFFFFF',
                borderRadius: 9999,
                padding: '6px 16px',
                fontSize: '0.75rem',
                cursor: 'pointer',
                backdropFilter: 'blur(8px)',
                fontFamily: 'inherit',
              }}
            >
              ← Back
            </button>
            <Hamburger onOpen={onMenuOpen} light={true} />
          </div>
        </div>

        {/* ── FLOATING DETAIL INSPECTOR CARD (Right Side - Image 5) ───── */}
        <div
          className="animate-slide-up"
          style={{
            position: 'absolute',
            top: '50%',
            right: 44,
            transform: 'translateY(-50%)',
            zIndex: 20,
            width: 440,
            backgroundColor: '#F2EBE4', // Branding warm cream
            borderRadius: 28,
            padding: 30,
            boxShadow: '0 24px 80px rgba(0,0,0,0.35), 0 4px 24px rgba(0,0,0,0.12)',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            maxHeight: '88vh',
            overflowY: 'auto',
          }}
        >
          {/* Destination Title & Overview */}
          <div>
            <h2
              style={{
                fontSize: '1.75rem',
                fontWeight: 600,
                color: '#0E1318',
                letterSpacing: '-0.03em',
                margin: '0 0 10px',
              }}
            >
              {dest.name}
            </h2>
            <p
              style={{
                fontSize: '0.8rem',
                color: '#555555',
                lineHeight: 1.65,
                margin: 0,
              }}
            >
              {dest.description}
            </p>
          </div>

          {/* Social Proof: Avatars + "12 friends been there" */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex' }}>
              {FRIEND_AVATARS.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt=""
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    border: '2px solid #F3ECE5',
                    marginLeft: i === 0 ? 0 : -8,
                    objectFit: 'cover',
                  }}
                />
              ))}
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: '50%',
                  border: '2px solid #F3ECE5',
                  backgroundColor: '#0E1318',
                  marginLeft: -8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.62rem',
                  color: '#F3ECE5',
                  fontWeight: 600,
                }}
              >
                +9
              </div>
            </div>
            <span style={{ fontSize: '0.78rem', color: '#666666' }}>
              {communityReviews.length > 0 || communityPlans.length > 0
                ? `${communityPlans.length} shared plan${communityPlans.length === 1 ? '' : 's'} · ${communityReviews.length} review${communityReviews.length === 1 ? '' : 's'}`
                : '12 travelers went here'}
            </span>
          </div>

          {(communityReviews.length > 0 || communityPlans.length > 0) && (
            <div style={{
              backgroundColor: 'rgba(255,255,255,0.72)',
              borderRadius: 14,
              padding: '12px 14px',
              border: '1px solid rgba(14,19,24,0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}>
              {communityReviews[0] && (
                <div>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>
                    Recent review by {communityReviews[0].is_mine ? 'you' : (communityReviews[0].author_name || 'Traveler')} (★ {communityReviews[0].rating}.0)
                  </span>
                  <p style={{ margin: '3px 0 0', fontSize: '0.75rem', color: '#333', fontStyle: 'italic', lineHeight: 1.4 }}>
                    "{communityReviews[0].review_text}"
                  </p>
                </div>
              )}
              {communityPlans[0] && (
                <div style={{ borderTop: communityReviews[0] ? '1px solid rgba(14,19,24,0.08)' : 'none', paddingTop: communityReviews[0] ? 8 : 0 }}>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#0E1318' }}>
                    Shared {communityPlans[0].duration_days}-day plan by {communityPlans[0].traveler_name}
                  </span>
                  {communityPlans[0].days?.[0] && (
                    <p style={{ margin: '2px 0 0', fontSize: '0.73rem', color: '#555' }}>
                      Day 1: {communityPlans[0].days[0].title}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Data Specs Table */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {SPEC_ROWS.map(({ label, value, highlight }, idx) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '11px 0',
                  borderTop: '1px solid rgba(14,19,24,0.08)',
                  borderBottom: idx === SPEC_ROWS.length - 1 ? '1px solid rgba(14,19,24,0.08)' : 'none',
                }}
              >
                <span style={{ fontSize: '0.78rem', color: '#777777' }}>{label}</span>
                <span
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 500,
                    color: '#0E1318',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {highlight && (
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        backgroundColor: '#2563EB',
                        display: 'inline-block',
                      }}
                    />
                  )}
                  {value}
                </span>
              </div>
            ))}
          </div>

          {/* 2-Column Photo Previews */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {dest.previewImages.map(({ src, alt }, i) => (
              <div
                key={i}
                style={{
                  borderRadius: 14,
                  overflow: 'hidden',
                  height: 105,
                  backgroundColor: '#E8DFD7',
                }}
              >
                <img
                  src={src}
                  alt={alt}
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
            ))}
          </div>

          {/* Full-width "Find tours" CTA Button */}
          <button
            onClick={() => navigate(`/planner?destination=${encodeURIComponent(dest.name)}`)}
            style={{
              width: '100%',
              backgroundColor: '#0E1318',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: 9999,
              padding: '14px 0',
              fontSize: '0.85rem',
              fontWeight: 600,
              fontFamily: 'inherit',
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(14,19,24,0.25)',
              transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'translateY(-1px)';
              e.currentTarget.style.boxShadow = '0 8px 24px rgba(14,19,24,0.38)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 16px rgba(14,19,24,0.25)';
            }}
          >
            Find tours
          </button>
        </div>
      </div>
    </div>
  );
}
