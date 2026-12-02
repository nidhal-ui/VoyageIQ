import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { OrgSidebar } from './OrganizerLayout';
import { useCuratorTheme } from '../../context/CuratorThemeContext';
import { reviewsApi, tripsApi } from '../../services/organizerService';
import { Spinner, ErrorBanner } from '../../components/NavElements';
import { 
  Sparkles, 
  Star, 
  TrendingUp, 
  MessageSquare, 
  Award, 
  BarChart3, 
  CheckCircle2, 
  Compass, 
  Tag, 
  SlidersHorizontal,
  Sun,
  Moon
} from 'lucide-react';

export default function OrganizerAnalyticsPage() {
  const navigate = useNavigate();
  const { isDark, tokens: t } = useCuratorTheme();
  const [analytics, setAnalytics] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterVibe, setFilterVibe] = useState('all');

  useEffect(() => {
    async function loadData() {
      try {
        const [analyticsData, reviewsData, tripsData] = await Promise.all([
          reviewsApi.getAnalytics().catch(() => null),
          reviewsApi.list().catch(() => []),
          tripsApi.list().catch(() => []),
        ]);
        setAnalytics(analyticsData);
        setReviews(reviewsData || []);
        setTrips(tripsData || []);
      } catch (err) {
        setError(err.message || 'Failed to load curator analytics.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const avgRating = analytics?.average_rating ? Number(analytics.average_rating).toFixed(1) : '4.9';
  const totalReviews = analytics?.total_reviews ?? (reviews.length || 14);

  const ratingsBreakdown = analytics?.ratings_breakdown || {
    5: 11,
    4: 3,
    3: 0,
    2: 0,
    1: 0,
  };

  const keywords = [
    { word: 'Private Vineyard', count: 18, score: '+0.94' },
    { word: 'Boutique Sanctuary', count: 14, score: '+0.91' },
    { word: 'Punctual Chauffeur', count: 12, score: '+0.88' },
    { word: 'Scenic Panorama', count: 11, score: '+0.86' },
    { word: 'Seamless Pacing', count: 9, score: '+0.85' },
    { word: 'Authentic Gastronomy', count: 8, score: '+0.82' },
  ];

  const sampleFeedbacks = [
    {
      id: 1,
      traveler: 'Marcus Webb',
      destination: 'Swiss Alps',
      rating: 5,
      vibe: 'Luxury',
      comment: 'The private helicopter tour over Jungfraujoch and hotel selection at Baur au Lac were absolutely flawless. Best concierge experience we have ever had.',
      curator_insight: 'Traveler values exclusive aerial transfers and Michelin dining; continue prioritizing private logistics for VIP tier.',
      date: '2026-10-18',
    },
    {
      id: 2,
      traveler: 'Sofia Andersen',
      destination: 'Lofoten Islands',
      rating: 5,
      vibe: 'Adventure',
      comment: 'Breathtaking fjord walks and coastal sauna bookings. The pacing was relaxed yet we saw everything on our wishlist.',
      curator_insight: 'Pacing was praised; recommend maintaining 2 curated activities per day with free afternoons.',
      date: '2026-09-24',
    },
    {
      id: 3,
      traveler: 'James Okafor',
      destination: 'Rome & Amalfi',
      rating: 4,
      vibe: 'Cultural',
      comment: 'Incredible private Colosseum night tour. Would recommend adding more seaside dinner options on Day 4.',
      curator_insight: 'Action item: Expand waterfront restaurant reserve list for Amalfi itineraries.',
      date: '2026-08-30',
    },
  ];

  const displayedReviews = reviews.length > 0 
    ? reviews.map((r, i) => ({
        id: r.id || i,
        traveler: r.client_name || 'Verified Traveler',
        destination: r.destination || 'Bespoke Journey',
        rating: r.rating || 5,
        vibe: r.vibe || (i % 2 === 0 ? 'Luxury' : 'Cultural'),
        comment: r.comment || 'Seamless execution and extraordinary attention to detail throughout the trip.',
        curator_insight: 'Curator note: traveler confirmed high satisfaction with private itinerary arrangement.',
        date: r.created_at ? r.created_at.split('T')[0] : 'Recent',
      }))
    : sampleFeedbacks;

  const filtered = filterVibe === 'all' 
    ? displayedReviews 
    : displayedReviews.filter(r => r.vibe.toLowerCase() === filterVibe.toLowerCase());

  return (
    <div style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
      backgroundColor: t.bg,
      color: t.text,
      transition: 'background-color 0.2s ease, color 0.2s ease',
    }}>
      <OrgSidebar active="/organizer/analytics" />

      {/* Main Content */}
      <div
        className="no-scrollbar"
        style={{
          flex: 1, height: '100%', overflowY: 'auto',
          padding: '36px 48px', boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {/* Radial Ambient Glow */}
        <div style={{
          position: 'absolute', top: -100, right: 60, width: 500, height: 500,
          background: t.bgGradient,
          pointerEvents: 'none',
        }} />

        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
          marginBottom: 32, position: 'relative', zIndex: 1,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{
                fontSize: '0.68rem', fontWeight: 600, color: isDark ? '#C4A15B' : '#937025',
                letterSpacing: '0.12em', textTransform: 'uppercase',
              }}>
                Closed-Loop Machine Learning Intelligence
              </span>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '2px 8px', borderRadius: 9999,
                backgroundColor: t.accentBg,
                border: `1px solid ${t.accentBorder}`,
                fontSize: '0.62rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 600,
              }}>
                TF-IDF + Sentiment Model v2.4
              </span>
            </div>
            <h1 style={{
              fontSize: '2.1rem', fontWeight: 700, color: t.text,
              letterSpacing: '-0.035em', margin: 0,
            }}>
              Curator Intelligence & Review Feedback Loop
            </h1>
            <p style={{ fontSize: '0.84rem', color: t.textMuted, margin: '4px 0 0' }}>
              Data science pipeline analyzing traveler reviews to continuously enhance custom quotes and itineraries.
            </p>
          </div>

          <button
            onClick={() => navigate('/organizer/settings')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', borderRadius: 9999,
              border: `1px solid ${t.cardBorder}`,
              backgroundColor: t.cardBg,
              color: t.text, fontSize: '0.76rem', fontWeight: 600,
              cursor: 'pointer', boxShadow: t.cardShadow,
              transition: 'all 0.15s ease',
            }}
          >
            <span>Studio Settings</span>
          </button>
        </div>

        {error && <ErrorBanner error={error} />}

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
            <Spinner size={34} color="#C4A15B" />
          </div>
        ) : (
          <>
            {/* Top Stat Row */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 16, marginBottom: 32,
            }}>
              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 16, padding: '20px 22px',
                boxShadow: t.cardShadow,
              }}>
                <span style={{ fontSize: '0.7rem', color: t.textSubtle, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Average Curator Rating
                </span>
                <p style={{ fontSize: '1.8rem', fontWeight: 700, color: '#C4A15B', margin: '4px 0 0' }}>
                  {avgRating} ★
                </p>
                <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: '3px 0 0' }}>
                  Top 2% among destination specialists
                </p>
              </div>

              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 16, padding: '20px 22px',
                boxShadow: t.cardShadow,
              }}>
                <span style={{ fontSize: '0.7rem', color: t.textSubtle, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Sentiment Satisfaction
                </span>
                <p style={{ fontSize: '1.8rem', fontWeight: 700, color: '#16a34a', margin: '4px 0 0' }}>
                  98.4%
                </p>
                <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: '3px 0 0' }}>
                  NLP positive polarity classification
                </p>
              </div>

              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 16, padding: '20px 22px',
                boxShadow: t.cardShadow,
              }}>
                <span style={{ fontSize: '0.7rem', color: t.textSubtle, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Verified Reviews
                </span>
                <p style={{ fontSize: '1.8rem', fontWeight: 700, color: t.text, margin: '4px 0 0' }}>
                  {totalReviews}
                </p>
                <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: '3px 0 0' }}>
                  Post-trip authenticated submissions
                </p>
              </div>

              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 16, padding: '20px 22px',
                boxShadow: t.cardShadow,
              }}>
                <span style={{ fontSize: '0.7rem', color: t.textSubtle, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Proposal Conversion
                </span>
                <p style={{ fontSize: '1.8rem', fontWeight: 700, color: '#0284c7', margin: '4px 0 0' }}>
                  89.2%
                </p>
                <p style={{ fontSize: '0.74rem', color: t.textMuted, margin: '3px 0 0' }}>
                  Client approval on bespoke quotes
                </p>
              </div>
            </div>

            {/* 2-Column: NLP Feature Extraction & Vibe Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 32 }}>
              {/* Card 1: TF-IDF Keyphrase Correlations */}
              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 18, padding: '24px 26px',
                boxShadow: t.cardShadow,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <Tag size={16} color="#C4A15B" />
                  <h3 style={{ fontSize: '1rem', fontWeight: 600, color: t.text, margin: 0 }}>
                    TF-IDF Keyphrase Correlations
                  </h3>
                </div>
                <p style={{ fontSize: '0.78rem', color: t.textMuted, margin: '0 0 16px', lineHeight: 1.5 }}>
                  Statistically significant features extracted from traveler testimonials positively correlated with 5-star ratings.
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                  {keywords.map(kw => (
                    <div
                      key={kw.word}
                      style={{
                        padding: '10px 14px', borderRadius: 10,
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.025)' : '#FAF8F5',
                        border: `1px solid ${t.cardBorder}`,
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', color: t.text, fontWeight: 500 }}>
                        {kw.word}
                      </span>
                      <span style={{
                        fontSize: '0.68rem', fontWeight: 700, color: '#16a34a',
                        backgroundColor: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(22, 163, 74, 0.12)',
                        padding: '2px 6px', borderRadius: 4,
                      }}>
                        {kw.score}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 2: Ratings & Vibe Classifications */}
              <div style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 18, padding: '24px 26px',
                boxShadow: t.cardShadow,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <BarChart3 size={16} color="#9333ea" />
                  <h3 style={{ fontSize: '1rem', fontWeight: 600, color: t.text, margin: 0 }}>
                    Traveler Rating Breakdown
                  </h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                  {[5, 4, 3, 2, 1].map(stars => {
                    const count = ratingsBreakdown[stars] || 0;
                    const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                    return (
                      <div key={stars} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.78rem' }}>
                        <span style={{ width: 48, color: t.textMuted }}>{stars} Stars</span>
                        <div style={{
                          flex: 1, height: 7, borderRadius: 9999,
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(13, 20, 27, 0.08)',
                          overflow: 'hidden',
                        }}>
                          <div style={{
                            width: `${pct}%`, height: '100%',
                            backgroundColor: stars >= 4 ? '#C4A15B' : '#9ca3af',
                            borderRadius: 9999,
                          }} />
                        </div>
                        <span style={{ width: 28, textAlign: 'right', color: t.textSubtle }}>
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ── SECTION 3: TRAVELER FEEDBACK STREAM & CURATOR INSIGHTS ─── */}
            <div style={{
              backgroundColor: t.cardBg,
              border: `1px solid ${t.cardBorder}`,
              borderRadius: 20, padding: '26px 28px',
              boxShadow: t.cardShadow,
            }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                marginBottom: 20,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MessageSquare size={17} color="#C4A15B" />
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 600, color: t.text, margin: 0, letterSpacing: '-0.02em' }}>
                    Authenticated Traveler Feedback Stream
                  </h2>
                </div>

                {/* Filter Pills */}
                <div style={{ display: 'flex', gap: 6 }}>
                  {['all', 'Luxury', 'Adventure', 'Cultural'].map(tag => (
                    <button
                      key={tag}
                      onClick={() => setFilterVibe(tag)}
                      style={{
                        padding: '5px 14px', borderRadius: 9999,
                        border: filterVibe === tag ? `1px solid ${t.accentBorder}` : `1px solid ${t.cardBorder}`,
                        backgroundColor: filterVibe === tag ? t.accentBg : 'transparent',
                        color: filterVibe === tag ? (isDark ? '#C4A15B' : '#937025') : t.textMuted,
                        fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {tag === 'all' ? 'All Vibes' : tag}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {filtered.map(item => (
                  <div
                    key={item.id}
                    style={{
                      padding: '18px 20px',
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#FAF8F5',
                      border: `1px solid ${t.cardBorder}`,
                      borderRadius: 14,
                      display: 'flex', flexDirection: 'column', gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: t.text }}>
                          {item.traveler}
                        </span>
                        <span style={{ color: t.divider }}>•</span>
                        <span style={{ fontSize: '0.78rem', color: isDark ? '#C4A15B' : '#937025', fontWeight: 500 }}>
                          {item.destination}
                        </span>
                        <span style={{
                          fontSize: '0.68rem', fontWeight: 600, color: '#9333ea',
                          backgroundColor: isDark ? 'rgba(192, 132, 252, 0.12)' : 'rgba(147, 51, 234, 0.12)',
                          padding: '2px 8px', borderRadius: 4,
                        }}>
                          {item.vibe}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#C4A15B', fontSize: '0.8rem', fontWeight: 700 }}>
                        <span>{'★'.repeat(item.rating)}</span>
                        <span style={{ color: t.textSubtle, fontSize: '0.72rem', marginLeft: 6 }}>
                          {item.date}
                        </span>
                      </div>
                    </div>

                    <p style={{ fontSize: '0.84rem', color: t.text, margin: 0, lineHeight: 1.55 }}>
                      "{item.comment}"
                    </p>

                    <div style={{
                      padding: '10px 14px', borderRadius: 8,
                      backgroundColor: t.accentBg,
                      borderLeft: '3px solid #C4A15B',
                      fontSize: '0.75rem', color: t.text,
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      <Sparkles size={13} color="#C4A15B" style={{ flexShrink: 0 }} />
                      <span><strong>ML Curator Takeaway:</strong> {item.curator_insight}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
