import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff, Compass, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { userApi } from '../services/organizerService';
import { PrimaryButton, ErrorBanner, Spinner } from '../components/NavElements';
import AppLogo from '../components/AppLogo';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const sessionExpired = location.state?.sessionExpired;

  const [mode, setMode]       = useState('login'); // 'login' | 'register'
  const [role, setRole]       = useState('traveler'); // 'traveler' | 'organizer'
  const [name, setName]       = useState('');
  const [email, setEmail]     = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const effectiveRole = (role === 'organizer' || email.toLowerCase().includes('organizer') || email.toLowerCase().includes('curator')) ? 'organizer' : 'traveler';

      if (mode === 'login') {
        const data = await api.post('/login', { email, password });
        login(data.access_token, {
          name: data.name || email.split('@')[0],
          email: data.email || email,
          role: effectiveRole,
        });
        if (effectiveRole === 'organizer') {
          navigate('/organizer');
        } else {
          // Check if traveler already has preferences configured
          try {
            await userApi.getPreferences();
            navigate('/');
          } catch {
            // First time login without preferences set -> guide to onboarding!
            navigate('/onboarding');
          }
        }
      } else {
        const data = await api.post('/register', { name, email, password });
        login(data.access_token, {
          name: data.name || name,
          email: data.email || email,
          role: effectiveRole,
        });
        if (effectiveRole === 'organizer') {
          navigate('/organizer');
        } else {
          // New traveler registration -> directly to onboarding!
          navigate('/onboarding');
        }
      }
    } catch (err) {
      const msg = err.message || 'Login failed.';
      if (mode === 'login' && msg.toLowerCase().includes('invalid email or password')) {
        setError('Invalid email or password. If you have not created an account yet, click "Create one" below.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  const inputStyle = {
    width: '100%', boxSizing: 'border-box',
    border: '1.5px solid rgba(13,20,27,0.18)',
    borderRadius: 10, padding: '13px 16px',
    fontSize: '0.875rem', color: '#0D141B',
    backgroundColor: 'rgba(255,255,255,0.6)',
    fontFamily: "'Inter', system-ui, sans-serif",
    outline: 'none', transition: 'border-color 0.2s',
  };

  return (
    <div className="page-enter" style={{
      display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden',
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      {/* Left — form */}
      <div style={{
        width: '45%', height: '100%', backgroundColor: '#F2EBE4',
        display: 'flex', flexDirection: 'column', padding: '44px 56px',
        boxSizing: 'border-box', overflowY: 'auto',
      }}>
        <div style={{ marginBottom: 48 }}><AppLogo showWordmark={true} size={38} to="/" /></div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', maxWidth: 380 }}>
          <h1 style={{
            fontSize: '1.75rem', fontWeight: 600, color: '#0D141B',
            letterSpacing: '-0.03em', margin: '0 0 6px',
          }}>
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </h1>
          <p style={{ fontSize: '0.82rem', color: '#6b7280', marginBottom: 32 }}>
            {mode === 'login'
              ? 'Sign in to your VoyageIQ account'
              : 'Join VoyageIQ and start your journey'}
          </p>

          {location.state?.accountDeleted && (
            <div style={{
              marginBottom: 20,
              padding: '10px 14px',
              borderRadius: 10,
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              color: '#065f46',
              fontSize: '0.82rem',
              lineHeight: 1.45,
            }}>
              Your VoyageIQ account and associated data have been permanently deleted.
            </div>
          )}

          {sessionExpired && (
            <div style={{
              marginBottom: 20,
              padding: '10px 14px',
              borderRadius: 10,
              backgroundColor: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.22)',
              color: '#b91c1c',
              fontSize: '0.82rem',
              lineHeight: 1.45,
            }}>
              Your previous session has expired. Please sign in to resume your journey.
            </div>
          )}

          {/* Role selector */}
          <div style={{
            display: 'flex', gap: 8, marginBottom: 24,
            backgroundColor: 'rgba(13,20,27,0.07)', padding: 4, borderRadius: 12,
          }}>
            {[
              { key: 'traveler', label: 'Traveler', icon: Compass },
              { key: 'organizer', label: 'Travel Concierge', icon: Sparkles },
            ].map(({ key, label, icon: RoleIcon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setRole(key)}
                style={{
                  flex: 1, padding: '10px 0',
                  borderRadius: 9, border: 'none',
                  backgroundColor: role === key ? '#0D141B' : 'transparent',
                  color: role === key ? '#F2EBE4' : '#6b7280',
                  fontSize: '0.78rem', fontWeight: 600,
                  cursor: 'pointer', transition: 'all 0.2s',
                  fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                }}
              >
                <RoleIcon size={14} color={role === key ? '#C4A15B' : 'currentColor'} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode === 'register' && (
              <input
                type="text" placeholder="Full name" value={name}
                onChange={e => setName(e.target.value)}
                required style={inputStyle}
                onFocus={e => e.target.style.borderColor = '#0D141B'}
                onBlur={e => e.target.style.borderColor = 'rgba(13,20,27,0.18)'}
              />
            )}
            <input
              type="email" placeholder="Email address" value={email}
              onChange={e => setEmail(e.target.value)}
              required style={inputStyle}
              onFocus={e => e.target.style.borderColor = '#0D141B'}
              onBlur={e => e.target.style.borderColor = 'rgba(13,20,27,0.18)'}
            />
            <div style={{ position: 'relative', width: '100%' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                style={{ ...inputStyle, paddingRight: 44 }}
                onFocus={e => e.target.style.borderColor = '#0D141B'}
                onBlur={e => e.target.style.borderColor = 'rgba(13,20,27,0.18)'}
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  padding: 4,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#6b7280',
                  transition: 'color 0.2s',
                }}
                onMouseEnter={e => e.currentTarget.style.color = '#0D141B'}
                onMouseLeave={e => e.currentTarget.style.color = '#6b7280'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            <ErrorBanner message={error} />

            <PrimaryButton type="submit" disabled={loading} style={{ width: '100%', padding: '14px 0', marginTop: 4 }}>
              {loading ? <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Spinner size={16} color="#F2EBE4" /> {mode === 'login' ? 'Signing in…' : 'Creating account…'}
              </span> : (mode === 'login' ? 'Sign In' : 'Create Account')}
            </PrimaryButton>
          </form>

          <button
            onClick={() => { setMode(m => m === 'login' ? 'register' : 'login'); setError(''); }}
            style={{
              marginTop: 18, background: 'none', border: 'none',
              cursor: 'pointer', fontSize: '0.82rem', color: '#6b7280',
              fontFamily: 'inherit',
            }}
          >
            {mode === 'login'
              ? "Don't have an account? Create one"
              : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>

      {/* Right — image */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        <img
          src="https://images.unsplash.com/photo-1527668752968-14dc70a27c95?q=80&w=2000&auto=format&fit=crop"
          alt="Alpine landscape"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          draggable={false}
        />
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(135deg, rgba(0,0,0,0.2) 0%, transparent 60%)',
        }} />
        {/* Quote */}
        <div style={{
          position: 'absolute', bottom: 56, left: 48,
          color: 'white',
        }}>
          <p style={{
            fontSize: 'clamp(1.4rem, 2.5vw, 2.2rem)', fontWeight: 500,
            letterSpacing: '-0.03em', lineHeight: 1.2, margin: '0 0 10px',
            maxWidth: 340, textShadow: '0 2px 20px rgba(0,0,0,0.3)',
          }}>
            "The world is a book,<br />and those who do not<br />travel read only one page."
          </p>
          <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.65)', letterSpacing: '0.08em' }}>
            — Saint Augustine
          </p>
        </div>
      </div>
    </div>
  );
}
