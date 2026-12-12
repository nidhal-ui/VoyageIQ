import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Users, MapPin, DollarSign, Star, Shield, Trash2, Search,
  RefreshCw, Calendar, Activity, LogOut, Eye, EyeOff, Lock,
  X, Edit3, Check, Globe
} from 'lucide-react';
import { Spinner, ErrorBanner } from '../components/NavElements';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const ADMIN_TOKEN_KEY = 'voyageiq_admin_token';
const ADMIN_USER_KEY = 'voyageiq_admin_username';

const STATUS_COLORS = {
  planned: '#C4A15B',
  confirmed: '#10B981',
  in_review: '#6366F1',
  completed: '#0D141B',
  draft: '#9CA3AF',
  cancelled: '#EF4444',
};

function formatCurrency(val) {
  return '$' + Number(val || 0).toLocaleString();
}

function formatDate(iso) {
  if (!iso) return '—';
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

async function adminRequest(path, options = {}, onUnauthorized = null) {
  const token = sessionStorage.getItem(ADMIN_TOKEN_KEY);
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error('Unable to reach the server. Please check your connection.');
  }

  if (res.status === 401 || res.status === 403) {
    let errData = {};
    try { errData = await res.json(); } catch {}
    if (path !== '/admin/login' && onUnauthorized) {
      onUnauthorized();
    }
    throw new Error(errData.detail || 'Admin session expired or invalid credentials.');
  }

  if (res.status === 204) return null;

  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`);
  }
  return data;
}

/* ── SVG Donut Chart for Trip Status Breakdown ──────────────────────── */
function StatusDonutChart({ data }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  if (!total) {
    return <p style={{ fontSize: '0.84rem', color: '#6B7280', margin: '24px 0' }}>No trips recorded yet.</p>;
  }
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
      <svg width="150" height="150" viewBox="0 0 150 150">
        <circle cx="75" cy="75" r={radius} fill="none" stroke="#E5E0DA" strokeWidth="18" />
        {data.map((item, idx) => {
          const pct = item.count / total;
          const dash = pct * circumference;
          const strokeColor = STATUS_COLORS[item.status] || '#6B7280';
          const circle = (
            <circle
              key={idx}
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="18"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 75 75)"
            />
          );
          offset += dash;
          return circle;
        })}
        <text x="75" y="72" textAnchor="middle" fill="#0D141B" fontSize="22" fontWeight="700">{total}</text>
        <text x="75" y="90" textAnchor="middle" fill="#6B7280" fontSize="11">Total Trips</text>
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 140 }}>
        {data.map((item) => (
          <div key={item.status} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.82rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0D141B', textTransform: 'capitalize' }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: STATUS_COLORS[item.status] || '#6B7280' }} />
              {item.status.replace('_', ' ')}
            </span>
            <strong style={{ color: '#0D141B' }}>{item.count} ({Math.round((item.count / total) * 100)}%)</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── SVG Grouped Bar Chart for Monthly Activity ─────────────────────── */
function MonthlyActivityChart({ data }) {
  if (!data || data.length === 0) return null;
  const maxVal = Math.max(1, ...data.flatMap(d => [d.trips, d.users]));
  const chartH = 140;

  return (
    <div>
      <div style={{ display: 'flex', gap: 16, marginBottom: 14, fontSize: '0.78rem', color: '#6B7280' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: '#0D141B' }} /> Trips Started
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: '#C4A15B' }} /> New Accounts
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, height: chartH + 34, paddingTop: 10 }}>
        {data.map((m) => {
          const tripH = Math.max(4, Math.round((m.trips / maxVal) * chartH));
          const userH = Math.max(4, Math.round((m.users / maxVal) * chartH));
          return (
            <div key={m.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: chartH }}>
                <div
                  title={`${m.trips} trips`}
                  style={{
                    width: 16, height: tripH, backgroundColor: '#0D141B',
                    borderRadius: '4px 4px 0 0', transition: 'height 0.3s ease',
                  }}
                />
                <div
                  title={`${m.users} accounts`}
                  style={{
                    width: 16, height: userH, backgroundColor: '#C4A15B',
                    borderRadius: '4px 4px 0 0', transition: 'height 0.3s ease',
                  }}
                />
              </div>
              <span style={{ fontSize: '0.7rem', color: '#6B7280', textAlign: 'center', whiteSpace: 'nowrap' }}>
                {m.month.split(' ')[0]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── Dedicated Isolated Admin Portal ────────────────────────────────── */
export default function AdminDashboardPage() {
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem(ADMIN_TOKEN_KEY) || '');
  const [adminUser, setAdminUser] = useState(() => sessionStorage.getItem(ADMIN_USER_KEY) || '');

  // Login form state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Dashboard data state
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [reviews, setReviews] = useState([]);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [tripSearch, setTripSearch] = useState('');
  const [tripStatusFilter, setTripStatusFilter] = useState('');
  const [reviewPlaceFilter, setReviewPlaceFilter] = useState('');
  const [reviewRatingFilter, setReviewRatingFilter] = useState('');
  const [reviewSearch, setReviewSearch] = useState('');

  const [busyId, setBusyId] = useState(null);
  const [confirmKey, setConfirmKey] = useState(null);

  // Account Detail Modal state
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [userDetailLoading, setUserDetailLoading] = useState(false);
  const [userEditForm, setUserEditForm] = useState({ name: '', email: '', role: 'traveler', new_password: '' });
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  // Trip Detail/Edit Modal state
  const [selectedTripDetail, setSelectedTripDetail] = useState(null);
  const [tripDetailLoading, setTripDetailLoading] = useState(false);
  const [tripEditForm, setTripEditForm] = useState({
    destination: '', start_date: '', end_date: '', budget: '', status: 'planned', is_public: true,
  });
  const [savingTripEdit, setSavingTripEdit] = useState(false);

  // Review Inline Edit state
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [reviewEditForm, setReviewEditForm] = useState({ rating: 5, review_text: '' });
  const [savingReviewEdit, setSavingReviewEdit] = useState(false);

  const handleAdminLogout = useCallback(() => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    sessionStorage.removeItem(ADMIN_USER_KEY);
    setAdminToken('');
    setAdminUser('');
    setOverview(null);
    setUsers([]);
    setTrips([]);
    setReviews([]);
    setSelectedUserDetail(null);
    setSelectedTripDetail(null);
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const ov = await adminRequest('/admin/overview', { method: 'GET' }, handleAdminLogout);
      setOverview(ov);
    } catch {
      // ignore background overview refresh failure
    }
  }, [handleAdminLogout]);

  const loadAll = useCallback(async () => {
    if (!sessionStorage.getItem(ADMIN_TOKEN_KEY)) return;
    setLoading(true);
    setError('');
    try {
      const [ov, us, tr, rv] = await Promise.all([
        adminRequest('/admin/overview', { method: 'GET' }, handleAdminLogout),
        adminRequest('/admin/users', { method: 'GET' }, handleAdminLogout),
        adminRequest('/admin/trips', { method: 'GET' }, handleAdminLogout),
        adminRequest('/admin/reviews', { method: 'GET' }, handleAdminLogout),
      ]);
      setOverview(ov);
      setUsers(Array.isArray(us) ? us : []);
      setTrips(Array.isArray(tr) ? tr : []);
      setReviews(Array.isArray(rv) ? rv : []);
    } catch (err) {
      setError(err.message || 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [handleAdminLogout]);

  useEffect(() => {
    if (adminToken) {
      loadAll();
    }
  }, [adminToken, loadAll]);

  function showNotice(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  }

  async function handleAdminLogin(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await adminRequest('/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      sessionStorage.setItem(ADMIN_TOKEN_KEY, res.access_token);
      sessionStorage.setItem(ADMIN_USER_KEY, res.username || username.trim());
      setAdminToken(res.access_token);
      setAdminUser(res.username || username.trim());
      setPassword('');
    } catch (err) {
      setAuthError(err.message || 'Invalid admin username or password.');
    } finally {
      setAuthLoading(false);
    }
  }

  // Unique places for review filter dropdown
  const reviewPlaces = useMemo(() => {
    const set = new Set();
    reviews.forEach(r => {
      if (r.destination) set.add(r.destination);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [reviews]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter(u => {
      if (userRoleFilter && u.role !== userRoleFilter) return false;
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredTrips = useMemo(() => {
    const q = tripSearch.trim().toLowerCase();
    return trips.filter(t => {
      if (tripStatusFilter && t.status !== tripStatusFilter) return false;
      if (q && !t.destination.toLowerCase().includes(q) && !(t.traveler_name || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [trips, tripSearch, tripStatusFilter]);

  const filteredReviews = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviews.filter(r => {
      if (reviewPlaceFilter && (r.destination || '') !== reviewPlaceFilter) return false;
      if (reviewRatingFilter && String(r.rating) !== String(reviewRatingFilter)) return false;
      if (q) {
        const hay = `${r.destination || ''} ${r.reviewer_name || ''} ${r.comment || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reviews, reviewPlaceFilter, reviewRatingFilter, reviewSearch]);

  /* ── Account Detail & Actions ─────────────────────────────────────── */
  async function openUserDetail(userId) {
    setUserDetailLoading(true);
    setError('');
    setConfirmKey(null);
    try {
      const detail = await adminRequest(`/admin/users/${userId}`, { method: 'GET' }, handleAdminLogout);
      setSelectedUserDetail(detail);
      setUserEditForm({
        name: detail.name || '',
        email: detail.email || '',
        role: detail.role || 'traveler',
        new_password: '',
      });
    } catch (err) {
      setError(err.message || 'Could not load account details.');
    } finally {
      setUserDetailLoading(false);
    }
  }

  async function handleSaveUserEdit(e) {
    e.preventDefault();
    if (!selectedUserDetail) return;
    setSavingUserEdit(true);
    setError('');
    try {
      const payload = {
        name: userEditForm.name.trim(),
        email: userEditForm.email.trim(),
        role: userEditForm.role,
        ...(userEditForm.new_password.trim() ? { new_password: userEditForm.new_password.trim() } : {}),
      };
      const updated = await adminRequest(`/admin/users/${selectedUserDetail.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }, handleAdminLogout);
      setUsers(prev => prev.map(u => u.id === updated.id ? { ...u, ...updated } : u));
      setSelectedUserDetail(prev => prev ? { ...prev, ...updated } : null);
      setUserEditForm(prev => ({ ...prev, new_password: '' }));
      showNotice(`Account '${updated.name}' updated.`);
      refreshOverview();
    } catch (err) {
      setError(err.message || 'Could not update account.');
    } finally {
      setSavingUserEdit(false);
    }
  }

  async function handleRoleChange(userId, newRole) {
    setBusyId(`user-${userId}`);
    setError('');
    try {
      await adminRequest(`/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      }, handleAdminLogout);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
      if (selectedUserDetail?.id === userId) {
        setSelectedUserDetail(prev => prev ? { ...prev, role: newRole } : null);
        setUserEditForm(prev => ({ ...prev, role: newRole }));
      }
      showNotice('Account type updated.');
    } catch (err) {
      setError(err.message || 'Could not update role');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteUser(userId) {
    setBusyId(`del-user-${userId}`);
    setError('');
    try {
      await adminRequest(`/admin/users/${userId}`, { method: 'DELETE' }, handleAdminLogout);
      setUsers(prev => prev.filter(u => u.id !== userId));
      if (selectedUserDetail?.id === userId) {
        setSelectedUserDetail(null);
      }
      setConfirmKey(null);
      showNotice('Account and associated data deleted.');
      loadAll();
    } catch (err) {
      setError(err.message || 'Could not delete user');
    } finally {
      setBusyId(null);
    }
  }

  /* ── Trip Detail & Actions ────────────────────────────────────────── */
  async function openTripDetail(tripId) {
    setTripDetailLoading(true);
    setError('');
    try {
      const detail = await adminRequest(`/admin/trips/${tripId}`, { method: 'GET' }, handleAdminLogout);
      setSelectedTripDetail(detail);
      setTripEditForm({
        destination: detail.destination || '',
        start_date: detail.start_date || '',
        end_date: detail.end_date || '',
        budget: detail.budget != null ? String(detail.budget) : '',
        status: detail.status || 'planned',
        is_public: Boolean(detail.is_public),
      });
    } catch (err) {
      setError(err.message || 'Could not load trip details.');
    } finally {
      setTripDetailLoading(false);
    }
  }

  async function handleSaveTripEdit(e) {
    e.preventDefault();
    if (!selectedTripDetail) return;
    if (tripEditForm.start_date && tripEditForm.end_date && tripEditForm.end_date < tripEditForm.start_date) {
      setError('End date cannot be earlier than start date.');
      return;
    }
    setSavingTripEdit(true);
    setError('');
    try {
      const payload = {
        destination: tripEditForm.destination.trim(),
        start_date: tripEditForm.start_date || null,
        end_date: tripEditForm.end_date || null,
        budget: tripEditForm.budget !== '' ? parseInt(tripEditForm.budget, 10) : null,
        status: tripEditForm.status,
        is_public: tripEditForm.is_public,
      };
      const updated = await adminRequest(`/admin/trips/${selectedTripDetail.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }, handleAdminLogout);
      setTrips(prev => prev.map(t => t.id === updated.id ? { ...t, ...updated } : t));
      setSelectedTripDetail(prev => prev ? { ...prev, ...updated } : null);
      if (selectedUserDetail) {
        setSelectedUserDetail(prev => prev ? {
          ...prev,
          trips: (prev.trips || []).map(t => t.id === updated.id ? { ...t, ...updated } : t),
        } : null);
      }
      showNotice(`Trip to '${updated.destination}' updated.`);
      refreshOverview();
    } catch (err) {
      setError(err.message || 'Could not update trip.');
    } finally {
      setSavingTripEdit(false);
    }
  }

  async function handleTripStatusChange(tripId, newStatus) {
    setBusyId(`trip-${tripId}`);
    setError('');
    try {
      await adminRequest(`/admin/trips/${tripId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      }, handleAdminLogout);
      setTrips(prev => prev.map(t => t.id === tripId ? { ...t, status: newStatus } : t));
      if (selectedUserDetail) {
        setSelectedUserDetail(prev => prev ? {
          ...prev,
          trips: (prev.trips || []).map(t => t.id === tripId ? { ...t, status: newStatus } : t),
        } : null);
      }
      refreshOverview();
      showNotice('Trip status updated.');
    } catch (err) {
      setError(err.message || 'Could not update trip status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteTrip(tripId) {
    setBusyId(`del-trip-${tripId}`);
    setError('');
    try {
      await adminRequest(`/admin/trips/${tripId}`, { method: 'DELETE' }, handleAdminLogout);
      setTrips(prev => prev.filter(t => t.id !== tripId));
      if (selectedTripDetail?.id === tripId) setSelectedTripDetail(null);
      if (selectedUserDetail) {
        setSelectedUserDetail(prev => prev ? {
          ...prev,
          trips: (prev.trips || []).filter(t => t.id !== tripId),
        } : null);
      }
      setConfirmKey(null);
      showNotice('Trip deleted.');
      refreshOverview();
    } catch (err) {
      setError(err.message || 'Could not delete trip');
    } finally {
      setBusyId(null);
    }
  }

  /* ── Review Actions ───────────────────────────────────────────────── */
  async function handleSaveReviewEdit(reviewId) {
    setSavingReviewEdit(true);
    setError('');
    try {
      const updated = await adminRequest(`/admin/reviews/${reviewId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          rating: Number(reviewEditForm.rating),
          review_text: reviewEditForm.review_text,
        }),
      }, handleAdminLogout);
      setReviews(prev => prev.map(r => r.id === reviewId ? { ...r, ...updated } : r));
      if (selectedUserDetail) {
        setSelectedUserDetail(prev => prev ? {
          ...prev,
          reviews: (prev.reviews || []).map(r => r.id === reviewId ? { ...r, ...updated } : r),
        } : null);
      }
      setEditingReviewId(null);
      showNotice('Review updated.');
      refreshOverview();
    } catch (err) {
      setError(err.message || 'Could not update review.');
    } finally {
      setSavingReviewEdit(false);
    }
  }

  async function handleDeleteReview(reviewId) {
    setBusyId(`del-rev-${reviewId}`);
    setError('');
    try {
      await adminRequest(`/admin/reviews/${reviewId}`, { method: 'DELETE' }, handleAdminLogout);
      setReviews(prev => prev.filter(r => r.id !== reviewId));
      if (selectedUserDetail) {
        setSelectedUserDetail(prev => prev ? {
          ...prev,
          reviews: (prev.reviews || []).filter(r => r.id !== reviewId),
        } : null);
      }
      setConfirmKey(null);
      showNotice('Review deleted.');
      refreshOverview();
    } catch (err) {
      setError(err.message || 'Could not delete review');
    } finally {
      setBusyId(null);
    }
  }

  /* ── GATE: Dedicated Admin Sign-In Form ───────────────────────────── */
  if (!adminToken) {
    return (
      <div style={{
        height: '100vh',
        overflowY: 'auto',
        backgroundColor: '#F2EBE4',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}>
        <div style={{
          width: '100%',
          maxWidth: 420,
          backgroundColor: '#FFFFFF',
          borderRadius: 20,
          padding: '36px 32px',
          border: '1px solid rgba(13,20,27,0.08)',
          boxShadow: '0 12px 36px rgba(13,20,27,0.08)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 12, backgroundColor: '#0D141B',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#C4A15B',
            }}>
              <Shield size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#C4A15B' }}>
                VoyageIQ Administration
              </div>
              <h1 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, color: '#0D141B' }}>
                Admin Portal Sign In
              </h1>
            </div>
          </div>

          <p style={{ fontSize: '0.84rem', color: '#6B7280', margin: '0 0 22px', lineHeight: 1.5 }}>
            Enter your administrator username and password configured in the server environment.
          </p>

          {authError && <div style={{ marginBottom: 16 }}><ErrorBanner message={authError} /></div>}

          <form onSubmit={handleAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#0D141B', marginBottom: 6 }}>
                Admin Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter admin username"
                style={{
                  width: '100%', boxSizing: 'border-box', padding: '11px 14px',
                  borderRadius: 10, border: '1px solid rgba(13,20,27,0.18)',
                  fontSize: '0.9rem', color: '#0D141B', backgroundColor: '#F8F5F1',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#0D141B', marginBottom: 6 }}>
                Admin Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  style={{
                    width: '100%', boxSizing: 'border-box', padding: '11px 40px 11px 14px',
                    borderRadius: 10, border: '1px solid rgba(13,20,27,0.18)',
                    fontSize: '0.9rem', color: '#0D141B', backgroundColor: '#F8F5F1',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(s => !s)}
                  style={{
                    position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280', padding: 4,
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              style={{
                marginTop: 6,
                padding: '12px 16px',
                borderRadius: 12,
                border: 'none',
                backgroundColor: '#0D141B',
                color: '#F2EBE4',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: authLoading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {authLoading ? <Spinner size={16} color="#F2EBE4" /> : <><Lock size={15} /> Enter Admin Console</>}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 22,
    border: '1px solid rgba(13,20,27,0.08)',
    boxShadow: '0 2px 10px rgba(13,20,27,0.04)',
  };

  return (
    <div style={{ height: '100vh', overflowY: 'auto', backgroundColor: '#F2EBE4', color: '#0D141B', paddingBottom: 60 }}>
      <div style={{ maxWidth: 1240, margin: '0 auto', padding: '28px 28px' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
          <div>
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.08em',
              textTransform: 'uppercase', color: '#C4A15B', marginBottom: 6,
            }}>
              <Shield size={14} /> VoyageIQ Admin Console
            </span>
            <h1 style={{ fontSize: '2rem', fontWeight: 600, margin: 0, letterSpacing: '-0.03em' }}>
              Platform Overview & Controls
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#6B7280' }}>
              Admin Session ({adminUser || 'admin'}) · Live PostgreSQL Analytics & Management
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={loadAll}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '10px 16px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)',
                backgroundColor: '#FFFFFF', color: '#0D141B', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer',
              }}
            >
              <RefreshCw size={15} /> Refresh Data
            </button>
            <button
              onClick={handleAdminLogout}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '10px 16px', borderRadius: 10, border: 'none',
                backgroundColor: '#0D141B', color: '#F2EBE4', fontWeight: 600, fontSize: '0.84rem', cursor: 'pointer',
              }}
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 24, borderBottom: '1px solid rgba(13,20,27,0.1)', paddingBottom: 12, flexWrap: 'wrap' }}>
          {[
            { id: 'overview', label: 'Analytics & Visualizations' },
            { id: 'users', label: `Accounts (${users.length})` },
            { id: 'trips', label: `All Trips (${trips.length})` },
            { id: 'reviews', label: `Reviews (${reviews.length})` },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setConfirmKey(null); setEditingReviewId(null); }}
              style={{
                padding: '8px 16px',
                borderRadius: 20,
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.84rem',
                fontWeight: 600,
                backgroundColor: tab === t.id ? '#0D141B' : 'rgba(13,20,27,0.06)',
                color: tab === t.id ? '#F2EBE4' : '#0D141B',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {notice && (
          <div style={{
            marginBottom: 16, padding: '10px 16px', borderRadius: 12,
            backgroundColor: 'rgba(16,185,129,0.14)', color: '#065F46',
            fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <Check size={16} /> {notice}
          </div>
        )}
        {error && <div style={{ marginBottom: 18 }}><ErrorBanner message={error} /></div>}

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}>
            <Spinner size={32} color="#0D141B" />
          </div>
        ) : (
          <>
            {/* ── TAB 1: OVERVIEW & VISUALIZATIONS ─────────────────── */}
            {tab === 'overview' && overview && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16 }}>
                  {[
                    { label: 'Registered Accounts', value: overview.kpis.total_users, sub: `${overview.kpis.total_clients} traveler profiles`, icon: Users, accent: '#0D141B' },
                    { label: 'Total Planned Trips', value: overview.kpis.total_trips, sub: `${overview.kpis.public_trips} shared publicly`, icon: MapPin, accent: '#C4A15B' },
                    { label: 'Planned Budget Volume', value: formatCurrency(overview.kpis.total_budget_volume), sub: 'Across all recorded trips', icon: DollarSign, accent: '#10B981' },
                    { label: 'Average Review Rating', value: `${overview.kpis.average_rating || '—'} ★`, sub: `${overview.kpis.total_reviews} total reviews`, icon: Star, accent: '#C4A15B' },
                  ].map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <div key={kpi.label} style={cardStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#6B7280' }}>{kpi.label}</span>
                          <div style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#F2EBE4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: kpi.accent }}>
                            <Icon size={16} />
                          </div>
                        </div>
                        <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0D141B', letterSpacing: '-0.02em' }}>{kpi.value}</div>
                        <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: 4 }}>{kpi.sub}</div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Activity size={17} color="#C4A15B" /> 6-Month Platform Activity
                    </h3>
                    <MonthlyActivityChart data={overview.monthly_activity} />
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Calendar size={17} color="#C4A15B" /> Trip Status Distribution
                    </h3>
                    <StatusDonutChart data={overview.trips_by_status} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 600 }}>Top Destinations by Demand</h3>
                    {overview.top_destinations.length === 0 ? (
                      <p style={{ fontSize: '0.84rem', color: '#6B7280' }}>No destination trips yet.</p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {(() => {
                          const maxTrips = Math.max(1, ...overview.top_destinations.map(d => d.trips));
                          return overview.top_destinations.map((d) => (
                            <div key={d.destination}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
                                <strong style={{ color: '#0D141B' }}>{d.destination}</strong>
                                <span style={{ color: '#6B7280' }}>{d.trips} trips · Avg {formatCurrency(d.avg_budget)}</span>
                              </div>
                              <div style={{ height: 8, backgroundColor: '#F2EBE4', borderRadius: 6, overflow: 'hidden' }}>
                                <div style={{
                                  width: `${Math.round((d.trips / maxTrips) * 100)}%`,
                                  height: '100%',
                                  backgroundColor: '#C4A15B',
                                  borderRadius: 6,
                                }} />
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    )}
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 600 }}>Review Rating Breakdown</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(() => {
                        const totalR = Math.max(1, overview.rating_distribution.reduce((s, r) => s + r.count, 0));
                        return overview.rating_distribution.map((r) => (
                          <div key={r.stars} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.82rem' }}>
                            <span style={{ width: 42, fontWeight: 600 }}>{r.stars} ★</span>
                            <div style={{ flex: 1, height: 8, backgroundColor: '#F2EBE4', borderRadius: 6, overflow: 'hidden' }}>
                              <div style={{
                                width: `${Math.round((r.count / totalR) * 100)}%`,
                                height: '100%',
                                backgroundColor: r.stars >= 4 ? '#10B981' : r.stars === 3 ? '#C4A15B' : '#EF4444',
                              }} />
                            </div>
                            <span style={{ width: 28, textAlign: 'right', color: '#6B7280' }}>{r.count}</span>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: ACCOUNTS (Click any row for full details + edit) ── */}
            {tab === 'users' && (
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>Registered Accounts</h3>
                    <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#6B7280' }}>
                      Click any account row to inspect preferences, trips, wishlist, reviews, or edit details.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', minWidth: 230 }}>
                      <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6B7280' }} />
                      <input
                        value={userSearch}
                        onChange={e => setUserSearch(e.target.value)}
                        placeholder="Search by name or email..."
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px 8px 34px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <select
                      value={userRoleFilter}
                      onChange={e => setUserRoleFilter(e.target.value)}
                      style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem', backgroundColor: '#FFFFFF' }}
                    >
                      <option value="">All Account Types</option>
                      <option value="traveler">Travelers</option>
                      <option value="organizer">Curators</option>
                    </select>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #F2EBE4', textAlign: 'left', color: '#6B7280' }}>
                        <th style={{ padding: '10px 8px' }}>Name</th>
                        <th style={{ padding: '10px 8px' }}>Email</th>
                        <th style={{ padding: '10px 8px' }}>Account Type</th>
                        <th style={{ padding: '10px 8px' }}>Trips</th>
                        <th style={{ padding: '10px 8px' }}>Joined</th>
                        <th style={{ padding: '10px 8px', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map(u => {
                        const rowKey = `user-${u.id}`;
                        return (
                          <tr
                            key={u.id}
                            onClick={() => openUserDetail(u.id)}
                            style={{ borderBottom: '1px solid #F2EBE4', cursor: 'pointer', transition: 'background-color 0.15s ease' }}
                            onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F8F5F1'; }}
                            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                          >
                            <td style={{ padding: '12px 8px', fontWeight: 600, color: '#0D141B' }}>{u.name}</td>
                            <td style={{ padding: '12px 8px', color: '#6B7280' }}>{u.email}</td>
                            <td style={{ padding: '12px 8px' }} onClick={e => e.stopPropagation()}>
                              <select
                                value={u.role}
                                disabled={busyId === rowKey}
                                onChange={e => handleRoleChange(u.id, e.target.value)}
                                style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.8rem', backgroundColor: '#F8F5F1' }}
                              >
                                <option value="traveler">traveler</option>
                                <option value="organizer">curator</option>
                              </select>
                            </td>
                            <td style={{ padding: '12px 8px' }}>{u.trip_count}</td>
                            <td style={{ padding: '12px 8px', color: '#6B7280' }}>{formatDate(u.created_at)}</td>
                            <td style={{ padding: '12px 8px', textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                              {confirmKey === rowKey ? (
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  <button
                                    onClick={() => handleDeleteUser(u.id)}
                                    disabled={busyId === `del-${rowKey}`}
                                    style={{ padding: '4px 8px', borderRadius: 6, border: 'none', backgroundColor: '#DC2626', color: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmKey(null)}
                                    style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #D1D5DB', backgroundColor: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  <button
                                    onClick={() => openUserDetail(u.id)}
                                    title="View & edit account"
                                    style={{ background: 'none', border: 'none', color: '#0D141B', cursor: 'pointer', padding: 4 }}
                                  >
                                    <Edit3 size={15} />
                                  </button>
                                  <button
                                    onClick={() => setConfirmKey(rowKey)}
                                    title="Delete account"
                                    style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 4 }}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── TAB 3: ALL TRIPS & DATES ──────────────────────────── */}
            {tab === 'trips' && (
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>Trip Management & Schedules</h3>
                    <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#6B7280' }}>
                      Click any trip row to edit travel dates, budget, visibility, or view the full itinerary.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      value={tripSearch}
                      onChange={e => setTripSearch(e.target.value)}
                      placeholder="Filter destination or traveler..."
                      style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem', minWidth: 220 }}
                    />
                    <select
                      value={tripStatusFilter}
                      onChange={e => setTripStatusFilter(e.target.value)}
                      style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem', backgroundColor: '#FFFFFF' }}
                    >
                      <option value="">All Statuses</option>
                      <option value="planned">Planned</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="in_review">In Review</option>
                      <option value="completed">Completed</option>
                      <option value="draft">Draft</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #F2EBE4', textAlign: 'left', color: '#6B7280' }}>
                        <th style={{ padding: '10px 8px' }}>Destination</th>
                        <th style={{ padding: '10px 8px' }}>Traveler</th>
                        <th style={{ padding: '10px 8px' }}>Travel Dates</th>
                        <th style={{ padding: '10px 8px' }}>Budget</th>
                        <th style={{ padding: '10px 8px' }}>Status</th>
                        <th style={{ padding: '10px 8px', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTrips.map(t => {
                        const rowKey = `trip-${t.id}`;
                        return (
                          <tr
                            key={t.id}
                            onClick={() => openTripDetail(t.id)}
                            style={{ borderBottom: '1px solid #F2EBE4', cursor: 'pointer', transition: 'background-color 0.15s ease' }}
                            onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#F8F5F1'; }}
                            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                          >
                            <td style={{ padding: '12px 8px', fontWeight: 600 }}>
                              {t.destination}
                              {!t.is_public && (
                                <span style={{ marginLeft: 6, fontSize: '0.68rem', padding: '1px 6px', borderRadius: 6, backgroundColor: '#F3F4F6', color: '#6B7280' }}>
                                  Private
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '12px 8px', color: '#6B7280' }}>{t.traveler_name}</td>
                            <td style={{ padding: '12px 8px', whiteSpace: 'nowrap' }}>
                              {formatDate(t.start_date)} → {formatDate(t.end_date)}
                            </td>
                            <td style={{ padding: '12px 8px' }}>{formatCurrency(t.budget)}</td>
                            <td style={{ padding: '12px 8px' }} onClick={e => e.stopPropagation()}>
                              <select
                                value={t.status}
                                disabled={busyId === rowKey}
                                onChange={e => handleTripStatusChange(t.id, e.target.value)}
                                style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.8rem', backgroundColor: '#F8F5F1' }}
                              >
                                <option value="draft">draft</option>
                                <option value="planned">planned</option>
                                <option value="in_review">in_review</option>
                                <option value="confirmed">confirmed</option>
                                <option value="completed">completed</option>
                                <option value="cancelled">cancelled</option>
                              </select>
                            </td>
                            <td style={{ padding: '12px 8px', textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                              {confirmKey === rowKey ? (
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  <button
                                    onClick={() => handleDeleteTrip(t.id)}
                                    disabled={busyId === `del-${rowKey}`}
                                    style={{ padding: '4px 8px', borderRadius: 6, border: 'none', backgroundColor: '#DC2626', color: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmKey(null)}
                                    style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #D1D5DB', backgroundColor: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  <button
                                    onClick={() => openTripDetail(t.id)}
                                    title="Edit trip"
                                    style={{ background: 'none', border: 'none', color: '#0D141B', cursor: 'pointer', padding: 4 }}
                                  >
                                    <Edit3 size={15} />
                                  </button>
                                  <button
                                    onClick={() => setConfirmKey(rowKey)}
                                    title="Delete trip"
                                    style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 4 }}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── TAB 4: REVIEWS MODERATION WITH PLACE FILTER ───────── */}
            {tab === 'reviews' && (
              <div style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
                    Community Reviews Moderation ({filteredReviews.length})
                  </h3>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <select
                      value={reviewPlaceFilter}
                      onChange={e => setReviewPlaceFilter(e.target.value)}
                      style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem', backgroundColor: '#FFFFFF', minWidth: 190 }}
                    >
                      <option value="">All Places ({reviewPlaces.length})</option>
                      {reviewPlaces.map(place => (
                        <option key={place} value={place}>{place}</option>
                      ))}
                    </select>

                    <select
                      value={reviewRatingFilter}
                      onChange={e => setReviewRatingFilter(e.target.value)}
                      style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem', backgroundColor: '#FFFFFF' }}
                    >
                      <option value="">All Ratings</option>
                      <option value="5">5 ★</option>
                      <option value="4">4 ★</option>
                      <option value="3">3 ★</option>
                      <option value="2">2 ★</option>
                      <option value="1">1 ★</option>
                    </select>

                    <div style={{ position: 'relative', minWidth: 210 }}>
                      <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6B7280' }} />
                      <input
                        value={reviewSearch}
                        onChange={e => setReviewSearch(e.target.value)}
                        placeholder="Search place, author, text..."
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 12px 8px 34px', borderRadius: 10, border: '1px solid rgba(13,20,27,0.16)', fontSize: '0.84rem' }}
                      />
                    </div>
                  </div>
                </div>

                {filteredReviews.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: '#6B7280' }}>No reviews match your current filters.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {filteredReviews.map(r => {
                      const rowKey = `rev-${r.id}`;
                      const isEditing = editingReviewId === r.id;
                      return (
                        <div key={r.id} style={{
                          padding: 14, borderRadius: 12, backgroundColor: '#F8F5F1',
                          border: '1px solid rgba(13,20,27,0.08)',
                          display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12,
                        }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
                              <strong>{r.destination}</strong>
                              <span style={{ color: '#C4A15B', fontWeight: 700 }}>{'★'.repeat(r.rating || 0)}</span>
                              <span style={{ fontSize: '0.76rem', color: '#6B7280' }}>by {r.reviewer_name} · {formatDate(r.created_at)}</span>
                            </div>

                            {isEditing ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <label style={{ fontSize: '0.76rem', fontWeight: 600 }}>Rating:</label>
                                  <select
                                    value={reviewEditForm.rating}
                                    onChange={e => setReviewEditForm(f => ({ ...f, rating: Number(e.target.value) }))}
                                    style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.2)', backgroundColor: '#FFFFFF' }}
                                  >
                                    {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} ★</option>)}
                                  </select>
                                </div>
                                <textarea
                                  rows={3}
                                  value={reviewEditForm.review_text}
                                  onChange={e => setReviewEditForm(f => ({ ...f, review_text: e.target.value }))}
                                  style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid rgba(13,20,27,0.2)', fontSize: '0.84rem', fontFamily: 'inherit' }}
                                />
                                <div style={{ display: 'flex', gap: 8 }}>
                                  <button
                                    onClick={() => handleSaveReviewEdit(r.id)}
                                    disabled={savingReviewEdit}
                                    style={{ padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: '#0D141B', color: '#FFF', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    {savingReviewEdit ? 'Saving...' : 'Save Changes'}
                                  </button>
                                  <button
                                    onClick={() => setEditingReviewId(null)}
                                    style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #D1D5DB', backgroundColor: '#FFF', fontSize: '0.78rem', cursor: 'pointer' }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p style={{ margin: 0, fontSize: '0.84rem', color: '#0D141B' }}>{r.comment || 'No comment text.'}</p>
                            )}
                          </div>

                          {!isEditing && (
                            confirmKey === rowKey ? (
                              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                                <button
                                  onClick={() => handleDeleteReview(r.id)}
                                  disabled={busyId === `del-${rowKey}`}
                                  style={{ padding: '4px 8px', borderRadius: 6, border: 'none', backgroundColor: '#DC2626', color: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                >
                                  Confirm
                                </button>
                                <button
                                  onClick={() => setConfirmKey(null)}
                                  style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #D1D5DB', backgroundColor: '#FFF', fontSize: '0.74rem', cursor: 'pointer' }}
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <span style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                                <button
                                  onClick={() => {
                                    setEditingReviewId(r.id);
                                    setReviewEditForm({ rating: r.rating || 5, review_text: r.comment || '' });
                                    setConfirmKey(null);
                                  }}
                                  title="Edit review"
                                  style={{ background: 'none', border: 'none', color: '#0D141B', cursor: 'pointer', padding: 4 }}
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  onClick={() => setConfirmKey(rowKey)}
                                  title="Delete review"
                                  style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 4 }}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </span>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── MODAL: FULL ACCOUNT DETAILS & LIVE EDITING ─────────────────── */}
      {(selectedUserDetail || userDetailLoading) && (
        <div
          onClick={() => !userDetailLoading && setSelectedUserDetail(null)}
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(13,20,27,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 20, zIndex: 100,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 760, maxHeight: '88vh', overflowY: 'auto',
              backgroundColor: '#FFFFFF', borderRadius: 20, padding: 26,
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
          >
            {userDetailLoading && !selectedUserDetail ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
                <Spinner size={28} color="#0D141B" />
              </div>
            ) : selectedUserDetail && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#C4A15B', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Account ID #{selectedUserDetail.id} · {selectedUserDetail.agency_name || 'VoyageIQ'}
                    </div>
                    <h2 style={{ margin: '4px 0 0', fontSize: '1.35rem', fontWeight: 700 }}>{selectedUserDetail.name}</h2>
                    <div style={{ fontSize: '0.82rem', color: '#6B7280' }}>
                      Joined {formatDate(selectedUserDetail.created_at)}
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedUserDetail(null)}
                    style={{ background: '#F2EBE4', border: 'none', borderRadius: 10, padding: 8, cursor: 'pointer', color: '#0D141B' }}
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Editable Account Form */}
                <form onSubmit={handleSaveUserEdit} style={{ backgroundColor: '#F8F5F1', borderRadius: 14, padding: 16, marginBottom: 18 }}>
                  <h4 style={{ margin: '0 0 12px', fontSize: '0.9rem', fontWeight: 700 }}>Edit Account Profile & Credentials</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Name</label>
                      <input
                        required
                        value={userEditForm.name}
                        onChange={e => setUserEditForm(f => ({ ...f, name: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Email</label>
                      <input
                        type="email"
                        required
                        value={userEditForm.email}
                        onChange={e => setUserEditForm(f => ({ ...f, email: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Account Type</label>
                      <select
                        value={userEditForm.role}
                        onChange={e => setUserEditForm(f => ({ ...f, role: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem', backgroundColor: '#FFFFFF' }}
                      >
                        <option value="traveler">traveler</option>
                        <option value="organizer">curator</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Reset Password (optional)</label>
                      <input
                        type="password"
                        value={userEditForm.new_password}
                        onChange={e => setUserEditForm(f => ({ ...f, new_password: e.target.value }))}
                        placeholder="Leave blank to keep current"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
                    <button
                      type="submit"
                      disabled={savingUserEdit}
                      style={{ padding: '8px 16px', borderRadius: 10, border: 'none', backgroundColor: '#0D141B', color: '#F2EBE4', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {savingUserEdit ? 'Saving...' : 'Save Account Changes'}
                    </button>

                    {confirmKey === `modal-user-${selectedUserDetail.id}` ? (
                      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontSize: '0.76rem', color: '#DC2626', fontWeight: 600 }}>Delete account?</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(selectedUserDetail.id)}
                          style={{ padding: '6px 10px', borderRadius: 8, border: 'none', backgroundColor: '#DC2626', color: '#FFF', fontSize: '0.76rem', cursor: 'pointer' }}
                        >
                          Yes, Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #D1D5DB', backgroundColor: '#FFF', fontSize: '0.76rem', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmKey(`modal-user-${selectedUserDetail.id}`)}
                        style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', color: '#DC2626', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Delete Account
                      </button>
                    )}
                  </div>
                </form>

                {/* Travel Preferences */}
                <div style={{ marginBottom: 16 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 700 }}>Travel Preferences</h4>
                  {selectedUserDetail.preferences ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: '0.78rem' }}>
                      {selectedUserDetail.preferences.travel_style && (
                        <span style={{ padding: '4px 10px', borderRadius: 999, backgroundColor: '#F2EBE4' }}>Style: <strong>{selectedUserDetail.preferences.travel_style}</strong></span>
                      )}
                      {selectedUserDetail.preferences.budget != null && (
                        <span style={{ padding: '4px 10px', borderRadius: 999, backgroundColor: '#F2EBE4' }}>Budget: <strong>{formatCurrency(selectedUserDetail.preferences.budget)}</strong></span>
                      )}
                      {selectedUserDetail.preferences.preferred_destination_types && (
                        <span style={{ padding: '4px 10px', borderRadius: 999, backgroundColor: '#F2EBE4' }}>Places: <strong>{selectedUserDetail.preferences.preferred_destination_types}</strong></span>
                      )}
                      {selectedUserDetail.preferences.preferred_activities && (
                        <span style={{ padding: '4px 10px', borderRadius: 999, backgroundColor: '#F2EBE4' }}>Activities: <strong>{selectedUserDetail.preferences.preferred_activities}</strong></span>
                      )}
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#6B7280' }}>No preferences saved yet.</p>
                  )}
                </div>

                {/* User Trips */}
                <div style={{ marginBottom: 16 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 700 }}>
                    Trips ({(selectedUserDetail.trips || []).length})
                  </h4>
                  {(selectedUserDetail.trips || []).length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#6B7280' }}>No trips created by this account.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedUserDetail.trips.map(t => (
                        <div key={t.id} style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: '#F8F5F1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: '0.82rem' }}>
                          <div>
                            <strong>{t.destination}</strong>
                            <div style={{ fontSize: '0.74rem', color: '#6B7280' }}>
                              {formatDate(t.start_date)} → {formatDate(t.end_date)} · {formatCurrency(t.budget)} · {t.days_count} days
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <select
                              value={t.status}
                              onChange={e => handleTripStatusChange(t.id, e.target.value)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.76rem', backgroundColor: '#FFF' }}
                            >
                              <option value="draft">draft</option>
                              <option value="planned">planned</option>
                              <option value="in_review">in_review</option>
                              <option value="confirmed">confirmed</option>
                              <option value="completed">completed</option>
                              <option value="cancelled">cancelled</option>
                            </select>
                            <button
                              onClick={() => handleDeleteTrip(t.id)}
                              title="Delete trip"
                              style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 4 }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Saved Wishlist */}
                <div style={{ marginBottom: 16 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 700 }}>
                    Saved Wishlist ({(selectedUserDetail.saved_tours || []).length})
                  </h4>
                  {(selectedUserDetail.saved_tours || []).length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#6B7280' }}>No saved places.</p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {selectedUserDetail.saved_tours.map(s => (
                        <span key={s.id} style={{ padding: '5px 10px', borderRadius: 10, backgroundColor: '#F2EBE4', fontSize: '0.78rem' }}>
                          <strong>{s.name}</strong> {s.location ? `· ${s.location}` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Reviews by Account */}
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 700 }}>
                    Reviews ({(selectedUserDetail.reviews || []).length})
                  </h4>
                  {(selectedUserDetail.reviews || []).length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#6B7280' }}>No reviews written.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedUserDetail.reviews.map(r => (
                        <div key={r.id} style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: '#F8F5F1', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, fontSize: '0.8rem' }}>
                          <div>
                            <strong>{r.destination}</strong> <span style={{ color: '#C4A15B' }}>{'★'.repeat(r.rating || 0)}</span>
                            <p style={{ margin: '4px 0 0', color: '#4B5563' }}>{r.comment || 'No comment text.'}</p>
                          </div>
                          <button
                            onClick={() => handleDeleteReview(r.id)}
                            title="Delete review"
                            style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 4 }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: TRIP DETAILS & SCHEDULE EDITOR ─────────────────────── */}
      {(selectedTripDetail || tripDetailLoading) && (
        <div
          onClick={() => !tripDetailLoading && setSelectedTripDetail(null)}
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(13,20,27,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 20, zIndex: 100,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 680, maxHeight: '88vh', overflowY: 'auto',
              backgroundColor: '#FFFFFF', borderRadius: 20, padding: 26,
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
          >
            {tripDetailLoading && !selectedTripDetail ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
                <Spinner size={28} color="#0D141B" />
              </div>
            ) : selectedTripDetail && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#C4A15B', textTransform: 'uppercase' }}>
                      Trip #{selectedTripDetail.id} · Traveler: {selectedTripDetail.traveler_name}
                    </div>
                    <h2 style={{ margin: '4px 0 0', fontSize: '1.3rem', fontWeight: 700 }}>{selectedTripDetail.destination}</h2>
                  </div>
                  <button
                    onClick={() => setSelectedTripDetail(null)}
                    style={{ background: '#F2EBE4', border: 'none', borderRadius: 10, padding: 8, cursor: 'pointer', color: '#0D141B' }}
                  >
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleSaveTripEdit} style={{ backgroundColor: '#F8F5F1', borderRadius: 14, padding: 16, marginBottom: 18 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Destination</label>
                      <input
                        required
                        value={tripEditForm.destination}
                        onChange={e => setTripEditForm(f => ({ ...f, destination: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Start Date</label>
                      <input
                        type="date"
                        value={tripEditForm.start_date}
                        onChange={e => setTripEditForm(f => ({ ...f, start_date: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>End Date</label>
                      <input
                        type="date"
                        min={tripEditForm.start_date || undefined}
                        value={tripEditForm.end_date}
                        onChange={e => setTripEditForm(f => ({ ...f, end_date: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Budget (USD)</label>
                      <input
                        type="number"
                        min="0"
                        value={tripEditForm.budget}
                        onChange={e => setTripEditForm(f => ({ ...f, budget: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: 4 }}>Status</label>
                      <select
                        value={tripEditForm.status}
                        onChange={e => setTripEditForm(f => ({ ...f, status: e.target.value }))}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(13,20,27,0.18)', fontSize: '0.84rem', backgroundColor: '#FFFFFF' }}
                      >
                        <option value="draft">draft</option>
                        <option value="planned">planned</option>
                        <option value="in_review">in_review</option>
                        <option value="confirmed">confirmed</option>
                        <option value="completed">completed</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={tripEditForm.is_public}
                          onChange={e => setTripEditForm(f => ({ ...f, is_public: e.target.checked }))}
                        />
                        <Globe size={14} /> Public Community Plan
                      </label>
                    </div>
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <button
                      type="submit"
                      disabled={savingTripEdit}
                      style={{ padding: '8px 16px', borderRadius: 10, border: 'none', backgroundColor: '#0D141B', color: '#F2EBE4', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {savingTripEdit ? 'Saving...' : 'Save Trip Changes'}
                    </button>
                  </div>
                </form>

                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', fontWeight: 700 }}>
                    Itinerary Days ({(selectedTripDetail.itineraries || []).length})
                  </h4>
                  {(selectedTripDetail.itineraries || []).length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#6B7280' }}>No itinerary days saved for this trip.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedTripDetail.itineraries.map(d => (
                        <div key={d.id} style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: '#F8F5F1', fontSize: '0.8rem' }}>
                          <strong>Day {d.day_number}: {d.title}</strong>
                          <p style={{ margin: '4px 0 0', color: '#4B5563', whiteSpace: 'pre-line' }}>{d.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
