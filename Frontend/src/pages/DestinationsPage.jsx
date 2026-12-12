import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Bookmark, Sun, Coffee, Compass, Zap, Calendar, User as UserIcon, ChevronDown, ChevronUp, Edit3, Trash2, MapPin } from 'lucide-react';
import { Logo, Hamburger, BottomLeftRoutes, Spinner, BrandEmblem } from '../components/NavElements';
import MaterialStarRating from '../components/MaterialStarRating';
import {
  getRecommendations,
  searchPlaces,
  submitTripReview,
  updateTripReview,
  deleteTripReview,
  getMyReviews,
  getDestinationReviews,
  getCommunityPlans,
} from '../services/plannerService';
import { useAuth } from '../context/AuthContext';
import { getSavedTours, fetchSavedTours, isTourSaved, toggleSaveTour } from '../services/savedService';
import { formatCurrencyAmount, formatPriceFromUsd } from '../utils/locationCurrency';
import {
  getReviewPacingOptions,
  getAtmospherePrompts,
  formatReviewText,
  parseReviewText,
} from '../utils/travelTaxonomy';

/* ── 5 Featured Destination Examples ─────────────────────────────────── */
const FEATURED_REFERENCE_TOURS = [
  {
    id: 'switzerland',
    name: 'Switzerland',
    location: 'Jungfrau & Lake Brienz',
    price: '$3200 / person',
    image: 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=800&auto=format&fit=crop',
    rating: 4.9,
    reviews_count: 4890,
    category: 'mountains',
    score: 98,
    collaborative_signal: '14 travelers with similar tastes planned this',
    isDetailAvailable: true,
  },
  {
    id: 'lofoten',
    name: 'Lofoten Islands, Norway',
    location: 'Nordland, Norway',
    price: '$1800 / person',
    image: 'https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=800&auto=format&fit=crop',
    rating: 4.9,
    reviews_count: 3120,
    category: 'coastal',
    score: 96,
    collaborative_signal: 'Popular with nature & road-trip travelers',
  },
  {
    id: 'serengeti',
    name: 'Serengeti National Park, Tanzania',
    location: 'Mara Region, Tanzania',
    price: '$2400 / person',
    image: 'https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=800&auto=format&fit=crop',
    rating: 4.8,
    reviews_count: 2980,
    category: 'safari',
    score: 95,
    collaborative_signal: '9 wildlife travelers planned trips here',
  },
  {
    id: 'algarve',
    name: 'Algarve Coast, Portugal',
    location: 'Faro District, Portugal',
    price: '$1200 / person',
    image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=800&auto=format&fit=crop',
    rating: 4.7,
    reviews_count: 3110,
    category: 'coastal',
    score: 92,
    collaborative_signal: 'Great coastal getaway for relaxed trips',
  },
  {
    id: 'isle-of-skye',
    name: 'Isle of Skye, Scotland',
    location: 'Highlands, Scotland',
    price: '$1500 / person',
    image: 'https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=800&auto=format&fit=crop',
    rating: 4.8,
    reviews_count: 2640,
    category: 'mountains',
    score: 94,
    collaborative_signal: '7 travelers exploring Highlands & castles',
  },
];

function getPlacePrice(item, targetCurrency = null) {
  if (item.price) {
    if (targetCurrency && targetCurrency !== 'USD') {
      const m = String(item.price).match(/\$\s*(\d[\d,]*)/);
      if (m) {
        const usdAmt = Number(m[1].replace(/,/g, ''));
        if (usdAmt > 0) return formatPriceFromUsd(usdAmt, targetCurrency);
      }
    }
    return item.price;
  }
  if (item.price_level && !isNaN(Number(item.price_level))) {
    const usdAmt = Math.max(1, Number(item.price_level)) * 650;
    return targetCurrency ? formatPriceFromUsd(usdAmt, targetCurrency) : `$${usdAmt} / person`;
  }
  let hash = 0;
  const str = item.name || 'voyageiq';
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const base = 1400 + (Math.abs(hash) % 12) * 100;
  return targetCurrency ? formatPriceFromUsd(base, targetCurrency) : `$${base} / person`;
}

function PacingIcon({ name, size = 18, color = '#0D141B' }) {
  const icons = { Sun, Coffee, Compass, Zap };
  const Comp = icons[name] || Compass;
  return <Comp size={size} color={color} />;
}

export default function DestinationsPage({ onMenuOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const carouselRef = useRef(null);
  const isMouseDownRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const hasMovedRef = useRef(false);
  const [isMouseDown, setIsMouseDown] = useState(false);

  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab')) return p.get('tab');
    }
    return 'for_you';
  });
  const [savedTours, setSavedTours] = useState(() => getSavedTours());
  const [recommendations, setRecommendations] = useState([]);
  const [userHomeLocation, setUserHomeLocation] = useState(null);
  const [userHomeCurrency, setUserHomeCurrency] = useState(null);
  const [travelMonth, setTravelMonth] = useState('');
  const [targetMonthLabel, setTargetMonthLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Fetch user's saved curations from PostgreSQL backend on mount
  useEffect(() => {
    fetchSavedTours().then((tours) => {
      if (tours) setSavedTours(tours);
    }).catch(() => {});
  }, []);

  // Keep saved tours synchronized with localStorage & cross-component events
  useEffect(() => {
    function onSavedChanged(e) {
      if (e.detail?.tours) {
        setSavedTours(e.detail.tours);
      } else {
        setSavedTours(getSavedTours());
      }
    }
    window.addEventListener('voyageiq:saved-changed', onSavedChanged);
    return () => window.removeEventListener('voyageiq:saved-changed', onSavedChanged);
  }, []);

  const categories = useMemo(() => [
    { id: 'for_you', label: 'Picked for You' },
    { id: 'saved', label: `Saved (${savedTours.length})` },
    { id: 'popular', label: 'Popular Spots' },
    { id: 'mountains', label: 'Mountains & Lakes' },
    { id: 'coastal', label: 'Coasts & Islands' },
    { id: 'cultural', label: 'Culture & Cities' },
    { id: 'safari', label: 'Nature & Wildlife' },
  ], [savedTours.length]);

  function handleTabClick(tabId) {
    setActiveTab(tabId);
    const newSearch = tabId === 'for_you' ? '' : `?tab=${tabId}`;
    navigate({ pathname: '/destinations', search: newSearch }, { replace: true });
  }

  // Interactive Modals & Community Data
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [myReviews, setMyReviews] = useState([]);
  const [placeCommunityReviews, setPlaceCommunityReviews] = useState([]);
  const [placeCommunityPlans, setPlaceCommunityPlans] = useState([]);
  const [loadingPlaceCommunity, setLoadingPlaceCommunity] = useState(false);
  const [expandedPlanId, setExpandedPlanId] = useState(null);

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewPlace, setReviewPlace] = useState(null);

  // Review Form State (Rating starts at 0 for fresh reviews!)
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [reviewStep, setReviewStep] = useState(1);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewFeel, setReviewFeel] = useState('');
  const [reviewPace, setReviewPace] = useState('');
  const [reviewTips, setReviewTips] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState(null);
  const [deletingReviewId, setDeletingReviewId] = useState(null);

  // Load user's own reviews when authenticated so we know what they already reviewed
  useEffect(() => {
    if (isAuthenticated) {
      getMyReviews()
        .then((res) => setMyReviews(Array.isArray(res) ? res : []))
        .catch(() => setMyReviews([]));
    } else {
      setMyReviews([]);
    }
  }, [isAuthenticated]);

  // Helper to find existing review by current user for a place
  function findMyReviewForPlace(place) {
    if (!place || !myReviews.length) return null;
    const pName = (place.name || '').trim().toLowerCase();
    return (
      myReviews.find((r) => {
        const rDest = (r.destination || '').trim().toLowerCase();
        return rDest === pName || rDest.includes(pName) || pName.includes(rDest);
      }) || null
    );
  }

  // Load community reviews & plans whenever user opens a destination modal
  useEffect(() => {
    if (!selectedPlace) {
      setPlaceCommunityReviews([]);
      setPlaceCommunityPlans([]);
      setExpandedPlanId(null);
      return;
    }
    let cancelled = false;
    setLoadingPlaceCommunity(true);
    Promise.all([
      getDestinationReviews(selectedPlace.name).catch(() => []),
      getCommunityPlans(selectedPlace.name).catch(() => []),
    ])
      .then(([revs, plans]) => {
        if (cancelled) return;
        setPlaceCommunityReviews(Array.isArray(revs) ? revs : []);
        setPlaceCommunityPlans(Array.isArray(plans) ? plans : []);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlaceCommunity(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPlace]);

  useEffect(() => {
    // Check if query param specifies tab
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'saved') {
      setActiveTab('saved');
    } else if (tabParam) {
      setActiveTab(tabParam);
    }
    loadMultiSourceRecommendations();
  }, [location.search]);

  async function loadMultiSourceRecommendations(query = '', monthOverride = travelMonth) {
    setLoading(true);
    try {
      const mVal = monthOverride ? Number(monthOverride) : null;
      if (query.trim()) {
        const res = await getRecommendations(query.trim(), null, mVal);
        setRecommendations(res.places || []);
        if (res?.target_month_label) setTargetMonthLabel(res.target_month_label);
      } else {
        const res = await getRecommendations('', null, mVal);
        setRecommendations(res.places || []);
        setUserHomeLocation(res?.user_home_location || null);
        setUserHomeCurrency(res?.user_home_currency || null);
        if (res?.target_month_label) setTargetMonthLabel(res.target_month_label);
      }
    } catch (err) {
      console.warn('Fallback to signature collection:', err);
      setRecommendations([]);
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(e) {
    e.preventDefault();
    loadMultiSourceRecommendations(searchQuery, travelMonth);
  }

  function handleTravelMonthChange(nextMonth) {
    setTravelMonth(nextMonth);
    loadMultiSourceRecommendations(searchQuery, nextMonth);
  }

  // Filter items based on activeTab
  const displayedItems = React.useMemo(() => {
    if (activeTab === 'saved') {
      return savedTours;
    }

    if (activeTab === 'popular') {
      return FEATURED_REFERENCE_TOURS;
    }

    if (activeTab === 'for_you') {
      // Prioritize live Tri-Source recommendations combined with signature collection
      if (recommendations.length > 0) return recommendations;
      return FEATURED_REFERENCE_TOURS;
    }

    // Filter by keyword / category
    const catKeywords = {
      mountains: ['mountain', 'alps', 'swiss', 'munnar', 'hike', 'glacial', 'banff', 'skye'],
      coastal: ['coast', 'beach', 'sea', 'ocean', 'algarve', 'amalfi', 'island', 'lake', 'fjord', 'norway'],
      cultural: ['cultural', 'temple', 'rome', 'kyoto', 'ancient', 'historic', 'city', 'art'],
      safari: ['safari', 'wildlife', 'serengeti', 'tanzania', 'nature', 'plains'],
    };

    const keywords = catKeywords[activeTab] || [];
    const pool = [...recommendations, ...FEATURED_REFERENCE_TOURS];
    
    // Deduplicate by name
    const seen = new Set();
    return pool.filter((item) => {
      const lower = `${item.name} ${item.address || ''} ${item.editorial_summary || ''} ${item.primary_type || ''}`.toLowerCase();
      const matches = keywords.some((kw) => lower.includes(kw));
      if (matches && !seen.has(item.name)) {
        seen.add(item.name);
        return true;
      }
      return false;
    });
  }, [activeTab, recommendations]);

  function handleCardClick(item) {
    if (hasMovedRef.current) return;
    if (item.id === 'switzerland') {
      navigate('/destination/switzerland');
    } else {
      setSelectedPlace(item);
    }
  }

  function openReviewModal(place, existingReview = null) {
    const matched = existingReview || findMyReviewForPlace(place);
    setReviewPlace(place);
    setReviewError('');
    setReviewSuccess(false);
    setReviewStep(1);
    setConfirmDeleteReviewId(null);

    if (matched) {
      const parsed = parseReviewText(matched.review_text || '');
      const pacingOpts = getReviewPacingOptions(place);
      const matchedPace = pacingOpts.find((o) => o.id === parsed.pace)?.id || parsed.pace || pacingOpts[1].id;
      setEditingReviewId(matched.id);
      setReviewRating(matched.rating || 5);
      setReviewFeel(parsed.feel || '');
      setReviewPace(matchedPace);
      setReviewTips(parsed.tips || '');
    } else {
      const pacingOpts = getReviewPacingOptions(place);
      setEditingReviewId(null);
      setReviewRating(0); // Start unrated so user actively chooses stars!
      setReviewFeel('');
      setReviewPace(pacingOpts[1].id);
      setReviewTips('');
    }
    setReviewModalOpen(true);
  }

  async function handleDeleteReview(reviewId) {
    if (!reviewId || deletingReviewId) return;
    setDeletingReviewId(reviewId);
    setReviewError('');
    try {
      await deleteTripReview(reviewId);
      setMyReviews((prev) => prev.filter((r) => r.id !== reviewId));
      setPlaceCommunityReviews((prev) => prev.filter((r) => r.id !== reviewId));
      setConfirmDeleteReviewId(null);
      if (editingReviewId === reviewId) {
        setReviewModalOpen(false);
        setEditingReviewId(null);
      }
      loadMultiSourceRecommendations();
    } catch (err) {
      console.error('Failed to delete review:', err);
      setReviewError(err.message || 'Could not delete your review.');
    } finally {
      setDeletingReviewId(null);
    }
  }

  async function handleReviewSubmit(e) {
    if (e) e.preventDefault();
    if (!reviewPlace) return;
    if (!reviewRating || reviewRating < 1) {
      setReviewError('Please choose a star rating first.');
      setReviewStep(1);
      return;
    }

    setSubmittingReview(true);
    setReviewError('');
    try {
      const combinedReview = formatReviewText({
        feel: reviewFeel,
        pace: reviewPace,
        tips: reviewTips,
      });

      if (editingReviewId) {
        await updateTripReview(editingReviewId, {
          destination: reviewPlace.name,
          rating: reviewRating,
          review_text: combinedReview,
        });
      } else {
        await submitTripReview({
          destination: reviewPlace.name,
          rating: reviewRating,
          review_text: combinedReview,
        });
      }

      // Refresh user's reviews and community reviews immediately
      const [updatedMine, updatedDestRevs] = await Promise.all([
        getMyReviews().catch(() => null),
        getDestinationReviews(reviewPlace.name).catch(() => null),
      ]);
      if (Array.isArray(updatedMine)) setMyReviews(updatedMine);
      if (Array.isArray(updatedDestRevs)) setPlaceCommunityReviews(updatedDestRevs);

      setReviewSuccess(true);
      setTimeout(() => {
        setReviewModalOpen(false);
        loadMultiSourceRecommendations();
      }, 1500);
    } catch (err) {
      console.error('Failed to submit review:', err);
      setReviewError(err.message || 'Could not save your review. Please make sure you are signed in.');
    } finally {
      setSubmittingReview(false);
    }
  }

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  function handleCarouselScroll() {
    if (carouselRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
      setCanScrollLeft(scrollLeft > 12);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 12);
    }
  }

  function scrollCarousel(direction) {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({
        left: direction === 'left' ? -340 : 340,
        behavior: 'smooth',
      });
      setTimeout(handleCarouselScroll, 320);
    }
  }

  // Click-and-hold drag to scroll functionality
  const handleCarouselMouseDown = (e) => {
    if (e.button !== 0) return; // Only primary mouse button
    if (!carouselRef.current) return;
    isMouseDownRef.current = true;
    hasMovedRef.current = false;
    startXRef.current = e.pageX;
    startScrollLeftRef.current = carouselRef.current.scrollLeft;
    setIsMouseDown(true);
  };

  useEffect(() => {
    const handleWindowMouseMove = (e) => {
      if (!isMouseDownRef.current || !carouselRef.current) return;
      const dx = e.pageX - startXRef.current;
      if (Math.abs(dx) > 4) {
        hasMovedRef.current = true;
        e.preventDefault();
        carouselRef.current.scrollLeft = startScrollLeftRef.current - dx;
        handleCarouselScroll();
      }
    };

    const handleWindowMouseUp = () => {
      if (isMouseDownRef.current) {
        isMouseDownRef.current = false;
        setIsMouseDown(false);
        // Delay resetting hasMovedRef slightly so card onClick can ignore dragged release
        setTimeout(() => {
          hasMovedRef.current = false;
        }, 60);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    window.addEventListener('resize', handleCarouselScroll);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('resize', handleCarouselScroll);
    };
  }, []);

  useEffect(() => {
    handleCarouselScroll();
  }, [displayedItems]);

  // Clean CSS mask fading: softly fades edges to transparency without any opaque/muddy color overlays
  const getCarouselMask = () => {
    if (canScrollLeft && canScrollRight) {
      return 'linear-gradient(to right, transparent 0%, black 48px, black calc(100% - 72px), transparent 100%)';
    }
    if (canScrollRight) {
      return 'linear-gradient(to right, black 0%, black calc(100% - 72px), transparent 100%)';
    }
    if (canScrollLeft) {
      return 'linear-gradient(to right, transparent 0%, black 48px, black 100%)';
    }
    return 'none';
  };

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
      {/* ── INNER CREAM WINDOW CONTAINER ─────────────────────────────── */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          maxWidth: 1600,
          maxHeight: 960,
          borderRadius: 28,
          overflow: 'hidden',
          backgroundColor: '#F2EBE4', // Branding warm cream
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 32px 84px rgba(0,0,0,0.22), 0 10px 30px rgba(0,0,0,0.12)',
        }}
      >
        {/* ── TOP HEADER ──────────────────────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '34px 44px 0',
            flexShrink: 0,
            zIndex: 20,
          }}
        >
          <Logo showName={false} size={28} />
          <Hamburger onOpen={onMenuOpen} light={false} />
        </div>

        {/* ── "| Find your tour" & SEARCH HEADER ──────────────────────── */}
        <div style={{ padding: '20px 44px 0', flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 16,
              marginBottom: 16,
            }}
          >
            <h1
              style={{
                fontSize: 'clamp(2.6rem, 5.2vw, 4.5rem)',
                fontWeight: 300,
                color: 'rgba(13,20,27,0.3)', // Signature subtle cursor tint matching design reference
                letterSpacing: '-0.04em',
                lineHeight: 1,
                margin: 0,
              }}
            >
              | Find your tour
            </h1>

            {/* Quick Search Bar & Travel Month Seasonal Filter */}
            <form onSubmit={handleSearch} style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 540, flexWrap: 'wrap' }}>
              <select
                aria-label="Travel month for seasonal recommendations"
                value={travelMonth}
                onChange={(e) => handleTravelMonthChange(e.target.value)}
                style={{
                  padding: '9px 14px',
                  borderRadius: 9999,
                  border: '1px solid rgba(13,20,27,0.14)',
                  backgroundColor: 'rgba(255,255,255,0.82)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#0D141B',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="">{targetMonthLabel ? `Season: ${targetMonthLabel} (Now)` : 'Season: This Month'}</option>
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((mName, idx) => (
                  <option key={mName} value={String(idx + 1)}>
                    Travel in {mName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Filter by country, vibe, or city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  flex: '1 1 200px',
                  padding: '9px 18px',
                  borderRadius: 9999,
                  border: '1px solid rgba(13,20,27,0.14)',
                  backgroundColor: 'rgba(255,255,255,0.7)',
                  fontSize: '0.82rem',
                  color: '#0D141B',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                style={{
                  backgroundColor: '#0D141B',
                  color: '#FFFFFF',
                  borderRadius: 9999,
                  padding: '9px 18px',
                  border: 'none',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Search
              </button>
            </form>
          </div>

          {/* Category Tabs & Carousel Controls */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                gap: 8,
                overflowX: 'auto',
                paddingBottom: 8,
                alignItems: 'center',
                flex: 1,
                minWidth: 0,
              }}
              className="no-scrollbar"
            >
              {categories.map((cat) => {
                const isActive = activeTab === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => handleTabClick(cat.id)}
                    style={{
                      backgroundColor: isActive ? '#0D141B' : 'rgba(13,20,27,0.06)',
                      color: isActive ? '#FFFFFF' : '#0D141B',
                      border: 'none',
                      borderRadius: 9999,
                      padding: '7px 18px',
                      fontSize: '0.78rem',
                      fontWeight: isActive ? 600 : 500,
                      letterSpacing: '-0.01em',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
                      boxShadow: isActive ? '0 4px 14px rgba(13,20,27,0.18)' : 'none',
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.12)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)';
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Sleek Carousel Arrows */}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0, paddingBottom: 8 }}>
              <button
                type="button"
                onClick={() => scrollCarousel('left')}
                aria-label="Scroll tours left"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: '1px solid rgba(13,20,27,0.14)',
                  backgroundColor: 'rgba(255,255,255,0.7)',
                  color: '#0D141B',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  transition: 'all 0.18s ease',
                  userSelect: 'none',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#0D141B';
                  e.currentTarget.style.color = '#FFFFFF';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.7)';
                  e.currentTarget.style.color = '#0D141B';
                }}
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel('right')}
                aria-label="Scroll tours right"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: '1px solid rgba(13,20,27,0.14)',
                  backgroundColor: 'rgba(255,255,255,0.7)',
                  color: '#0D141B',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  transition: 'all 0.18s ease',
                  userSelect: 'none',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#0D141B';
                  e.currentTarget.style.color = '#FFFFFF';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.7)';
                  e.currentTarget.style.color = '#0D141B';
                }}
              >
                →
              </button>
            </div>
          </div>

          {userHomeLocation && activeTab === 'for_you' && !searchQuery.trim() && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              marginTop: 6,
              padding: '4px 12px',
              borderRadius: 9999,
              backgroundColor: 'rgba(255,255,255,0.72)',
              border: '1px solid rgba(13,20,27,0.08)',
              fontSize: '0.73rem',
              color: '#374151',
            }}>
              <MapPin size={12} color="#9A7835" />
              <span>
                Using your home in <strong style={{ color: '#0D141B' }}>{userHomeLocation}</strong>
                {userHomeCurrency ? ` · Local currency: ${userHomeCurrency}` : ''}
              </span>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  marginLeft: 4,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: '#0D141B',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>
            </div>
          )}
        </div>

        {/* ── MAIN CONTENT: FULL-WIDTH CAROUSEL WITH SMOOTH EDGE VIGNETTES ── */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            marginTop: 8,
          }}
        >
          {/* Dedicated Horizontal Carousel Container with Native Drag-to-Scroll & Smooth Edge Fading */}
          <div
            ref={carouselRef}
            onScroll={handleCarouselScroll}
            onMouseDown={handleCarouselMouseDown}
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              display: 'flex',
              alignItems: 'flex-start',
              overflowX: 'auto',
              overflowY: 'hidden',
              paddingLeft: 44,
              paddingRight: 64,
              paddingTop: 8,
              paddingBottom: 16,
              scrollBehavior: isMouseDown ? 'auto' : 'smooth',
              cursor: isMouseDown ? 'grabbing' : 'grab',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitMaskImage: getCarouselMask(),
              maskImage: getCarouselMask(),
            }}
            className="no-scrollbar"
          >
            {loading && activeTab === 'for_you' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '40px 0' }}>
                <Spinner size={24} />
                <span style={{ fontSize: '0.85rem', color: '#666' }}>
                  Finding great places based on your trip preferences...
                </span>
              </div>
            ) : displayedItems.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '40px 12px' }}>
                <p style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0D141B', margin: 0 }}>
                  {activeTab === 'saved' ? 'Nothing saved yet.' : 'No destinations matched your search.'}
                </p>
                <p style={{ fontSize: '0.85rem', color: '#666', margin: 0, maxWidth: 460, lineHeight: 1.5 }}>
                  {activeTab === 'saved'
                    ? 'Tap the bookmark icon on any trip you like to save it here for later.'
                    : 'Try another place name, keyword, or check out "Popular Spots".'}
                </p>
                {activeTab === 'saved' && (
                  <button
                    onClick={() => handleTabClick('popular')}
                    style={{
                      alignSelf: 'flex-start',
                      marginTop: 6,
                      backgroundColor: '#0D141B',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: 9999,
                      padding: '8px 18px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Browse Popular Spots →
                  </button>
                )}
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  gap: 22,
                  alignItems: 'flex-start',
                  paddingBottom: 12,
                }}
              >
                {displayedItems.map((item, idx) => {
                  const cover = item.cover_image || item.image || 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=800&auto=format&fit=crop';
                  const rating = item.google_places_rating || item.rating || 4.8;
                  const reviewsCount = item.google_reviews_count || item.reviews_count || item.user_rating_count || 1400;
                  const priceLabel = getPlacePrice(item, userHomeCurrency);
                  const collabSignal = item.collaborative_signal || 'Trending journey planned by similar travelers';
                  const quote = item.voyageiq_sample_review || item.voyageiq_review || (item.reviews_sample?.[0]?.text);

                  return (
                    <div
                      key={item.id || idx}
                      onClick={(e) => {
                        if (hasMovedRef.current) {
                          e.stopPropagation();
                          return;
                        }
                        handleCardClick(item);
                      }}
                      style={{
                        flexShrink: 0,
                        width: 252,
                        cursor: isMouseDown ? 'grabbing' : 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        transition: isMouseDown ? 'none' : 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                      }}
                      onMouseEnter={(e) => {
                        if (!isMouseDown) e.currentTarget.style.transform = 'translateY(-6px)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                      }}
                    >
                      {/* Visual Card Frame */}
                      <div
                        style={{
                          width: '100%',
                          height: 'clamp(190px, 19vw, 230px)',
                          borderRadius: 20,
                          overflow: 'hidden',
                          boxShadow: '0 12px 30px rgba(13,20,27,0.12)',
                          position: 'relative',
                          backgroundColor: '#E5DCD3',
                        }}
                      >
                        <img
                          src={cover}
                          alt={item.name}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            transition: 'transform 0.4s ease',
                          }}
                          draggable={false}
                          onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                          onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        />

                        {/* Top-Left: Bookmark / Wishlist Save Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSaveTour(item);
                          }}
                          aria-label={isTourSaved(item) ? "Remove from saved curations" : "Save this curated tour"}
                          title={isTourSaved(item) ? "Saved in your curations" : "Save to curations"}
                          style={{
                            position: 'absolute',
                            top: 10,
                            left: 10,
                            width: 28,
                            height: 28,
                            borderRadius: '50%',
                            backgroundColor: isTourSaved(item) ? '#0D141B' : 'rgba(255,255,255,0.92)',
                            backdropFilter: 'blur(6px)',
                            border: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
                            transition: 'transform 0.18s ease, background-color 0.18s ease',
                            zIndex: 3,
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.12)')}
                          onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                          <Bookmark
                            size={13}
                            fill={isTourSaved(item) ? '#F59E0B' : 'none'}
                            color={isTourSaved(item) ? '#F59E0B' : '#0D141B'}
                            strokeWidth={2.2}
                          />
                        </button>

                        {/* Top-Right: Rating Pill */}
                        <div
                          style={{
                            position: 'absolute',
                            top: 10,
                            right: 10,
                            backgroundColor: 'rgba(255,255,255,0.92)',
                            backdropFilter: 'blur(6px)',
                            borderRadius: 9999,
                            padding: '3px 9px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
                          }}
                        >
                          <span style={{ fontSize: '0.65rem', color: '#F59E0B' }}>★</span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#0D141B' }}>
                            {rating}
                          </span>
                          <span style={{ fontSize: '0.62rem', color: '#666', fontWeight: 400 }}>
                            ({reviewsCount > 999 ? `${(reviewsCount / 1000).toFixed(1)}k` : reviewsCount})
                          </span>
                        </div>

                        {/* Bottom Image Overlay: Collaborative Signal Tag (Clean, No Emojis) */}
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            left: 0,
                            right: 0,
                            padding: '16px 12px 8px',
                            background: 'linear-gradient(to top, rgba(13,20,27,0.85) 0%, rgba(13,20,27,0) 100%)',
                            color: '#FFFFFF',
                            fontSize: '0.66rem',
                            fontWeight: 500,
                            letterSpacing: '-0.01em',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {collabSignal}
                        </div>
                      </div>

                      {/* Card Description */}
                      <div>
                        <h3
                          style={{
                            fontSize: '0.9rem',
                            fontWeight: 600,
                            color: '#0D141B',
                            letterSpacing: '-0.015em',
                            margin: '0 0 2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.name}
                        </h3>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <p style={{ fontSize: '0.75rem', color: '#6B7280', margin: 0, fontWeight: 500 }}>
                            {priceLabel}
                          </p>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              color: '#0D141B',
                              fontWeight: 600,
                              textDecoration: 'underline',
                            }}
                          >
                            Explore →
                          </span>
                        </div>

                        {item.seasonal_badge && (
                          <div style={{ marginTop: 5 }}>
                            <span style={{
                              display: 'inline-block',
                              fontSize: '0.64rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 9999,
                              backgroundColor: item.seasonal_suitability === 'peak'
                                ? 'rgba(16,185,129,0.12)'
                                : (item.seasonal_suitability === 'caution' || item.seasonal_suitability === 'off_season')
                                  ? 'rgba(217,119,6,0.14)'
                                  : 'rgba(13,20,27,0.06)',
                              color: item.seasonal_suitability === 'peak'
                                ? '#065F46'
                                : (item.seasonal_suitability === 'caution' || item.seasonal_suitability === 'off_season')
                                  ? '#92400E'
                                  : '#374151',
                            }}>
                              {item.seasonal_badge}
                            </span>
                          </div>
                        )}

                        {/* Authentic Traveler Quote */}
                        {quote && (
                          <p
                            style={{
                              fontSize: '0.68rem',
                              color: '#555',
                              margin: '4px 0 0',
                              fontStyle: 'italic',
                              lineHeight: 1.35,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                          >
                            "{quote}"
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
                {/* End spacer so last card never awkwardly touches the right container boundary */}
                <div style={{ width: 32, flexShrink: 0 }} aria-hidden="true" />
              </div>
            )}
          </div>
        </div>

        {/* ── DEDICATED BOTTOM BAR: COLLAPSED ROUTE PILL & CURATED COUNTER ── */}
        <div
          style={{
            padding: '10px 44px 28px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            zIndex: 20,
          }}
        >
          {/* Collapsible routes pill: shows only active route, expands upwards on click */}
          <BottomLeftRoutes active="destinations" collapsed={true} />

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                fontSize: '0.72rem',
                color: 'rgba(13, 20, 27, 0.45)',
                fontWeight: 500,
                letterSpacing: '0.02em',
              }}
            >
              VoyageIQ · {displayedItems.length} {displayedItems.length === 1 ? 'Destination' : 'Destinations'}
            </span>
          </div>
        </div>
      </div>

      {/* ── DESTINATION INTELLIGENCE MODAL ───────────────────────────── */}
      {selectedPlace && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10001,
            backgroundColor: 'rgba(13,20,27,0.65)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            animation: 'pageEnter 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards',
          }}
          onClick={() => setSelectedPlace(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 720,
              backgroundColor: '#F2EBE4',
              borderRadius: 24,
              overflow: 'hidden',
              boxShadow: '0 32px 80px rgba(0,0,0,0.35)',
              fontFamily: "'Switzer', 'Inter', system-ui, sans-serif",
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Hero Banner */}
            <div style={{ position: 'relative', height: 220, width: '100%', flexShrink: 0, backgroundColor: '#1E2A36' }}>
              <img
                src={selectedPlace.cover_image || selectedPlace.image || 'https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=800&auto=format&fit=crop'}
                alt={selectedPlace.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'linear-gradient(to top, rgba(13,20,27,0.75) 0%, rgba(13,20,27,0.18) 55%, rgba(13,20,27,0.28) 100%)',
                  pointerEvents: 'none',
                }}
              />
              <button
                onClick={() => setSelectedPlace(null)}
                style={{
                  position: 'absolute',
                  top: 16,
                  right: 16,
                  backgroundColor: 'rgba(13,20,27,0.6)',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 9999,
                  width: 32,
                  height: 32,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1rem',
                }}
              >
                ✕
              </button>
              <div
                style={{
                  position: 'absolute',
                  bottom: 16,
                  left: 20,
                  color: '#FFFFFF',
                  textShadow: '0 2px 10px rgba(0,0,0,0.8)',
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                  <span
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.9)',
                      color: '#0D141B',
                      padding: '3px 10px',
                      borderRadius: 9999,
                      fontSize: '0.68rem',
                      fontWeight: 600,
                    }}
                  >
                    ★ {selectedPlace.google_places_rating || selectedPlace.rating || 4.8} Google Places
                  </span>
                </div>
                <h2 style={{ fontSize: '1.6rem', fontWeight: 600, margin: 0 }}>
                  {selectedPlace.name}
                </h2>
              </div>
            </div>

            {/* Modal Body: Real Community Insights, Reviews & Shared Plans */}
            <div className="no-scrollbar" style={{ padding: '24px 28px', overflowY: 'auto' }}>
              <p style={{ fontSize: '0.86rem', color: '#444', lineHeight: 1.6, margin: '0 0 18px' }}>
                {selectedPlace.editorial_summary || 'A favorite spot among travelers — see ratings, real trip plans, and honest reviews below.'}
              </p>

              {/* 3 Source Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 20 }}>
                {/* 1. Google Places Signal */}
                <div style={{ backgroundColor: 'rgba(255,255,255,0.75)', padding: 14, borderRadius: 14, border: '1px solid rgba(13,20,27,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#0D141B' }}>Google Rating</span>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: '#555', margin: 0, lineHeight: 1.45 }}>
                    Rated {selectedPlace.google_places_rating || selectedPlace.rating || 4.8} ★ across {(selectedPlace.google_reviews_count || selectedPlace.user_rating_count || 1800).toLocaleString()} reviews.
                  </p>
                </div>

                {/* 2. What Other Travelers Did */}
                <div style={{ backgroundColor: 'rgba(255,255,255,0.75)', padding: 14, borderRadius: 14, border: '1px solid rgba(13,20,27,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#0D141B' }}>Traveler Activity</span>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: '#555', margin: 0, lineHeight: 1.45 }}>
                    {selectedPlace.collaborative_signal || 'Popular pick among travelers with similar tastes.'}
                  </p>
                </div>

                {/* 3. Community Rating Snapshot */}
                <div style={{ backgroundColor: 'rgba(255,255,255,0.75)', padding: 14, borderRadius: 14, border: '1px solid rgba(13,20,27,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#0D141B' }}>Community Reviews</span>
                  </div>
                  <p style={{ fontSize: '0.75rem', color: '#555', margin: 0, lineHeight: 1.45 }}>
                    {placeCommunityReviews.length > 0
                      ? `${placeCommunityReviews.length} review${placeCommunityReviews.length > 1 ? 's' : ''} shared by real travelers here.`
                      : 'No traveler reviews yet — be the first to share!'}
                  </p>
                </div>
              </div>

              {/* Seasonal Fit Banner */}
              {selectedPlace.seasonal_advisory && (
                <div style={{
                  marginBottom: 18,
                  padding: '12px 16px',
                  borderRadius: 14,
                  backgroundColor: selectedPlace.seasonal_suitability === 'peak'
                    ? 'rgba(16,185,129,0.09)'
                    : (selectedPlace.seasonal_suitability === 'caution' || selectedPlace.seasonal_suitability === 'off_season')
                      ? 'rgba(217,119,6,0.1)'
                      : 'rgba(13,20,27,0.04)',
                  border: selectedPlace.seasonal_suitability === 'peak'
                    ? '1px solid rgba(16,185,129,0.22)'
                    : (selectedPlace.seasonal_suitability === 'caution' || selectedPlace.seasonal_suitability === 'off_season')
                      ? '1px solid rgba(217,119,6,0.25)'
                      : '1px solid rgba(13,20,27,0.08)',
                }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0D141B', marginBottom: 4 }}>
                    Seasonal Outlook · {selectedPlace.seasonal_badge || 'Current Month'}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: '#374151', lineHeight: 1.5 }}>
                    {selectedPlace.seasonal_advisory}
                  </p>
                </div>
              )}

              {/* Match Reasons List */}
              {selectedPlace.match_reasons && selectedPlace.match_reasons.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0D141B', margin: '0 0 8px' }}>
                    Why this fits your style:
                  </h4>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.76rem', color: '#555', lineHeight: 1.6 }}>
                    {selectedPlace.match_reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Community Reviews Section */}
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h4 style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
                    What Travelers Say ({placeCommunityReviews.length})
                  </h4>
                  {loadingPlaceCommunity && <Spinner size={14} />}
                </div>
                {placeCommunityReviews.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {placeCommunityReviews.slice(0, 4).map((rev) => (
                      <div
                        key={rev.id}
                        style={{
                          backgroundColor: rev.is_mine ? '#FFFFFF' : 'rgba(255,255,255,0.68)',
                          border: rev.is_mine ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.08)',
                          borderRadius: 14,
                          padding: '12px 14px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <UserIcon size={13} color="#6B7280" />
                            <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#0D141B' }}>
                              {rev.is_mine ? 'Your review' : (rev.author_name || 'Traveler')}
                            </span>
                            {rev.is_mine && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <button
                                  type="button"
                                  onClick={() => openReviewModal(selectedPlace, rev)}
                                  style={{
                                    background: 'rgba(13,20,27,0.07)',
                                    border: 'none',
                                    borderRadius: 9999,
                                    padding: '2px 8px',
                                    fontSize: '0.68rem',
                                    fontWeight: 600,
                                    color: '#0D141B',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                  }}
                                >
                                  <Edit3 size={10} /> Edit
                                </button>
                                {confirmDeleteReviewId === rev.id ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                    <button
                                      type="button"
                                      disabled={deletingReviewId === rev.id}
                                      onClick={() => handleDeleteReview(rev.id)}
                                      style={{
                                        background: '#DC2626',
                                        border: 'none',
                                        borderRadius: 9999,
                                        padding: '2px 8px',
                                        fontSize: '0.68rem',
                                        fontWeight: 600,
                                        color: '#FFFFFF',
                                        cursor: deletingReviewId === rev.id ? 'not-allowed' : 'pointer',
                                      }}
                                    >
                                      {deletingReviewId === rev.id ? 'Deleting...' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteReviewId(null)}
                                      style={{
                                        background: 'rgba(13,20,27,0.06)',
                                        border: 'none',
                                        borderRadius: 9999,
                                        padding: '2px 8px',
                                        fontSize: '0.68rem',
                                        fontWeight: 500,
                                        color: '#555',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReviewId(rev.id)}
                                    style={{
                                      background: 'rgba(220,38,38,0.08)',
                                      border: 'none',
                                      borderRadius: 9999,
                                      padding: '2px 8px',
                                      fontSize: '0.68rem',
                                      fontWeight: 600,
                                      color: '#B91C1C',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                    }}
                                  >
                                    <Trash2 size={10} /> Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#D97706' }}>
                            ★ {rev.rating || 5}.0
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.76rem', color: '#444', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                          {rev.review_text}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.76rem', color: '#6B7280' }}>
                    No community reviews for {selectedPlace.name} yet.
                  </p>
                )}
              </div>

              {/* Community Plans & Itineraries Section */}
              {placeCommunityPlans.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <h4 style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0D141B', margin: '0 0 10px' }}>
                    Plans Shared by Other Travelers ({placeCommunityPlans.length})
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {placeCommunityPlans.slice(0, 3).map((cPlan) => {
                      const isExpanded = expandedPlanId === cPlan.id;
                      return (
                        <div
                          key={cPlan.id}
                          style={{
                            backgroundColor: 'rgba(255,255,255,0.75)',
                            border: '1px solid rgba(13,20,27,0.08)',
                            borderRadius: 14,
                            overflow: 'hidden',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setExpandedPlanId(isExpanded ? null : cPlan.id)}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '11px 14px',
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <Calendar size={14} color="#0D141B" />
                              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0D141B' }}>
                                {cPlan.duration_days}-day trip by {cPlan.traveler_name}
                              </span>
                              {cPlan.budget ? (
                                <span style={{ fontSize: '0.7rem', color: '#6B7280' }}>
                                  · ~{formatCurrencyAmount(cPlan.budget, cPlan.currency || 'USD')}
                                </span>
                              ) : null}
                            </div>
                            {isExpanded ? <ChevronUp size={15} color="#6B7280" /> : <ChevronDown size={15} color="#6B7280" />}
                          </button>

                          {isExpanded && (
                            <div style={{ padding: '0 14px 12px', borderTop: '1px solid rgba(13,20,27,0.06)' }}>
                              {cPlan.days && cPlan.days.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 10 }}>
                                  {cPlan.days.map((d) => (
                                    <div key={d.day_number} style={{ fontSize: '0.74rem', color: '#444', lineHeight: 1.45 }}>
                                      <strong style={{ color: '#0D141B' }}>Day {d.day_number}: {d.title}</strong>
                                      {d.description && (
                                        <p style={{ margin: '2px 0 0', color: '#666', whiteSpace: 'pre-line' }}>
                                          {d.description}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p style={{ fontSize: '0.74rem', color: '#6B7280', margin: '8px 0 0' }}>
                                  Trip plan saved for {cPlan.destination}.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              {(() => {
                const existingMyRev = findMyReviewForPlace(selectedPlace);
                return (
                  <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', paddingTop: 12, borderTop: '1px solid rgba(13,20,27,0.08)' }}>
                    <button
                      onClick={() => openReviewModal(selectedPlace, existingMyRev)}
                      style={{
                        backgroundColor: 'rgba(13,20,27,0.08)',
                        color: '#0D141B',
                        border: 'none',
                        borderRadius: 12,
                        padding: '10px 18px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {existingMyRev ? (
                        <>
                          <Edit3 size={14} />
                          <span>Edit your review</span>
                        </>
                      ) : (
                        <span>Write a review</span>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setSelectedPlace(null);
                        navigate(`/planner?destination=${encodeURIComponent(selectedPlace.name)}`);
                      }}
                      style={{
                        backgroundColor: '#0D141B',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: 12,
                        padding: '10px 22px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        boxShadow: '0 4px 14px rgba(13,20,27,0.25)',
                      }}
                    >
                      Plan a trip here →
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── CLEAN LOOP POST-TRIP REVIEW WINDOW (WITH BACKGROUND IMAGE) ── */}
      {reviewModalOpen && reviewPlace && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10002,
            backgroundColor: 'rgba(13,20,27,0.7)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            animation: 'pageEnter 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards',
          }}
          onClick={() => setReviewModalOpen(false)}
        >
          {/* Outer Scenic Frame Window: Shows destination photograph behind the inner card */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 780,
              borderRadius: 28,
              overflow: 'hidden',
              boxShadow: '0 32px 90px rgba(0,0,0,0.5)',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: '#0D141B',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Background Image outside the window frame */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url(${reviewPlace.cover_image || reviewPlace.image})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                filter: 'brightness(0.4) saturate(1.2)',
                transform: 'scale(1.05)',
              }}
            />

            {/* Inner Window Review Content */}
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                backgroundColor: 'rgba(242, 235, 228, 0.94)',
                backdropFilter: 'blur(16px)',
                margin: 'clamp(14px, 2.5vw, 28px)',
                borderRadius: 20,
                padding: 'clamp(20px, 3vw, 32px)',
                boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
              }}
            >
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <BrandEmblem dark={false} size={20} />
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.06em', color: '#6B7280', textTransform: 'uppercase' }}>
                      {editingReviewId ? 'Edit Your Review' : 'Share Your Trip'}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.35rem', fontWeight: 600, color: '#0D141B', margin: 0, letterSpacing: '-0.02em' }}>
                    {reviewPlace.name}
                  </h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {editingReviewId && !reviewSuccess && (
                    confirmDeleteReviewId === editingReviewId ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          disabled={deletingReviewId === editingReviewId}
                          onClick={() => handleDeleteReview(editingReviewId)}
                          style={{
                            background: '#DC2626',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: 9999,
                            padding: '6px 12px',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            cursor: deletingReviewId === editingReviewId ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {deletingReviewId === editingReviewId ? 'Deleting...' : 'Yes, delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteReviewId(null)}
                          style={{
                            background: 'rgba(13,20,27,0.07)',
                            color: '#444',
                            border: 'none',
                            borderRadius: 9999,
                            padding: '6px 10px',
                            fontSize: '0.74rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteReviewId(editingReviewId)}
                        style={{
                          background: 'rgba(220,38,38,0.08)',
                          border: 'none',
                          borderRadius: 9999,
                          padding: '6px 12px',
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          color: '#B91C1C',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Trash2 size={12} /> Delete review
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen(false)}
                    aria-label="Close review modal"
                    style={{
                      background: 'rgba(13,20,27,0.06)',
                      border: 'none',
                      borderRadius: '50%',
                      width: 32,
                      height: 32,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1rem',
                      cursor: 'pointer',
                      color: '#0D141B',
                      transition: 'all 0.18s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.12)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.06)')}
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* 4-Step Progress Track */}
              {!reviewSuccess && (
                <div style={{ marginBottom: 22 }}>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    {[1, 2, 3, 4].map((s) => (
                      <div
                        key={s}
                        onClick={() => {
                          if (s < reviewStep) setReviewStep(s);
                        }}
                        style={{
                          flex: 1,
                          height: 4,
                          borderRadius: 9999,
                          backgroundColor: s <= reviewStep ? '#0D141B' : 'rgba(13,20,27,0.14)',
                          transition: 'all 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
                          cursor: s < reviewStep ? 'pointer' : 'default',
                        }}
                        title={`Step ${s}`}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Step {reviewStep} of 4 · {
                        reviewStep === 1 ? 'Your Rating' :
                        reviewStep === 2 ? 'Trip Pace' :
                        reviewStep === 3 ? 'Atmosphere & Vibe' :
                        'Tips & Summary'
                      }
                    </span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#0D141B' }}>
                      {reviewStep === 1 ? '25%' : reviewStep === 2 ? '50%' : reviewStep === 3 ? '75%' : '100%'}
                    </span>
                  </div>
                </div>
              )}

              {reviewSuccess ? (
                <div style={{ textAlign: 'center', padding: '48px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1 }}>
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: '50%',
                      backgroundColor: '#10B981',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.6rem',
                      fontWeight: 600,
                      marginBottom: 16,
                      boxShadow: '0 10px 28px rgba(16,185,129,0.35)',
                    }}
                  >
                    ✓
                  </div>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 600, color: '#0D141B', margin: '0 0 8px' }}>
                    {editingReviewId ? 'Your review has been updated!' : 'Thanks for sharing your trip!'}
                  </h3>
                  <p style={{ fontSize: '0.86rem', color: '#555', margin: '0 0 20px', maxWidth: 440, lineHeight: 1.55 }}>
                    Your notes on <strong>{reviewPlace.name}</strong> are saved and will help other travelers planning their visit.
                  </p>
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen(false)}
                    style={{
                      backgroundColor: '#0D141B',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: 9999,
                      padding: '9px 24px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Done
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  {reviewError && (
                    <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, backgroundColor: 'rgba(239, 68, 68, 0.1)', color: '#B91C1C', fontSize: '0.78rem', fontWeight: 500 }}>
                      {reviewError}
                    </div>
                  )}

                  {/* ── QUESTION 1: MATERIAL ROUNDED STAR RATING (STARTS UNRATED) ── */}
                  {reviewStep === 1 && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                        How was your trip to {reviewPlace.name}?
                      </h3>
                      <p style={{ fontSize: '0.82rem', color: '#555', margin: '0 0 20px', lineHeight: 1.5 }}>
                        Tap the stars below to give it an overall score.
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px 0' }}>
                        <MaterialStarRating
                          value={reviewRating}
                          onChange={(val) => {
                            setReviewRating(val);
                            setReviewError('');
                          }}
                          size={42}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 20 }}>
                        <button
                          type="button"
                          onClick={() => setReviewModalOpen(false)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#666',
                            fontSize: '0.8rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                            padding: '8px 12px',
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={reviewRating < 1}
                          onClick={() => setReviewStep(2)}
                          style={{
                            backgroundColor: reviewRating > 0 ? '#0D141B' : 'rgba(13,20,27,0.18)',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: 9999,
                            padding: '10px 24px',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            cursor: reviewRating > 0 ? 'pointer' : 'not-allowed',
                            boxShadow: reviewRating > 0 ? '0 4px 14px rgba(13,20,27,0.2)' : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            transition: 'all 0.2s ease',
                          }}
                        >
                          <span>Next: Pace</span>
                          <span>→</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ── QUESTION 2: CONTEXT-APPROPRIATE TRIP PACING ── */}
                  {reviewStep === 2 && (() => {
                    const contextPacingOptions = getReviewPacingOptions(reviewPlace);
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                          What pace suited {reviewPlace.name} best?
                        </h3>
                        <p style={{ fontSize: '0.82rem', color: '#555', margin: '0 0 16px', lineHeight: 1.5 }}>
                          Pick the speed that best matches how the days felt there.
                        </p>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 10 }}>
                          {contextPacingOptions.map((opt) => {
                            const isSelected = reviewPace === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setReviewPace(opt.id)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 14,
                                  padding: '14px 18px',
                                  borderRadius: 16,
                                  border: isSelected ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.12)',
                                  backgroundColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.65)',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  transition: 'all 0.18s ease',
                                  boxShadow: isSelected ? '0 6px 20px rgba(13,20,27,0.08)' : 'none',
                                }}
                              >
                                <div style={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: 10,
                                  backgroundColor: isSelected ? '#0D141B' : 'rgba(13,20,27,0.06)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}>
                                  <PacingIcon name={opt.iconName} size={17} color={isSelected ? '#FFFFFF' : '#0D141B'} />
                                </div>
                                <div style={{ flex: 1 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 }}>
                                    <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0D141B' }}>
                                      {opt.label}
                                    </span>
                                    {isSelected && (
                                      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#10B981', display: 'flex', alignItems: 'center', gap: 3 }}>
                                        ✓ Selected
                                      </span>
                                    )}
                                  </div>
                                  <p style={{ fontSize: '0.78rem', color: '#666', margin: 0, lineHeight: 1.45 }}>
                                    {opt.tagline}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 20 }}>
                          <button
                            type="button"
                            onClick={() => setReviewStep(1)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#666',
                              fontSize: '0.8rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              padding: '8px 12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <span>←</span>
                            <span>Back</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewStep(3)}
                            style={{
                              backgroundColor: '#0D141B',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: 9999,
                              padding: '10px 24px',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              boxShadow: '0 4px 14px rgba(13,20,27,0.2)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span>Next: How it felt</span>
                            <span>→</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* ── QUESTION 3: ATMOSPHERE, PLACE & VIBE (CONTEXT-AWARE) ── */}
                  {reviewStep === 3 && (() => {
                    const atm = getAtmospherePrompts(reviewPlace);
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                          How did it feel being there?
                        </h3>
                        <p style={{ fontSize: '0.82rem', color: '#555', margin: '0 0 14px', lineHeight: 1.5 }}>
                          Share what you loved, what the atmosphere was like, or any surprises.
                        </p>

                        <textarea
                          rows={4}
                          placeholder={atm.placeholder}
                          value={reviewFeel}
                          onChange={(e) => setReviewFeel(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px 16px',
                            borderRadius: 14,
                            border: '1px solid rgba(13,20,27,0.18)',
                            backgroundColor: '#FFFFFF',
                            fontSize: '0.86rem',
                            fontFamily: 'inherit',
                            outline: 'none',
                            resize: 'none',
                            lineHeight: 1.55,
                            boxSizing: 'border-box',
                            marginBottom: 10,
                          }}
                        />

                        {/* Quick vibe chips tailored to destination type */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                          <span style={{ fontSize: '0.72rem', color: '#666', fontWeight: 600, alignSelf: 'center', marginRight: 4 }}>
                            Quick tags:
                          </span>
                          {atm.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                const separator = reviewFeel.trim() ? (reviewFeel.endsWith('.') ? ' ' : '. ') : '';
                                setReviewFeel((prev) => `${prev.trim()}${separator}${tag}`);
                              }}
                              style={{
                                backgroundColor: 'rgba(255,255,255,0.75)',
                                border: '1px solid rgba(13,20,27,0.12)',
                                borderRadius: 9999,
                                padding: '4px 10px',
                                fontSize: '0.72rem',
                                color: '#0D141B',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.75)')}
                            >
                              + {tag}
                            </button>
                          ))}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 16 }}>
                          <button
                            type="button"
                            onClick={() => setReviewStep(2)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#666',
                              fontSize: '0.8rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              padding: '8px 12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <span>←</span>
                            <span>Back</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewStep(4)}
                            style={{
                              backgroundColor: '#0D141B',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: 9999,
                              padding: '10px 24px',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              boxShadow: '0 4px 14px rgba(13,20,27,0.2)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span>Next: Tips</span>
                            <span>→</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* ── QUESTION 4: TIPS & SUMMARY PREVIEW ── */}
                  {reviewStep === 4 && (() => {
                    const atm = getAtmospherePrompts(reviewPlace);
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                        <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#0D141B', margin: '0 0 6px' }}>
                          Any tips for other travelers?
                        </h3>
                        <p style={{ fontSize: '0.82rem', color: '#555', margin: '0 0 14px', lineHeight: 1.5 }}>
                          Optional — share what to pack, the best time of day, or a spot worth knowing about.
                        </p>

                        <textarea
                          rows={3}
                          placeholder={atm.tipPlaceholder}
                          value={reviewTips}
                          onChange={(e) => setReviewTips(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '12px 16px',
                            borderRadius: 14,
                            border: '1px solid rgba(13,20,27,0.18)',
                            backgroundColor: '#FFFFFF',
                            fontSize: '0.86rem',
                            fontFamily: 'inherit',
                            outline: 'none',
                            resize: 'none',
                            lineHeight: 1.5,
                            boxSizing: 'border-box',
                            marginBottom: 12,
                          }}
                        />

                        {/* Summary Preview Card */}
                        <div
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: 14,
                            padding: '12px 16px',
                            border: '1px solid rgba(13,20,27,0.08)',
                            boxShadow: '0 4px 14px rgba(13,20,27,0.04)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            marginBottom: 10,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Review Summary
                            </span>
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#D97706' }}>
                              ★ {reviewRating}.0 / 5.0
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.86rem', fontWeight: 600, color: '#0D141B' }}>
                              {reviewPlace.name}
                            </span>
                            {reviewPace && (
                              <span style={{ fontSize: '0.72rem', backgroundColor: 'rgba(13,20,27,0.06)', borderRadius: 9999, padding: '2px 8px', color: '#0D141B', fontWeight: 500 }}>
                                {reviewPace}
                              </span>
                            )}
                          </div>
                          {reviewFeel && (
                            <p style={{ fontSize: '0.78rem', color: '#555', margin: 0, fontStyle: 'italic', lineHeight: 1.4 }}>
                              "{reviewFeel.slice(0, 110)}{reviewFeel.length > 110 ? '...' : ''}"
                            </p>
                          )}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 16 }}>
                          <button
                            type="button"
                            onClick={() => setReviewStep(3)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#666',
                              fontSize: '0.8rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              padding: '8px 12px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <span>←</span>
                            <span>Back</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleReviewSubmit}
                            disabled={submittingReview}
                            style={{
                              backgroundColor: '#0D141B',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: 9999,
                              padding: '10px 26px',
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              cursor: submittingReview ? 'not-allowed' : 'pointer',
                              boxShadow: '0 4px 16px rgba(13,20,27,0.25)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              transition: 'all 0.18s ease',
                            }}
                          >
                            {submittingReview ? (
                              <>
                                <Spinner size={16} />
                                <span>{editingReviewId ? 'Saving changes...' : 'Posting review...'}</span>
                              </>
                            ) : (
                              <>
                                <span>{editingReviewId ? 'Save changes' : 'Post review'}</span>
                                <span>✓</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
