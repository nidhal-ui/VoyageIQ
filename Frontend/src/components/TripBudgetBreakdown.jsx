import React from 'react';
import { formatCurrencyAmount } from '../utils/locationCurrency';

function fmtCurrency(amount, currency = 'USD') {
  return formatCurrencyAmount(amount, currency || 'USD');
}

export default function TripBudgetBreakdown({
  totalBudget = 0,
  currency = 'USD',
  duration = 1,
  groupSize = 1,
  selectedHotel = null,
  accomCost = 0,
  diningCost = 0,
  transitCost = 0,
  actsCost = 0,
  markupAmount = 0,
  markupPct = 0,
  transportTier = 'standard',
  onChangeTransportTier = null,
  onBrowseStays = null,
  originTravel = null,
  transportPreference = null,
}) {
  const nights = Math.max(duration - 1, 1);
  const safeBase = Math.max(accomCost + diningCost + transitCost + actsCost, 1);
  const effectiveTotal = totalBudget || (safeBase + markupAmount);
  const perPerson = Math.round(effectiveTotal / Math.max(groupSize, 1));
  const perDay = Math.round(effectiveTotal / Math.max(duration, 1));

  const accomPct = Math.round((accomCost / safeBase) * 100);
  const diningPct = Math.round((diningCost / safeBase) * 100);
  const transitPct = Math.round((transitCost / safeBase) * 100);
  const actsPct = Math.max(0, 100 - accomPct - diningPct - transitPct);

  // Minute granular spend estimates
  const breakfastTea = Math.round(diningCost * 0.25);
  const lunchMain = Math.round(diningCost * 0.40);
  const dinnerSnacks = Math.max(0, diningCost - breakfastTea - lunchMain);

  const localFuelFare = Math.round(transitCost * 0.70);
  const parkingTolls = Math.max(0, transitCost - localFuelFare);

  const entryTickets = Math.round(actsCost * 0.55);
  const rentalsGuides = Math.round(actsCost * 0.30);
  const miscBuffer = Math.max(0, actsCost - entryTickets - rentalsGuides);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Hero Summary Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0D141B 0%, #17222D 100%)',
          color: '#F2EBE4',
          borderRadius: 20,
          padding: '24px 28px',
          boxShadow: '0 12px 32px rgba(13,20,27,0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#C4A15B',
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
            }}
          >
            Estimated Trip Budget
          </span>
          <h3
            style={{
              fontSize: '2.1rem',
              fontWeight: 800,
              color: '#FFFFFF',
              margin: '4px 0',
              letterSpacing: '-0.03em',
            }}
          >
            {fmtCurrency(effectiveTotal, currency)}
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'rgba(242,235,228,0.72)', margin: 0 }}>
            {fmtCurrency(perPerson, currency)} per person · {fmtCurrency(perDay, currency)} / day ·{' '}
            {duration} {duration === 1 ? 'day' : 'days'} ({groupSize} {groupSize === 1 ? 'traveler' : 'travelers'})
          </p>
        </div>

        <div style={{ textAlign: 'right' }}>
          <span
            style={{
              display: 'inline-block',
              backgroundColor: 'rgba(196,161,91,0.16)',
              border: '1px solid rgba(196,161,91,0.35)',
              color: '#C4A15B',
              borderRadius: 9999,
              padding: '6px 14px',
              fontSize: '0.74rem',
              fontWeight: 700,
            }}
          >
            {selectedHotel ? `Stay: ${selectedHotel.name}` : 'No overnight stay added'}
          </span>
        </div>
      </div>

      {/* Expense Distribution Bar */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 16,
          padding: '18px 22px',
          border: '1px solid rgba(13,20,27,0.08)',
          boxShadow: '0 2px 10px rgba(13,20,27,0.03)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#0D141B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Where Your Budget Goes
          </span>
          <span style={{ fontSize: '0.72rem', color: '#6B7280' }}>
            Live split across every spend category
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            height: 10,
            borderRadius: 9999,
            overflow: 'hidden',
            backgroundColor: '#F3F4F6',
            marginBottom: 12,
          }}
        >
          {accomPct > 0 && <div style={{ width: `${accomPct}%`, backgroundColor: '#0D141B' }} />}
          <div style={{ width: `${diningPct}%`, backgroundColor: '#D97706' }} />
          <div style={{ width: `${transitPct}%`, backgroundColor: '#4B5563' }} />
          <div style={{ width: `${actsPct}%`, backgroundColor: '#0284c7' }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: '0.74rem', color: '#4B5563' }}>
          <span><strong style={{ color: '#0D141B' }}>●</strong> Stays ({accomPct}%)</span>
          <span><strong style={{ color: '#D97706' }}>●</strong> Food & Tea ({diningPct}%)</span>
          <span><strong style={{ color: '#4B5563' }}>●</strong> Transport & Fuel ({transitPct}%)</span>
          <span><strong style={{ color: '#0284c7' }}>●</strong> Tickets & Activities ({actsPct}%)</span>
        </div>
      </div>

      {/* Minute Granular Spend Breakdown */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 16,
          padding: '20px 24px',
          border: '1px solid rgba(13,20,27,0.08)',
          boxShadow: '0 2px 10px rgba(13,20,27,0.03)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B', margin: 0 }}>
          Detailed Spend Breakdown
        </h4>

        {/* 1. Stays */}
        <div style={{ paddingBottom: 14, borderBottom: '1px solid rgba(13,20,27,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <strong style={{ fontSize: '0.86rem', color: '#0D141B' }}>1. Stays & Overnight Lodging</strong>
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B' }}>
              {fmtCurrency(accomCost, currency)}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#6B7280' }}>
            <span>
              {selectedHotel
                ? `${selectedHotel.name} (${nights} night${nights > 1 ? 's' : ''} × ${fmtCurrency(selectedHotel.price_per_night, currency)})`
                : 'No stay selected (day trip / staying with friends)'}
            </span>
            {onBrowseStays && (
              <button
                type="button"
                onClick={onBrowseStays}
                style={{ background: 'none', border: 'none', color: '#C4A15B', cursor: 'pointer', fontWeight: 600, padding: 0 }}
              >
                {selectedHotel ? 'Change stay →' : 'Browse stays →'}
              </button>
            )}
          </div>
        </div>

        {/* 2. Food, Tea & Water */}
        <div style={{ paddingBottom: 14, borderBottom: '1px solid rgba(13,20,27,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.86rem', color: '#0D141B' }}>2. Food, Tea Breaks & Water</strong>
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B' }}>
              {fmtCurrency(diningCost, currency)}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, fontSize: '0.74rem', color: '#4B5563' }}>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Morning Tea & Breakfast: <strong>{fmtCurrency(breakfastTea, currency)}</strong>
            </div>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Lunch & Local Meals: <strong>{fmtCurrency(lunchMain, currency)}</strong>
            </div>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Evening Snacks & Dinner: <strong>{fmtCurrency(dinnerSnacks, currency)}</strong>
            </div>
          </div>
        </div>

        {/* 3. Getting Around */}
        <div style={{ paddingBottom: 14, borderBottom: '1px solid rgba(13,20,27,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.86rem', color: '#0D141B' }}>3. Getting Around, Fuel & Transfers</strong>
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B' }}>
              {fmtCurrency(transitCost, currency)}
            </span>
          </div>
          {(transportPreference || originTravel?.summary_line) && (
            <div style={{ fontSize: '0.73rem', color: '#4B5563', marginBottom: 8, lineHeight: 1.45 }}>
              {transportPreference && <span>Mode: <strong style={{ color: '#0D141B' }}>{transportPreference}</strong></span>}
              {transportPreference && originTravel?.summary_line && <span> · </span>}
              {originTravel?.summary_line && (
                <span>{originTravel.summary_line.replace(/\*\*/g, '')}</span>
              )}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, fontSize: '0.74rem', color: '#4B5563', marginBottom: onChangeTransportTier ? 8 : 0 }}>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Local Bus / Auto / Fuel: <strong>{fmtCurrency(localFuelFare, currency)}</strong>
            </div>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Parking, Tolls & Short Rides: <strong>{fmtCurrency(parkingTolls, currency)}</strong>
            </div>
          </div>
          {onChangeTransportTier && (
            <div style={{ display: 'flex', gap: 14, fontSize: '0.74rem', marginTop: 6 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontWeight: transportTier === 'chauffeur' ? 700 : 400 }}>
                <input type="radio" name="transTier" checked={transportTier === 'chauffeur'} onChange={() => onChangeTransportTier('chauffeur')} />
                Private Cab / Car
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontWeight: transportTier === 'standard' ? 700 : 400 }}>
                <input type="radio" name="transTier" checked={transportTier === 'standard'} onChange={() => onChangeTransportTier('standard')} />
                Local Transit / Shared Rides
              </label>
            </div>
          )}
        </div>

        {/* 4. Tickets, Activities & Buffer */}
        <div style={{ paddingBottom: markupAmount > 0 ? 14 : 0, borderBottom: markupAmount > 0 ? '1px solid rgba(13,20,27,0.06)' : 'none' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: '0.86rem', color: '#0D141B' }}>4. Entry Tickets, Activities & Emergency Buffer</strong>
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0D141B' }}>
              {fmtCurrency(actsCost, currency)}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, fontSize: '0.74rem', color: '#4B5563' }}>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Viewpoints & Park Entries: <strong>{fmtCurrency(entryTickets, currency)}</strong>
            </div>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Local Rides / Boating / Guides: <strong>{fmtCurrency(rentalsGuides, currency)}</strong>
            </div>
            <div style={{ backgroundColor: '#F9FAFB', padding: '8px 10px', borderRadius: 10 }}>
              Cash / Rain & Emergency Buffer: <strong>{fmtCurrency(miscBuffer, currency)}</strong>
            </div>
          </div>
        </div>

        {markupAmount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: '#4B5563' }}>
            <span>Planning & Support Fee ({markupPct}%)</span>
            <strong style={{ color: '#0D141B' }}>{fmtCurrency(markupAmount, currency)}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
