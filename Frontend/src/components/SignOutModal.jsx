import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, X } from 'lucide-react';
import { BrandEmblem } from './NavElements';

/**
 * SignOutModal — Luxury confirmation dialog for ending a user session.
 * Replaces immediate jarring sign-outs with an elegant confirmation modal.
 * Uses modern Switzer/Inter typography matching the VoyageIQ design system.
 */
export default function SignOutModal({ isOpen, onConfirm, onCancel, role = 'traveler', userName = '' }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        onCancel();
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Prevent body scrolling while modal is open
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const isOrganizer = role === 'organizer';

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="signout-modal-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(13, 20, 27, 0.55)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        padding: 20,
        animation: 'fadeIn 0.2s ease-out',
        isolation: 'isolate',
        userSelect: 'none',
        outline: 'none',
        fontFamily: "'Switzer', 'Inter', system-ui, -apple-system, sans-serif",
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 410,
          backgroundColor: '#F2EBE4',
          borderRadius: 24,
          padding: '32px 28px 26px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.24), 0 6px 20px rgba(0,0,0,0.1)',
          border: '1px solid rgba(13, 20, 27, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          boxSizing: 'border-box',
          isolation: 'isolate',
          outline: 'none',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close dialog"
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            background: 'none',
            border: 'none',
            color: 'rgba(13, 20, 27, 0.45)',
            cursor: 'pointer',
            padding: 6,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.15s ease',
            outline: 'none',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.08)';
            e.currentTarget.style.color = '#0D141B';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = 'rgba(13, 20, 27, 0.45)';
          }}
        >
          <X size={18} />
        </button>

        {/* Brand Emblem in Soft Accent Circle */}
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            backgroundColor: 'rgba(13, 20, 27, 0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          <BrandEmblem size={24} />
        </div>

        {/* Title — Switzer / Inter Modern Luxury Sans */}
        <h3
          id="signout-modal-title"
          style={{
            margin: '0 0 8px',
            fontSize: '1.25rem',
            fontWeight: 600,
            color: '#0D141B',
            fontFamily: "'Switzer', 'Inter', system-ui, -apple-system, sans-serif",
            letterSpacing: '-0.025em',
            lineHeight: 1.25,
            outline: 'none',
          }}
        >
          Sign out of VoyageIQ?
        </h3>

        {/* Subtitle / Descriptive notice */}
        <p
          style={{
            margin: '0 0 24px',
            fontSize: '0.84rem',
            color: 'rgba(13, 20, 27, 0.65)',
            lineHeight: 1.55,
            letterSpacing: '-0.005em',
            maxWidth: 330,
            fontFamily: "'Switzer', 'Inter', system-ui, -apple-system, sans-serif",
          }}
        >
          {isOrganizer
            ? `Are you sure you want to exit Curator Studio? Any active client profiles and custom proposals remain securely synced.`
            : `Are you sure you want to end your session? Your saved journeys, custom itineraries, and preferences remain safely stored.`}
        </p>

        {/* Action Buttons */}
        <div style={{ display: 'flex', width: '100%', gap: 12 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              flex: 1,
              padding: '11px 16px',
              borderRadius: 14,
              border: '1px solid rgba(13, 20, 27, 0.16)',
              backgroundColor: '#FFFFFF',
              color: '#0D141B',
              fontSize: '0.84rem',
              fontWeight: 600,
              fontFamily: "'Switzer', 'Inter', system-ui, -apple-system, sans-serif",
              letterSpacing: '-0.01em',
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              outline: 'none',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.backgroundColor = 'rgba(13,20,27,0.04)';
              e.currentTarget.style.borderColor = 'rgba(13,20,27,0.25)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = '#FFFFFF';
              e.currentTarget.style.borderColor = 'rgba(13, 20, 27, 0.16)';
            }}
          >
            Stay Signed In
          </button>

          <button
            type="button"
            onClick={onConfirm}
            style={{
              flex: 1,
              padding: '11px 16px',
              borderRadius: 14,
              border: 'none',
              backgroundColor: '#0D141B',
              color: '#F2EBE4',
              fontSize: '0.84rem',
              fontWeight: 600,
              fontFamily: "'Switzer', 'Inter', system-ui, -apple-system, sans-serif",
              letterSpacing: '-0.01em',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              transition: 'all 0.18s ease',
              boxShadow: '0 2px 8px rgba(13,20,27,0.18)',
              outline: 'none',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.backgroundColor = '#1c2833';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = '#0D141B';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
          >
            <LogOut size={14} color="currentColor" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
