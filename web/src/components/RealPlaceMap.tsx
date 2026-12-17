import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPlacePoint {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  priceVnd?: number | null;
  rating?: number | null;
  distanceM?: number | null;
  isOpen?: boolean;
}

interface RealPlaceMapProps {
  places: MapPlacePoint[];
  selectedId: string | null;
  userLat: number;
  userLng: number;
  hasRealGps: boolean;
  radiusM: number;
  centerLabel: string;
  onSelect: (id: string) => void;
  onRequestGps?: () => void;
}

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const RealPlaceMap: React.FC<RealPlaceMapProps> = ({
  places,
  selectedId,
  userLat,
  userLng,
  hasRealGps,
  radiusM,
  centerLabel,
  onSelect,
  onRequestGps,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  // Watch html.dark class so map tiles seamlessly swap between Carto Voyager & Dark Matter
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [userLat || 10.9574, userLng || 106.8426],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.attributionControl.setPrefix('');

    const tile = L.tileLayer(OSM_TILES, {
      attribution: TILE_ATTR,
      maxZoom: 19,
    }).addTo(map);

    const userLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileRef.current = tile;
    userLayerRef.current = userLayer;
    markersLayerRef.current = markersLayer;

    // Ensure crisp sizing after flex/grid layout settles
    const t = window.setTimeout(() => map.invalidateSize(), 180);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      userLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Apply crisp dark-mode map filter strictly on tile pane (never on markers/controls)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const tilePane = map.getPane('tilePane');
    if (tilePane) {
      tilePane.style.filter = isDark
        ? 'invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%) saturate(85%)'
        : 'none';
    }
  }, [isDark]);

  // Render user location marker + radius ring
  useEffect(() => {
    const map = mapRef.current;
    const layer = userLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    if (Number.isFinite(userLat) && Number.isFinite(userLng)) {
      L.circle([userLat, userLng], {
        radius: Math.min(radiusM || 3000, 10000),
        color: '#108A4E',
        weight: 1,
        opacity: 0.25,
        fillColor: '#108A4E',
        fillOpacity: 0.05,
        interactive: false,
      }).addTo(layer);

      const userIcon = L.divIcon({
        className: 'tov-map-user-pin',
        html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;width:24px;height:24px;border-radius:9999px;background:rgba(16,138,78,0.24);"></span>
          <span style="position:relative;width:13px;height:13px;border-radius:9999px;background:#108A4E;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></span>
        </div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      L.marker([userLat, userLng], { icon: userIcon, zIndexOffset: 200 })
        .bindTooltip(hasRealGps ? 'Vị trí GPS của bạn' : `Trung tâm ${centerLabel}`, {
          direction: 'top',
          offset: [0, -10],
        })
        .addTo(layer);
    }
  }, [userLat, userLng, hasRealGps, radiusM, centerLabel]);

  // Render interactive place price-pill markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const validCoords: L.LatLngExpression[] = [];
    if (Number.isFinite(userLat) && Number.isFinite(userLng)) {
      validCoords.push([userLat, userLng]);
    }

    places.forEach((p) => {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
      validCoords.push([p.lat, p.lng]);
      const active = p.id === selectedId;
      const label = p.priceVnd ? `${Math.round(p.priceVnd / 1000)}k` : p.name.slice(0, 10);
      const bg = active ? '#E8452C' : isDark ? '#18181B' : '#FFFFFF';
      const fg = active ? '#FFFFFF' : isDark ? '#F5F5F7' : '#111113';
      const border = active ? '#E8452C' : isDark ? '#32323A' : '#E4E4E7';
      const shadow = active
        ? '0 8px 20px rgba(232,69,44,0.38)'
        : '0 4px 12px rgba(0,0,0,0.16)';

      const icon = L.divIcon({
        className: 'tov-map-price-pin',
        html: `<div style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;padding:5px 11px;border-radius:9999px;background:${bg};color:${fg};border:1.5px solid ${border};font-family:'Be Vietnam Pro',sans-serif;font-size:12px;font-weight:700;box-shadow:${shadow};transform:${active ? 'scale(1.1)' : 'scale(1)'};transition:transform 150ms ease;cursor:pointer;">
          <span>${escapeHtml(label)}</span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [24, 15],
      });

      const marker = L.marker([p.lat, p.lng], {
        icon,
        zIndexOffset: active ? 900 : 400,
      });

      marker.bindTooltip(
        `<div style="font-family:'Be Vietnam Pro',sans-serif;font-size:12px;line-height:1.35;">
          <strong>${escapeHtml(p.name)}</strong>${p.rating ? ` · ★ ${p.rating.toFixed(1)}` : ''}
          ${p.address ? `<div style="opacity:0.75;font-size:11px;margin-top:2px;">${escapeHtml(p.address)}</div>` : ''}
        </div>`,
        { direction: 'top', offset: [0, -14], opacity: 0.96 },
      );

      marker.on('click', () => {
        onSelectRef.current(p.id);
      });

      marker.addTo(layer);
    });
  }, [places, selectedId, isDark]);

  // Fit bounds ONLY when place list / radius / user location changes — NOT when clicking a pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const validCoords: L.LatLngExpression[] = [];
    if (Number.isFinite(userLat) && Number.isFinite(userLng)) {
      validCoords.push([userLat, userLng]);
    }
    places.forEach((p) => {
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) validCoords.push([p.lat, p.lng]);
    });
    if (validCoords.length >= 2) {
      const bounds = L.latLngBounds(validCoords);
      map.fitBounds(bounds, { padding: [46, 46], maxZoom: 15, animate: false });
    } else if (validCoords.length === 1) {
      map.setView(validCoords[0], 14, { animate: false });
    }
  }, [places, radiusM, userLat, userLng]);

  // Smoothly pan to selected place when user clicks a card in the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const hit = places.find((p) => p.id === selectedId);
    if (hit && Number.isFinite(hit.lat) && Number.isFinite(hit.lng)) {
      map.panTo([hit.lat, hit.lng], { animate: true, duration: 0.45 });
    }
  }, [selectedId, places]);

  return (
    <div className="relative isolate h-[340px] lg:h-[480px] rounded-[24px] overflow-hidden border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] shadow-xs">
      <div ref={containerRef} className="w-full h-full z-0" aria-label="Bản đồ quán ăn xác minh OpenStreetMap" />

      {/* Top-Left Status Pill */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-[450] px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-surface)]/95 backdrop-blur border border-[var(--tov-border-hairline)] text-[12px] font-medium text-[var(--tov-text-primary)] inline-flex items-center gap-1.5 shadow-sm">
        <span className="w-2 h-2 rounded-full bg-[var(--tov-herb)]" />
        <span>
          {centerLabel} · Bán kính {radiusM >= 1000 ? `${(radiusM / 1000).toFixed(radiusM % 1000 === 0 ? 0 : 1)}km` : `${radiusM}m`}
        </span>
      </div>

      {/* Top-Right Recenter / GPS Button */}
      {onRequestGps && (
        <button
          type="button"
          onClick={() => {
            onRequestGps();
            if (mapRef.current && Number.isFinite(userLat) && Number.isFinite(userLng)) {
              mapRef.current.flyTo([userLat, userLng], 15, { duration: 0.5 });
            }
          }}
          className="absolute top-3.5 right-3.5 z-[450] px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)]/95 backdrop-blur border border-[var(--tov-border-hairline)] text-[12px] font-semibold text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] transition-colors cursor-pointer shadow-sm"
          title="Định vị GPS của tôi"
        >
          {hasRealGps ? 'Về vị trí tôi' : 'Bật GPS'}
        </button>
      )}
    </div>
  );
};
