import React, { useEffect, useMemo, useRef, useState } from 'react';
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
      width:34px;height:34px;border-radius:9999px;
      background:#15803D;color:#FFFFFF;
      border:3px solid #FFFFFF;
      box-shadow:0 0 0 5px rgba(21,128,61,0.22), 0 6px 16px rgba(13,20,27,0.4);
      font-size:14px;font-weight:700;font-family:Inter,sans-serif;
    ">📍</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
  });
}

function createOriginIcon() {
  return L.divIcon({
    className: 'voyageiq-origin-pin',
    html: `<div style="
      position:relative;display:flex;align-items:center;justify-content:center;
      width:34px;height:34px;border-radius:9999px;
      background:#0D141B;color:#F2EBE4;
      border:3px solid #FFFFFF;
      box-shadow:0 0 0 5px rgba(13,20,27,0.18), 0 6px 16px rgba(13,20,27,0.35);
      font-size:14px;font-weight:700;font-family:Inter,sans-serif;
    ">🏠</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
  });
}

export function buildGoogleMapsDirectionsUrl({ origin, destination, travelMode = '', waypoints = [] }) {
  const low = String(travelMode || '').toLowerCase();
  let gmapsMode = 'driving';
  if (/transit|train|rail|bus|metro|public|shared|flight|fly|air/.test(low)) {
    gmapsMode = 'transit';
  } else if (/walk/.test(low)) {
    gmapsMode = 'walking';
  } else if (/bicycl|cycl/.test(low)) {
    gmapsMode = 'bicycling';
  }
  const params = new URLSearchParams({
    api: '1',
    origin: String(origin || '').trim(),
    destination: String(destination || '').trim(),
    travelmode: gmapsMode,
  });
  const cleanWps = (waypoints || []).map((w) => String(w || '').trim()).filter(Boolean).slice(0, 8);
  if (cleanWps.length > 0) {
    params.set('waypoints', cleanWps.join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Interactive Journey Route Map (reused inside chat route preview cards and full Map tab).
 */
export function RouteMiniMap({
  originTravel,
  height = 200,
  compact = false,
  selectedRouteIdx: controlledIdx,
  onSelectRouteIdx,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [internalIdx, setInternalIdx] = useState(0);

  const routes = Array.isArray(originTravel?.routes) ? originTravel.routes : [];
  const activeIdx = typeof controlledIdx === 'number' ? controlledIdx : internalIdx;
  const setActiveIdx = onSelectRouteIdx || setInternalIdx;
  const activeRoute = routes[activeIdx] || routes[0] || null;

  const originLatLng =
    typeof originTravel?.origin_coords?.latitude === 'number' &&
    typeof originTravel?.origin_coords?.longitude === 'number'
      ? [originTravel.origin_coords.latitude, originTravel.origin_coords.longitude]
      : null;

  const destLatLng =
    typeof originTravel?.dest_coords?.latitude === 'number' &&
    typeof originTravel?.dest_coords?.longitude === 'number'
      ? [originTravel.dest_coords.latitude, originTravel.dest_coords.longitude]
      : null;

  const gmapsDirectionsUrl =
    activeRoute?.google_maps_directions_url ||
    originTravel?.google_maps_directions_url ||
    buildGoogleMapsDirectionsUrl({
      origin: originTravel?.origin || '',
      destination: originTravel?.destination || '',
      travelMode: activeRoute?.travel_mode || '',
    });

  useEffect(() => {
    setActiveIdx(0);
  }, [originTravel?.origin, originTravel?.destination]);

  useEffect(() => {
    if (!containerRef.current) return;
    const seedCoords =
      (activeRoute?.polyline?.length && activeRoute.polyline[0]) ||
      originLatLng ||
      destLatLng;
    if (!seedCoords) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: seedCoords,
      zoom: 7,
      zoomControl: !compact,
      attributionControl: !compact,
    });
    mapRef.current = map;

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const bounds = [];

    // Draw inactive alternative routes first, then active route on top
    routes.forEach((rt, idx) => {
      if (idx === activeIdx) return;
      const pts = Array.isArray(rt?.polyline) && rt.polyline.length > 1 ? rt.polyline : null;
      if (!pts) return;
      pts.forEach((p) => bounds.push(p));
      const poly = L.polyline(pts, {
        color: '#64748B',
        weight: 3,
        opacity: 0.5,
        dashArray: '6, 6',
      }).addTo(map);
      poly.on('click', () => setActiveIdx(idx));
    });

    const activePts =
      (Array.isArray(activeRoute?.polyline) && activeRoute.polyline.length > 1
        ? activeRoute.polyline
        : null) ||
      (originLatLng && destLatLng ? [originLatLng, destLatLng] : null);

    if (activePts) {
      activePts.forEach((p) => bounds.push(p));
      const isAir = !originTravel?.is_road_reachable || activeRoute?.travel_mode === 'FLIGHT';
      L.polyline(activePts, {
        color: isAir ? '#2563EB' : '#15803D',
        weight: 4.5,
        opacity: 0.9,
        ...(isAir ? { dashArray: '8, 7' } : {}),
      }).addTo(map);
    }

    if (originLatLng) {
      bounds.push(originLatLng);
      L.marker(originLatLng, { icon: createOriginIcon(), zIndexOffset: 900 })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.4;">
            <span style="font-size:10px;font-weight:700;color:#6B7280;text-transform:uppercase;">Start Point</span><br/>
            <strong>${originTravel?.origin || 'Origin'}</strong>
          </div>`
        );
    }

    if (destLatLng) {
      bounds.push(destLatLng);
      L.marker(destLatLng, { icon: createDestinationIcon(), zIndexOffset: 1000 })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.4;">
            <span style="font-size:10px;font-weight:700;color:#15803D;text-transform:uppercase;">Destination</span><br/>
            <strong>${originTravel?.destination || 'Destination'}</strong>
          </div>`
        );
    }

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [26, 26], maxZoom: 13 });
    } else if (originLatLng) {
      map.setView(originLatLng, 11);
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [originTravel, activeIdx, compact]);

  if (!originTravel) return null;

  return (
    <div
      style={{
        borderRadius: 14,
        overflow: 'hidden',
        border: '1px solid rgba(13,20,27,0.14)',
        backgroundColor: '#FFFFFF',
        boxShadow: '0 4px 14px rgba(13,20,27,0.06)',
        marginTop: compact ? 8 : 0,
      }}
    >
      {/* Top Route Strip */}
      <div
        style={{
          padding: compact ? '8px 11px' : '11px 14px',
          backgroundColor: '#F8F5F0',
          borderBottom: '1px solid rgba(13,20,27,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#0D141B' }}>
            🏠 {originTravel.origin_short || originTravel.origin} → 📍 {originTravel.destination_short || originTravel.destination}
          </div>
          <div style={{ fontSize: '0.68rem', color: '#4B5563', marginTop: 1 }}>
            {(activeRoute?.distance_km ?? originTravel.distance_km)} km
            {(activeRoute?.duration_text || originTravel.drive_duration_text)
              ? ` · ~${activeRoute?.duration_text || originTravel.drive_duration_text}`
              : ''}
            {activeRoute?.summary ? ` · ${activeRoute.summary}` : ''}
          </div>
        </div>

        <a
          href={gmapsDirectionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            backgroundColor: '#0D141B',
            color: '#F2EBE4',
            padding: compact ? '5px 11px' : '7px 13px',
            borderRadius: 9999,
            fontSize: '0.7rem',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
          }}
        >
          <span>Start Directions in Google Maps ↗</span>
        </a>
      </div>

      {/* Route Map Canvas */}
      {(originLatLng || destLatLng || activeRoute?.polyline?.length > 1) && (
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height,
            filter: 'sepia(0.1) saturate(0.95) contrast(1.02)',
          }}
        />
      )}

      {/* Selectable Best / Alternative Route Cards */}
      {routes.length > 0 && (
        <div
          style={{
            padding: compact ? '8px 10px' : '10px 14px',
            display: 'flex',
            gap: 7,
            flexWrap: 'wrap',
            backgroundColor: '#FFFFFF',
            borderTop: '1px solid rgba(13,20,27,0.06)',
          }}
        >
          {routes.map((rt, rIdx) => {
            const isSel = rIdx === activeIdx;
            return (
              <button
                key={rIdx}
                type="button"
                onClick={() => setActiveIdx(rIdx)}
                style={{
                  flex: compact ? '1 1 140px' : '1 1 190px',
                  textAlign: 'left',
                  padding: compact ? '6px 9px' : '8px 12px',
                  borderRadius: 10,
                  border: isSel ? '1.5px solid #15803D' : '1px solid rgba(13,20,27,0.12)',
                  backgroundColor: isSel ? 'rgba(21,128,61,0.06)' : '#F9FAFB',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: isSel ? '#15803D' : '#0D141B' }}>
                    {rt.label || `Route ${rIdx + 1}`}
                  </span>
                  <span style={{ fontSize: '0.67rem', fontWeight: 600, color: '#374151' }}>
                    {rt.distance_km ?? originTravel.distance_km} km
                    {rt.duration_text ? ` · ${rt.duration_text}` : ''}
                  </span>
                </div>
                {rt.summary && (
                  <div style={{ fontSize: '0.65rem', color: '#6B7280', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {rt.summary}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function TripMapView({
  mapData,
  destination,
  selectedHotel,
  originTravel: originTravelProp = null,
  transportPreference = null,
  itinerary = null,
  preferredViewMode = null,
}) {
  const originTravel = originTravelProp || mapData?.origin_travel || null;
  const hasJourneyRoute = Boolean(
    originTravel && (originTravel.origin_coords || originTravel.routes?.length > 0)
  );

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const destMarkerRef = useRef(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'food' | 'attraction' | 'stay'
  const [viewMode, setViewMode] = useState(() =>
    preferredViewMode || (hasJourneyRoute ? 'journey' : 'local')
  );
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);

  useEffect(() => {
    if (preferredViewMode) {
      setViewMode(preferredViewMode);
    }
  }, [preferredViewMode]);

  useEffect(() => {
    if (!preferredViewMode && !hasJourneyRoute && viewMode === 'journey') {
      setViewMode('local');
    }
  }, [hasJourneyRoute, preferredViewMode, viewMode]);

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

  const dayGoogleMapsRoutes = useMemo(() => {
    if (!Array.isArray(itinerary)) return [];
    return itinerary
      .map((d) => {
        const locs = (d?.locations || []).filter((l) => String(l || '').trim().length > 1);
        if (locs.length === 0) return null;
        const originStop = locs.length > 1 ? `${locs[0]}, ${destination}` : destination;
        const destStop = `${locs[locs.length - 1]}, ${destination}`;
        const wps = locs.length > 2 ? locs.slice(1, -1).map((l) => `${l}, ${destination}`) : [];
        return {
          day: d.day,
          title: d.title,
          url: buildGoogleMapsDirectionsUrl({
            origin: originStop,
            destination: destStop,
            waypoints: wps,
            travelMode: transportPreference || d.travel_mode || 'driving',
          }),
        };
      })
      .filter(Boolean);
  }, [itinerary, destination, transportPreference]);

  useEffect(() => {
    if (viewMode !== 'local') {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      return;
    }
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
      const dirToPinUrl = buildGoogleMapsDirectionsUrl({
        origin: destination,
        destination: `${pt.name}, ${pt.address || destination}`,
        travelMode: transportPreference || 'driving',
      });
      const distStr = pt.distance_km != null ? `<span style="color:#6B7280;font-size:11px;">~${pt.distance_km} km away</span><br/>` : '';
      const ratingStr = pt.rating ? `<span style="color:#D97706;font-weight:600;font-size:11px;">★ ${pt.rating}</span> ` : '';
      const activeStayNote = selectedHotel && selectedHotel.name === pt.name ? ' · <b>Selected Stay</b>' : '';

      L.marker(latlng, { icon: createPinIcon(CATEGORY_COLORS[pt.category] || '#0D141B', pt.badge) })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;min-width:185px;line-height:1.45;">
            <strong style="color:#0D141B;font-size:13px;">${pt.name}</strong>${activeStayNote}<br/>
            ${ratingStr}${distStr}
            <span style="font-size:11px;color:#4B5563;">${pt.address || ''}</span><br/>
            <div style="display:flex;gap:10px;margin-top:6px;flex-wrap:wrap;">
              <a href="${dirToPinUrl}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:700;color:#15803D;text-decoration:underline;">Directions ↗</a>
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:600;color:#0D141B;text-decoration:underline;">Open Spot ↗</a>
            </div>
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
  }, [viewMode, filter, mapData, destination, selectedHotel?.name, transportPreference]);

  function handleReturnToLocation() {
    if (!mapInstanceRef.current || !fallbackCenter) return;
    mapInstanceRef.current.flyTo(fallbackCenter, 14, { duration: 0.8 });
    if (destMarkerRef.current) {
      setTimeout(() => {
        destMarkerRef.current?.openPopup();
      }, 450);
    }
  }

  const googleMapsHeaderUrl =
    (hasJourneyRoute && (originTravel?.routes?.[selectedRouteIdx]?.google_maps_directions_url || originTravel?.google_maps_directions_url)) ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0D141B', margin: '0 0 3px' }}>
            Trip Map — {destination}
          </h3>
          <p style={{ fontSize: '0.76rem', color: '#6B7280', margin: 0 }}>
            {viewMode === 'journey' && originTravel
              ? `Best routes from ${originTravel.origin_short || originTravel.origin} to ${originTravel.destination_short || destination} (${originTravel.distance_km} km).`
              : 'Explore nearby food spots, attractions, and optional stays around your route.'}
          </p>
        </div>

        <a
          href={googleMapsHeaderUrl}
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
          {hasJourneyRoute ? 'Start Directions in Google Maps ↗' : 'Open in Google Maps ↗'}
        </a>
      </div>

      {/* Primary Map View Toggle: Origin Journey Routes vs Local Sightseeing */}
      {hasJourneyRoute && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setViewMode('journey')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 9999,
              border: viewMode === 'journey' ? '1.5px solid #15803D' : '1px solid rgba(13,20,27,0.14)',
              backgroundColor: viewMode === 'journey' ? '#15803D' : '#FFFFFF',
              color: viewMode === 'journey' ? '#FFFFFF' : '#0D141B',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <span>🛣️ Best Route ({originTravel.origin_short} → {originTravel.destination_short})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('local')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 9999,
              border: viewMode === 'local' ? '1.5px solid #0D141B' : '1px solid rgba(13,20,27,0.14)',
              backgroundColor: viewMode === 'local' ? '#0D141B' : '#FFFFFF',
              color: viewMode === 'local' ? '#F2EBE4' : '#0D141B',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <span>📍 Local Spots & Stays ({allPoints.length})</span>
          </button>
        </div>
      )}

      {viewMode === 'journey' && hasJourneyRoute ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <RouteMiniMap
            originTravel={originTravel}
            height={360}
            compact={false}
            selectedRouteIdx={selectedRouteIdx}
            onSelectRouteIdx={setSelectedRouteIdx}
          />
          {dayGoogleMapsRoutes.length > 0 && (
            <div style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: '10px 14px', border: '1px solid rgba(13,20,27,0.08)' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                Day-by-Day Local Navigation in Google Maps
              </div>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                {dayGoogleMapsRoutes.map((d) => (
                  <a
                    key={d.day}
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 11px',
                      borderRadius: 9999,
                      backgroundColor: '#F3F4F6',
                      color: '#0D141B',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      textDecoration: 'none',
                      border: '1px solid rgba(13,20,27,0.1)',
                    }}
                  >
                    <span>Day {d.day} Route ↗</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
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

                <div
                  ref={mapContainerRef}
                  style={{
                    width: '100%',
                    height: 390,
                    filter: 'sepia(0.14) saturate(0.95) contrast(1.03)',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.72rem', color: '#4B5563', padding: '2px 4px' }}>
                <span><strong style={{ color: '#15803D' }}>📍</strong> Your Destination ({destination.split(',')[0]})</span>
                <span><strong style={{ color: '#D97706' }}>● F1+</strong> Food & Breaks</span>
                <span><strong style={{ color: '#0D141B' }}>● A1+</strong> Sights</span>
                <span><strong style={{ color: '#2563EB' }}>● S1+</strong> Optional Stays</span>
              </div>

              {dayGoogleMapsRoutes.length > 0 && (
                <div style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: '10px 14px', border: '1px solid rgba(13,20,27,0.08)' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                    Start Day-by-Day Route in Google Maps
                  </div>
                  <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                    {dayGoogleMapsRoutes.map((d) => (
                      <a
                        key={d.day}
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 11px',
                          borderRadius: 9999,
                          backgroundColor: '#F3F4F6',
                          color: '#0D141B',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          textDecoration: 'none',
                          border: '1px solid rgba(13,20,27,0.1)',
                        }}
                      >
                        <span>Day {d.day} Route ↗</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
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
                href={googleMapsHeaderUrl}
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
        </>
      )}
    </div>
  );
}
