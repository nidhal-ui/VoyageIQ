import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const CATEGORY_COLORS = {
  attraction: '#0D141B',
  food: '#D97706',
  stay: '#2563EB',
  center: '#15803D',
};

function createPinIcon(color, label) {
  return L.divIcon({
    className: 'voyageiq-map-pin',
    html: `<div style="
      display:flex;align-items:center;justify-content:center;
      width:28px;height:28px;border-radius:9999px;
      background:${color};color:#FFFFFF;
      border:2.5px solid #F2EBE4;
      box-shadow:0 4px 12px rgba(13,20,27,0.35);
      font-size:11px;font-weight:700;font-family:Inter,sans-serif;
    ">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function createDestinationIcon() {
  return L.divIcon({
    className: 'voyageiq-dest-pin',
    html: `<div style="
      position:relative;display:flex;align-items:center;justify-content:center;
      width:36px;height:36px;border-radius:9999px;
      background:#15803D;color:#FFFFFF;
      border:3px solid #FFFFFF;
      box-shadow:0 0 0 6px rgba(21,128,61,0.22), 0 6px 16px rgba(13,20,27,0.4);
      font-size:15px;font-weight:700;font-family:Inter,sans-serif;
    ">📍</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

export default function TripMapView({ mapData, destination, selectedHotel }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const destMarkerRef = useRef(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'food' | 'attraction' | 'stay'

  const centerCoords = mapData?.center;
  const attractions = mapData?.attractions || [];
  const foodSpots = mapData?.food_spots || [];
  const hotels = mapData?.hotels || [];

  const allPoints = [
    ...attractions.map((p, idx) => ({ ...p, category: 'attraction', badge: `A${idx + 1}` })),
    ...foodSpots.map((p, idx) => ({ ...p, category: 'food', badge: `F${idx + 1}` })),
    ...hotels.map((p, idx) => ({ ...p, category: 'stay', badge: `S${idx + 1}` })),
  ].filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number');

  const visiblePoints = filter === 'all' ? allPoints : allPoints.filter((p) => p.category === filter);

  const fallbackCenter = centerCoords
    ? [centerCoords.latitude, centerCoords.longitude]
    : allPoints[0]
      ? [allPoints[0].latitude, allPoints[0].longitude]
      : null;

  useEffect(() => {
    if (!mapContainerRef.current || !fallbackCenter) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapContainerRef.current, {
      center: fallbackCenter,
      zoom: 13,
      zoomControl: true,
    });
    mapInstanceRef.current = map;

    // Clean real street map tiles with zero API key or watermark, styled for VoyageIQ palette
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const bounds = [];

    if (centerCoords?.latitude && centerCoords?.longitude) {
      const cLatLng = [centerCoords.latitude, centerCoords.longitude];
      bounds.push(cLatLng);
      const destGmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;
      const marker = L.marker(cLatLng, { icon: createDestinationIcon(), zIndexOffset: 1000 })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;min-width:170px;line-height:1.45;">
            <span style="font-size:10px;color:#15803D;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">Your Destination</span><br/>
            <strong style="color:#0D141B;font-size:13px;">${destination}</strong><br/>
            <a href="${destGmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#0D141B;text-decoration:underline;">Open in Google Maps ↗</a>
          </div>`
        );
      destMarkerRef.current = marker;
    }

    const routeCoords = [];
    visiblePoints.forEach((pt) => {
      const latlng = [pt.latitude, pt.longitude];
      bounds.push(latlng);
      if (pt.category === 'attraction' || pt.category === 'food') {
        routeCoords.push(latlng);
      }
      const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${pt.name} ${pt.address || destination}`)}`;
      const distStr = pt.distance_km != null ? `<span style="color:#6B7280;font-size:11px;">~${pt.distance_km} km away</span><br/>` : '';
      const ratingStr = pt.rating ? `<span style="color:#D97706;font-weight:600;font-size:11px;">★ ${pt.rating}</span> ` : '';
      const activeStayNote = selectedHotel && selectedHotel.name === pt.name ? ' · <b>Selected Stay</b>' : '';

      L.marker(latlng, { icon: createPinIcon(CATEGORY_COLORS[pt.category] || '#0D141B', pt.badge) })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;min-width:180px;line-height:1.45;">
            <strong style="color:#0D141B;font-size:13px;">${pt.name}</strong>${activeStayNote}<br/>
            ${ratingStr}${distStr}
            <span style="font-size:11px;color:#4B5563;">${pt.address || ''}</span><br/>
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#0D141B;text-decoration:underline;">Open in Google Maps ↗</a>
          </div>`
        );
    });

    if (routeCoords.length > 1) {
      L.polyline(routeCoords, {
        color: '#0D141B',
        weight: 2.5,
        opacity: 0.45,
        dashArray: '6, 8',
      }).addTo(map);
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [filter, mapData, destination, selectedHotel?.name]);

  function handleReturnToLocation() {
    if (!mapInstanceRef.current || !fallbackCenter) return;
    mapInstanceRef.current.flyTo(fallbackCenter, 14, { duration: 0.8 });
    if (destMarkerRef.current) {
      setTimeout(() => {
        destMarkerRef.current?.openPopup();
      }, 450);
    }
  }

  const googleMapsAreaUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0D141B', margin: '0 0 3px' }}>
            Trip Map — {destination}
          </h3>
          <p style={{ fontSize: '0.76rem', color: '#6B7280', margin: 0 }}>
            Explore nearby food spots, attractions, and optional stays around your route.
          </p>
        </div>

        <a
          href={googleMapsAreaUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            backgroundColor: '#0D141B',
            color: '#F2EBE4',
            padding: '7px 14px',
            borderRadius: 9999,
            fontSize: '0.74rem',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Open in Google Maps ↗
        </a>
      </div>

      {/* Category Filter Pills */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { key: 'all', label: `All (${allPoints.length})`, dot: '#0D141B' },
          { key: 'food', label: `Food & Breaks (${foodSpots.length})`, dot: '#D97706' },
          { key: 'attraction', label: `Sights (${attractions.length})`, dot: '#0D141B' },
          { key: 'stay', label: `Stays (${hotels.length})`, dot: '#2563EB' },
        ].map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 9999,
                border: active ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.14)',
                backgroundColor: active ? '#0D141B' : '#FFFFFF',
                color: active ? '#F2EBE4' : '#0D141B',
                fontSize: '0.74rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: active ? '#F2EBE4' : item.dot }} />
              {item.label}
            </button>
          );
        })}
      </div>

      {fallbackCenter ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid rgba(13,20,27,0.12)',
              boxShadow: '0 8px 24px rgba(13,20,27,0.08)',
              position: 'relative',
            }}
          >
            {/* Floating Return to User's Destination Button */}
            <button
              type="button"
              onClick={handleReturnToLocation}
              title={`Center map back on ${destination}`}
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 500,
                backgroundColor: '#FFFFFF',
                color: '#0D141B',
                border: '1.5px solid rgba(13,20,27,0.18)',
                borderRadius: 9999,
                padding: '7px 14px',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(13,20,27,0.18)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>📍</span>
              <span>Return to {destination.split(',')[0]}</span>
            </button>

            {/* Custom warm VoyageIQ tone applied to map canvas */}
            <div
              ref={mapContainerRef}
              style={{
                width: '100%',
                height: 410,
                filter: 'sepia(0.14) saturate(0.95) contrast(1.03)',
              }}
            />
          </div>

          {/* Clear Pin Legend */}
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.72rem', color: '#4B5563', padding: '2px 4px' }}>
            <span><strong style={{ color: '#15803D' }}>📍</strong> Your Destination ({destination.split(',')[0]})</span>
            <span><strong style={{ color: '#D97706' }}>● F1+</strong> Food & Breaks</span>
            <span><strong style={{ color: '#0D141B' }}>● A1+</strong> Sights</span>
            <span><strong style={{ color: '#2563EB' }}>● S1+</strong> Optional Stays</span>
          </div>
        </div>
      ) : (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 16,
            padding: 28,
            textAlign: 'center',
            border: '1px solid rgba(13,20,27,0.08)',
          }}
        >
          <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: '#4B5563' }}>
            Coordinates are not available yet for this destination.
          </p>
          <a
            href={googleMapsAreaUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-block',
              backgroundColor: '#0D141B',
              color: '#F2EBE4',
              padding: '8px 16px',
              borderRadius: 9999,
              fontSize: '0.78rem',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            View {destination} on Google Maps ↗
          </a>
        </div>
      )}
    </div>
  );
}
