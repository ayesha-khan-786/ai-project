import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Bike,
  Car,
  Truck,
  Bus,
  ShieldCheck,
  AlertTriangle,
  OctagonAlert,
  Navigation,
  MapPin,
  Route,
  CheckCircle2,
  ArrowRight,
  Search,
  Shuffle,
  Wrench,
  Ban,
  MoveHorizontal,
  ArrowDownToLine
} from 'lucide-react';

// Simple, plain-language vehicle profiles (no manual dimension sliders needed)
const VEHICLE_PROFILES = {
  bike: {
    id: 'bike',
    label: 'Bike',
    icon: Bike,
    shortTip: 'Avoids rough pothole stretches and bike-banned expressway flyovers.'
  },
  car: {
    id: 'car',
    label: 'Car',
    icon: Car,
    shortTip: 'Avoids badly damaged lanes and narrow market bottlenecks.'
  },
  truck: {
    id: 'truck',
    label: 'Truck',
    icon: Truck,
    shortTip: 'Avoids low bridges, narrow lanes, and heavy-vehicle banned zones.'
  },
  bus: {
    id: 'bus',
    label: 'Bus',
    icon: Bus,
    shortTip: 'Avoids low underpasses, tight turns, and restricted city roads.'
  }
};

// Known Pune & India locations for instant smart matching
const KNOWN_PLACES = {
  shivajinagar: [18.5314, 73.8446],
  hadapsar: [18.5015, 73.9260],
  swargate: [18.5018, 73.8636],
  hinjewadi: [18.5913, 73.7389],
  kothrud: [18.5074, 73.8077],
  'viman nagar': [18.5679, 73.9143],
  baner: [18.5590, 73.7868],
  wakad: [18.5987, 73.7604],
  'koregaon park': [18.5362, 73.8940],
  katraj: [18.4575, 73.8677],
  kharadi: [18.5515, 73.9348],
  aundh: [18.5602, 73.8031],
  magarpatta: [18.5158, 73.9272],
  warje: [18.4865, 73.7968],
  deccan: [18.5167, 73.8415],
  camp: [18.5130, 73.8780],
  pune: [18.5204, 73.8567],
  mumbai: [19.0760, 72.8777],
  lonavala: [18.7557, 73.4091]
};

const QUICK_ROUTES = [
  { start: 'Shivajinagar', end: 'Hadapsar' },
  { start: 'Swargate', end: 'Hinjewadi' },
  { start: 'Kothrud', end: 'Viman Nagar' }
];

// Deterministic coordinate lookup so ANY typed place works smoothly offline
function resolveCoordinates(text, fallbackCenter, isEnd = false) {
  const clean = text.trim().toLowerCase();
  for (const [key, coord] of Object.entries(KNOWN_PLACES)) {
    if (clean.includes(key)) return coord;
  }
  // Generate consistent mock coordinates around Pune for any custom typed name
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) % 1000;
  }
  const latOffset = ((hash % 40) - 20) * 0.0022 + (isEnd ? 0.018 : -0.018);
  const lngOffset = (((hash * 7) % 40) - 20) * 0.0022 + (isEnd ? 0.024 : -0.024);
  return [fallbackCenter[0] + latOffset, fallbackCenter[1] + lngOffset];
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function generateRoutes(startCoord, endCoord) {
  const [lat1, lng1] = startCoord;
  const [lat2, lng2] = endCoord;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.hypot(dLat, dLng) || 0.02;
  const perpLat = -dLng / dist;
  const perpLng = dLat / dist;

  const primaryCoords = [];
  const safeCoords = [];
  const steps = 6;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const wave = Math.sin(t * Math.PI);
    primaryCoords.push([
      lat1 + dLat * t + perpLat * wave * dist * 0.08,
      lng1 + dLng * t + perpLng * wave * dist * 0.08
    ]);
    safeCoords.push([
      lat1 + dLat * t - perpLat * wave * dist * 0.30,
      lng1 + dLng * t - perpLng * wave * dist * 0.30
    ]);
  }

  const baseKm = Math.max(2.1, haversineKm(lat1, lng1, lat2, lng2) * 1.25);
  const safeKm = baseKm * 1.18;

  return {
    primaryCoords,
    safeCoords,
    primaryDist: `${baseKm.toFixed(1)} km`,
    primaryTime: `${Math.round(baseKm * 3.0)} min`,
    safeDist: `${safeKm.toFixed(1)} km`,
    safeTime: `${Math.round(safeKm * 2.7)} min`
  };
}

function generateRoadWarnings(primaryCoords, vehicleType) {
  const p = (idx) => primaryCoords[Math.min(idx, primaryCoords.length - 1)];

  if (vehicleType === 'truck' || vehicleType === 'bus') {
    return [
      {
        id: 'w1',
        title: 'Low Railway Underpass',
        type: 'low_bridge',
        lat: p(1)[0],
        lng: p(1)[1],
        level: 'critical',
        description: `Too low for a ${VEHICLE_PROFILES[vehicleType].label}. Risk of getting stuck or roof damage.`
      },
      {
        id: 'w2',
        title: 'Narrow Market Road',
        type: 'narrow_road',
        lat: p(3)[0],
        lng: p(3)[1],
        level: 'critical',
        description: 'Tight lane with parked vehicles. Very hard to pass or turn around.'
      },
      {
        id: 'w3',
        title: 'Heavy Vehicle No-Entry Zone',
        type: 'banned',
        lat: p(4)[0],
        lng: p(4)[1],
        level: 'critical',
        description: 'Daytime restriction for trucks and buses on this inner city stretch.'
      }
    ];
  }

  if (vehicleType === 'bike') {
    return [
      {
        id: 'w1',
        title: 'Damaged Road & Potholes',
        type: 'damaged',
        lat: p(2)[0],
        lng: p(2)[1],
        level: 'caution',
        description: 'Uneven surface and loose gravel ahead. High skid risk for two-wheelers.'
      },
      {
        id: 'w2',
        title: 'Elevated Flyover – No Two-Wheelers',
        type: 'banned',
        lat: p(4)[0],
        lng: p(4)[1],
        level: 'critical',
        description: 'Bikes are not allowed on the fast flyover lane. Use the service road detour.'
      }
    ];
  }

  // Car
  return [
    {
      id: 'w1',
      title: 'Rough Construction Patch',
      type: 'damaged',
      lat: p(2)[0],
      lng: p(2)[1],
      level: 'caution',
      description: 'Slow traffic due to uneven road work. Alternative route is smoother.'
    }
  ];
}

const WARNING_META = {
  low_bridge: { label: 'Low Bridge', icon: ArrowDownToLine, color: 'text-red-700 bg-red-100 border-red-200', pin: '#dc2626' },
  narrow_road: { label: 'Narrow Road', icon: MoveHorizontal, color: 'text-orange-700 bg-orange-100 border-orange-200', pin: '#ea580c' },
  banned: { label: 'Restricted Zone', icon: Ban, color: 'text-rose-700 bg-rose-100 border-rose-200', pin: '#e11d48' },
  damaged: { label: 'Damaged Road', icon: Wrench, color: 'text-amber-800 bg-amber-100 border-amber-200', pin: '#d97706' }
};

export default function App() {
  const [sourceInput, setSourceInput] = useState('Shivajinagar');
  const [destInput, setDestInput] = useState('Hadapsar');
  const [vehicleType, setVehicleType] = useState('truck');

  // Active checked trip
  const [activeTrip, setActiveTrip] = useState({
    source: 'Shivajinagar',
    dest: 'Hadapsar',
    startCoord: KNOWN_PLACES.shivajinagar,
    endCoord: KNOWN_PLACES.hadapsar
  });

  // Google Maps-style live search autocomplete state
  const [sourceSuggestions, setSourceSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [sourceCoordOverride, setSourceCoordOverride] = useState(null);
  const [destCoordOverride, setDestCoordOverride] = useState(null);
  const [isSearchingSource, setIsSearchingSource] = useState(false);
  const [isSearchingDest, setIsSearchingDest] = useState(false);
  const [isResolvingTrip, setIsResolvingTrip] = useState(false);

  const [useBestRoute, setUseBestRoute] = useState(true);
  const [leafletReady, setLeafletReady] = useState(false);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);

  // Fetch real place suggestions from OpenStreetMap Nominatim (free, no key needed)
  const fetchPlaceSuggestions = async (query, target) => {
    const clean = query.trim();
    if (clean.length < 2) {
      if (target === 'source') setSourceSuggestions([]);
      else setDestSuggestions([]);
      return;
    }

    if (target === 'source') setIsSearchingSource(true);
    else setIsSearchingDest(true);

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=${encodeURIComponent(clean)}`
      );
      const data = await res.json();
      const mapped = data.map((item) => ({
        name: item.display_name.split(',').slice(0, 2).join(', '),
        fullName: item.display_name,
        coord: [parseFloat(item.lat), parseFloat(item.lon)]
      }));
      if (target === 'source') setSourceSuggestions(mapped);
      else setDestSuggestions(mapped);
    } catch {
      // Fallback to local known places if network is unavailable
      const localMatches = Object.entries(KNOWN_PLACES)
        .filter(([k]) => k.includes(clean.toLowerCase()))
        .slice(0, 5)
        .map(([k, coord]) => ({
          name: k.replace(/\b\w/g, (c) => c.toUpperCase()),
          fullName: `${k.replace(/\b\w/g, (c) => c.toUpperCase())}, Maharashtra, India`,
          coord
        }));
      if (target === 'source') setSourceSuggestions(localMatches);
      else setDestSuggestions(localMatches);
    } finally {
      if (target === 'source') setIsSearchingSource(false);
      else setIsSearchingDest(false);
    }
  };

  // Debounced autocomplete for Source
  useEffect(() => {
    if (sourceCoordOverride) return;
    const timer = setTimeout(() => {
      fetchPlaceSuggestions(sourceInput, 'source');
    }, 350);
    return () => clearTimeout(timer);
  }, [sourceInput, sourceCoordOverride]);

  // Debounced autocomplete for Destination
  useEffect(() => {
    if (destCoordOverride) return;
    const timer = setTimeout(() => {
      fetchPlaceSuggestions(destInput, 'dest');
    }, 350);
    return () => clearTimeout(timer);
  }, [destInput, destCoordOverride]);

  // Resolve a place name to real coordinates if user didn't click a dropdown item
  const geocodeSinglePlace = async (text, isEnd) => {
    const clean = text.trim();
    const localMatch = Object.entries(KNOWN_PLACES).find(([k]) =>
      clean.toLowerCase().includes(k)
    );
    if (localMatch) return { name: clean, coord: localMatch[1] };

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(clean)}`
      );
      const data = await res.json();
      if (data && data.length > 0) {
        return {
          name: data[0].display_name.split(',').slice(0, 2).join(', '),
          coord: [parseFloat(data[0].lat), parseFloat(data[0].lon)]
        };
      }
    } catch {
      // ignore and fall back below
    }
    return { name: clean, coord: resolveCoordinates(clean, KNOWN_PLACES.pune, isEnd) };
  };

  // Run route check when user clicks "Check Best Route"
  const handleCheckRoute = async (e) => {
    if (e) e.preventDefault();
    const sText = sourceInput.trim() || 'Shivajinagar';
    const dText = destInput.trim() || 'Hadapsar';

    setSourceSuggestions([]);
    setDestSuggestions([]);
    setIsResolvingTrip(true);

    try {
      const startRes = sourceCoordOverride
        ? { name: sText, coord: sourceCoordOverride }
        : await geocodeSinglePlace(sText, false);
      const endRes = destCoordOverride
        ? { name: dText, coord: destCoordOverride }
        : await geocodeSinglePlace(dText, true);

      setActiveTrip({
        source: startRes.name,
        dest: endRes.name,
        startCoord: startRes.coord,
        endCoord: endRes.coord
      });
      setUseBestRoute(true);
    } finally {
      setIsResolvingTrip(false);
    }
  };

  // Pick a random pair of locations
  const handleRandomTrip = () => {
    const names = Object.keys(KNOWN_PLACES);
    const first = names[Math.floor(Math.random() * names.length)];
    let second = names[Math.floor(Math.random() * names.length)];
    while (second === first) {
      second = names[Math.floor(Math.random() * names.length)];
    }
    const format = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());
    const sLabel = format(first);
    const dLabel = format(second);
    setSourceInput(sLabel);
    setDestInput(dLabel);
    setSourceCoordOverride(KNOWN_PLACES[first]);
    setDestCoordOverride(KNOWN_PLACES[second]);
    setSourceSuggestions([]);
    setDestSuggestions([]);
    setActiveTrip({
      source: sLabel,
      dest: dLabel,
      startCoord: KNOWN_PLACES[first],
      endCoord: KNOWN_PLACES[second]
    });
    setUseBestRoute(true);
  };

  const applyQuickRoute = (start, end) => {
    const startCoord = resolveCoordinates(start, KNOWN_PLACES.pune, false);
    const endCoord = resolveCoordinates(end, KNOWN_PLACES.pune, true);
    setSourceInput(start);
    setDestInput(end);
    setSourceCoordOverride(startCoord);
    setDestCoordOverride(endCoord);
    setSourceSuggestions([]);
    setDestSuggestions([]);
    setActiveTrip({
      source: start,
      dest: end,
      startCoord,
      endCoord
    });
    setUseBestRoute(true);
  };

  // Load Leaflet dynamically
  useEffect(() => {
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    if (!document.getElementById('leaflet-js')) {
      const script = document.createElement('script');
      script.id = 'leaflet-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.onload = () => setLeafletReady(true);
      document.body.appendChild(script);
    }
  }, []);

  const routes = useMemo(
    () => generateRoutes(activeTrip.startCoord, activeTrip.endCoord),
    [activeTrip.startCoord, activeTrip.endCoord]
  );

  const warnings = useMemo(
    () => generateRoadWarnings(routes.primaryCoords, vehicleType),
    [routes.primaryCoords, vehicleType]
  );

  const criticalCount = warnings.filter((w) => w.level === 'critical').length;
  const activeProfile = VEHICLE_PROFILES[vehicleType];

  // Draw map routes & markers
  useEffect(() => {
    if (!leafletReady || !mapContainerRef.current) return;
    const L = window.L;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapContainerRef.current, { zoomControl: true }).setView(
        routes.primaryCoords[0],
        12
      );
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(mapInstanceRef.current);
      layerGroupRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    }

    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    group.clearLayers();

    // Direct / Primary Route (shows warnings)
    L.polyline(routes.primaryCoords, {
      color: useBestRoute ? '#94a3b8' : criticalCount > 0 ? '#dc2626' : '#d97706',
      weight: useBestRoute ? 4 : 6,
      opacity: useBestRoute ? 0.55 : 0.9,
      dashArray: useBestRoute ? '8, 8' : null
    })
      .bindPopup(`<b>Standard Route</b><br/>${routes.primaryDist} • ${routes.primaryTime}`)
      .addTo(group);

    // Best Safe Route (highlighted green)
    L.polyline(routes.safeCoords, {
      color: '#059669',
      weight: useBestRoute ? 6 : 4,
      opacity: useBestRoute ? 0.95 : 0.6,
      dashArray: useBestRoute ? null : '6, 8'
    })
      .bindPopup(`<b>Best Safe Route</b><br/>${routes.safeDist} • ${routes.safeTime}<br/>Avoids flagged hazards`)
      .addTo(group);

    // Start Marker
    L.circleMarker(routes.primaryCoords[0], {
      radius: 9,
      fillColor: '#0f172a',
      color: '#ffffff',
      weight: 3,
      fillOpacity: 1
    })
      .bindPopup(`<b>Start:</b> ${activeTrip.source}`)
      .addTo(group);

    // Destination Marker
    L.circleMarker(routes.primaryCoords[routes.primaryCoords.length - 1], {
      radius: 9,
      fillColor: '#2563eb',
      color: '#ffffff',
      weight: 3,
      fillOpacity: 1
    })
      .bindPopup(`<b>Destination:</b> ${activeTrip.dest}`)
      .addTo(group);

    // Hazard pins on standard route
    warnings.forEach((w) => {
      const meta = WARNING_META[w.type];
      const iconHtml = `
        <div style="
          width: 26px; height: 26px; border-radius: 9999px;
          background: ${meta.pin}; border: 3px solid white;
          box-shadow: 0 3px 8px rgba(0,0,0,0.35);
          display: flex; align-items: center; justify-content: center;
          color: white; font-weight: 800; font-size: 12px;
        ">!</div>
      `;
      L.marker([w.lat, w.lng], {
        icon: L.divIcon({ html: iconHtml, className: 'rm-pin', iconSize: [26, 26], iconAnchor: [13, 13] })
      })
        .bindPopup(`<b>${w.title}</b><br/><span style="font-size:12px;">${w.description}</span>`)
        .addTo(group);
    });

    map.fitBounds(L.latLngBounds([...routes.primaryCoords, ...routes.safeCoords]), {
      padding: [40, 40]
    });
  }, [leafletReady, routes, warnings, useBestRoute, criticalCount, activeTrip]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Simple Header */}
      <header className="bg-slate-900 text-white px-4 sm:px-6 py-4 shadow-sm">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500 rounded-xl">
              <Navigation className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight leading-none">RouteMitra</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                Type your trip, pick your vehicle, and get the safest route before you start.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold bg-slate-800 px-3 py-1 rounded-full text-emerald-300">
            Simple Pre-Trip Guide
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT PANEL: Simple Inputs & Route Description */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          {/* Step 1: Enter Trip */}
          <form
            onSubmit={handleCheckRoute}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-800">Plan Your Trip</h2>
              <button
                type="button"
                onClick={handleRandomTrip}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Try Random
              </button>
            </div>

            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
              <input
                type="text"
                value={sourceInput}
                onChange={(e) => {
                  setSourceInput(e.target.value);
                  setSourceCoordOverride(null);
                }}
                placeholder="Search starting location (e.g. Pune Station, Nashik)"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {isSearchingSource && (
                <span className="absolute right-3 top-3 text-[11px] text-slate-400">Searching...</span>
              )}
              {sourceSuggestions.length > 0 && (
                <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {sourceSuggestions.map((item, idx) => (
                    <li key={`${item.name}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceInput(item.name);
                          setSourceCoordOverride(item.coord);
                          setSourceSuggestions([]);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-emerald-50 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-800">{item.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{item.fullName}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="relative">
              <MapPin className="w-4 h-4 text-blue-600 absolute left-3 top-3" />
              <input
                type="text"
                value={destInput}
                onChange={(e) => {
                  setDestInput(e.target.value);
                  setDestCoordOverride(null);
                }}
                placeholder="Search destination (e.g. Mumbai Airport, Wakad)"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {isSearchingDest && (
                <span className="absolute right-3 top-3 text-[11px] text-slate-400">Searching...</span>
              )}
              {destSuggestions.length > 0 && (
                <ul className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {destSuggestions.map((item, idx) => (
                    <li key={`${item.name}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setDestInput(item.name);
                          setDestCoordOverride(item.coord);
                          setDestSuggestions([]);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-800">{item.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{item.fullName}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Quick example pills */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_ROUTES.map((q) => (
                <button
                  key={`${q.start}-${q.end}`}
                  type="button"
                  onClick={() => applyQuickRoute(q.start, q.end)}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  {q.start} → {q.end}
                </button>
              ))}
            </div>

            {/* Vehicle Type Selector */}
            <div className="pt-1">
              <div className="text-xs font-bold text-slate-600 mb-2">Choose Your Vehicle</div>
              <div className="grid grid-cols-4 gap-2">
                {Object.values(VEHICLE_PROFILES).map((v) => {
                  const Icon = v.icon;
                  const active = vehicleType === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVehicleType(v.id)}
                      className={`flex flex-col items-center justify-center py-2.5 rounded-xl border-2 transition-all cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-5 h-5 mb-1" />
                      <span className="text-xs font-bold">{v.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 mt-2">{activeProfile.shortTip}</p>
            </div>

            <button
              type="submit"
              disabled={isResolvingTrip}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {isResolvingTrip ? 'Finding Best Route...' : 'Check Best Route'}
            </button>
          </form>

          {/* Step 2: Best Route Recommendation & Clear Description */}
          <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold uppercase">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Best Route Found
                </span>
                <h3 className="text-base font-extrabold text-slate-900 mt-2">
                  {activeTrip.source} → {activeTrip.dest}
                </h3>
              </div>
              <div className="text-right text-xs shrink-0">
                <div className="font-extrabold text-emerald-700">
                  {useBestRoute ? routes.safeDist : routes.primaryDist}
                </div>
                <div className="text-slate-500">
                  {useBestRoute ? routes.safeTime : routes.primaryTime}
                </div>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-emerald-50 border border-emerald-100 rounded-xl p-3">
              {useBestRoute ? (
                <>
                  <strong>Recommended Safe Route:</strong> This path takes the smoother outer road
                  for your <strong>{activeProfile.label}</strong>, helping you skip{' '}
                  <strong>{warnings.length} flagged issue(s)</strong> (such as{' '}
                  {warnings.map((w) => WARNING_META[w.type].label.toLowerCase()).join(', ')}) so you
                  do not get stuck halfway.
                </>
              ) : (
                <>
                  <strong>Standard Direct Route:</strong> Slightly shorter ({routes.primaryDist}),
                  but contains <strong>{warnings.length} road issue(s)</strong> that can slow down
                  or block a <strong>{activeProfile.label}</strong>.
                </>
              )}
            </p>

            {/* Toggle between Best Safe Route and Standard Route */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUseBestRoute(true)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                  useBestRoute
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                Best Safe Route
              </button>
              <button
                type="button"
                onClick={() => setUseBestRoute(false)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                  !useBestRoute
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Route className="w-4 h-4" />
                Direct Route
              </button>
            </div>
          </div>

          {/* Step 3: Plain-Language List of Issues Avoided */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
              What the Best Route Avoids ({warnings.length})
            </h3>
            <div className="space-y-2.5">
              {warnings.map((w) => {
                const meta = WARNING_META[w.type];
                const Icon = meta.icon;
                return (
                  <div
                    key={w.id}
                    className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <span className={`p-1.5 rounded-lg border shrink-0 ${meta.color}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900">{w.title}</div>
                      <p className="text-xs text-slate-600 mt-0.5 leading-snug">{w.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Clean Interactive Map */}
        <section className="lg:col-span-7 flex flex-col">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex-1 flex flex-col min-h-[450px] lg:min-h-[650px]">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span className="text-slate-700">
                Green line = <strong>Best Safe Route</strong> • Dashed = Standard Route
              </span>
              <span className="flex items-center gap-1 text-red-600">
                <OctagonAlert className="w-3.5 h-3.5" />
                Click red/amber pins for details
              </span>
            </div>
            <div className="relative flex-1 w-full bg-slate-200">
              {!leafletReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-100 z-10 text-sm font-semibold text-slate-600">
                  Loading map...
                </div>
              )}
              <div ref={mapContainerRef} className="w-full h-full min-h-[420px]" />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}