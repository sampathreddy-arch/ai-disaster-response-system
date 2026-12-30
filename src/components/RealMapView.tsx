import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, Building2, Navigation, Search, ShieldAlert } from 'lucide-react';

interface LatLngLiteral {
  lat: number;
  lng: number;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

interface FacilityPin {
  id: string;
  name: string;
  address: string;
  category: 'hospital' | 'fire_station';
  location: LatLngLiteral;
}

interface PlaceInstance {
  id?: string;
  displayName?: string;
  formattedAddress?: string;
  location?: { lat: () => number; lng: () => number };
  fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
}

interface AutocompleteSuggestionItem {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => PlaceInstance;
  };
}

interface PlacesLibraryLike {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      sessionToken: object;
    }) => Promise<{ suggestions?: AutocompleteSuggestionItem[] }>;
  };
  Place: {
    searchNearby: (req: {
      fields: string[];
      locationRestriction: { center: LatLngLiteral; radius: number };
      includedPrimaryTypes: string[];
      maxResultCount: number;
    }) => Promise<{ places?: PlaceInstance[] }>;
  };
}

interface PolylineLike {
  setOptions: (opts: { strokeColor: string; strokeWeight: number; strokeOpacity: number }) => void;
  setMap: (map: unknown) => void;
}

interface ComputedRouteLike {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
  createPolylines: () => PolylineLike[];
}

interface RoutesLibraryLike {
  Route: {
    computeRoutes: (req: {
      origin: LatLngLiteral;
      destination: LatLngLiteral;
      travelMode: 'DRIVING';
      fields: string[];
    }) => Promise<{ routes?: ComputedRouteLike[] }>;
  };
}

const DEFAULT_CENTER: LatLngLiteral = { lat: 17.385, lng: 78.4867 };

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return /OVER_QUERY_LIMIT|RESOURCE_EXHAUSTED|QuotaExceeded|429/i.test(msg);
}

function triggerQuotaBanner() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

/** Handles Places API (New) autocomplete using AutocompleteSuggestion + session token. */
function PlaceAutocompleteInput({
  label,
  placeholder,
  onSelect,
}: {
  label: string;
  placeholder: string;
  onSelect: (place: { name: string; location: LatLngLiteral }) => void;
}) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const sessionRef = useRef<object | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const trimmed = input.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    if (lastKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastKeyRef.current = trimmed;
      if (!sessionRef.current) {
        sessionRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      setErrMsg(null);
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions ?? []);
          setOpen(true);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (isQuotaError(err)) triggerQuotaBanner();
          setSuggestions([]);
          setLoading(false);
          setErrMsg('Unable to fetch place suggestions.');
          console.error('Autocomplete error:', err);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, input]);

  const handleChoose = useCallback(
    async (suggestion: AutocompleteSuggestionItem) => {
      const pred = suggestion.placePrediction;
      if (!pred) return;
      try {
        const place = pred.toPlace();
        await place.fetchFields({ fields: ['displayName', 'location'] });
        const loc = place.location;
        if (loc) {
          const name = place.displayName || pred.text.text;
          setInput(name);
          lastKeyRef.current = name;
          setOpen(false);
          onSelect({ name, location: { lat: loc.lat(), lng: loc.lng() } });
        }
        sessionRef.current = null;
      } catch (err) {
        if (isQuotaError(err)) triggerQuotaBanner();
        setErrMsg('Failed to load place details.');
        console.error('fetchFields error:', err);
      }
    },
    [onSelect],
  );

  return (
    <div className="relative flex flex-col gap-1">
      <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">{label}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            lastKeyRef.current = null;
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
        />
      </div>
      {loading && <span className="text-[10px] text-slate-400">Searching places...</span>}
      {errMsg && <span className="text-[10px] text-rose-600">{errMsg}</span>}
      {open && suggestions.length > 0 && (
        <ul className="absolute top-full z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-md">
          {suggestions.map((s) => {
            const p = s.placePrediction;
            if (!p) return null;
            return (
              <li key={p.placeId || p.text.text}>
                <button
                  type="button"
                  onClick={() => void handleChoose(s)}
                  className="w-full px-3 py-2 text-left text-xs text-slate-800 hover:bg-sky-50"
                >
                  {p.text.text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Modern Route.computeRoutes renderer using useMapsLibrary('routes') and refs. */
function ModernRouteOverlay({
  origin,
  destination,
  onSummary,
  onError,
}: {
  origin: LatLngLiteral | null;
  destination: LatLngLiteral | null;
  onSummary: (summary: RouteSummary | null) => void;
  onError: (msg: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibraryLike | null;
  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: Promise<{ routes?: ComputedRouteLike[] }>;
  } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onSummaryRef = useRef(onSummary);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onSummaryRef.current = onSummary;
    onErrorRef.current = onError;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      inFlightRef.current = null;
      onSummaryRef.current(null);
      onErrorRef.current(null);
      return;
    }
    const curOrigin = originRef.current;
    const curDest = destinationRef.current;
    if (!map || !routesLib || !curOrigin || !curDest) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastKeyRef.current === requestKey) return;

    let cancelled = false;
    let activePromise: Promise<{ routes?: ComputedRouteLike[] }>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      activePromise = routesLib.Route.computeRoutes({
        origin: curOrigin,
        destination: curDest,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onErrorRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastKeyRef.current = requestKey;
        const primary = routes?.[0];
        if (!primary) {
          onSummaryRef.current(null);
          onErrorRef.current('No driving route found between the selected points.');
          return;
        }
        const lines = primary.createPolylines();
        lines.forEach((pl) => {
          pl.setOptions({ strokeColor: '#0369a1', strokeWeight: 6, strokeOpacity: 0.9 });
          pl.setMap(map);
        });
        polylinesRef.current = lines;
        if (primary.viewport) {
          (map as unknown as { fitBounds: (bounds: unknown) => void }).fitBounds(primary.viewport);
        }
        onSummaryRef.current({
          distanceMeters: primary.distanceMeters ?? 0,
          durationMillis: primary.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastKeyRef.current = requestKey;
        if (isQuotaError(err)) triggerQuotaBanner();
        onSummaryRef.current(null);
        onErrorRef.current('Unable to compute route right now.');
        console.error('Route.computeRoutes failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

/** Inner map workspace so hooks can access APIProvider context. */
function RealMapWorkspace() {
  const map = useMap();
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibraryLike | null;

  const [origin, setOrigin] = useState<{ name: string; location: LatLngLiteral } | null>(null);
  const [destination, setDestination] = useState<{ name: string; location: LatLngLiteral } | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [facilities, setFacilities] = useState<FacilityPin[]>([]);
  const [selectedFacility, setSelectedFacility] = useState<FacilityPin | null>(null);
  const [searchingNearby, setSearchingNearby] = useState(false);
  const [nearbyMsg, setNearbyMsg] = useState<string | null>(null);

  const searchNearbyFacilities = useCallback(
    async (category: 'hospital' | 'fire_station') => {
      if (!placesLib || !map) return;
      const center = map.getCenter();
      if (!center) return;
      setSearchingNearby(true);
      setNearbyMsg(null);
      try {
        const res = await placesLib.Place.searchNearby({
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
          locationRestriction: {
            center: { lat: center.lat(), lng: center.lng() },
            radius: 6000,
          },
          includedPrimaryTypes: [category],
          maxResultCount: 8,
        });
        const found: FacilityPin[] = (res.places ?? [])
          .filter((p) => Boolean(p.location))
          .map((p) => ({
            id: p.id || `${category}-${p.displayName}`,
            name: p.displayName || (category === 'hospital' ? 'Hospital' : 'Fire Station'),
            address: p.formattedAddress || 'Address unavailable',
            category,
            location: { lat: p.location!.lat(), lng: p.location!.lng() },
          }));
        setFacilities(found);
        setSelectedFacility(null);
        setNearbyMsg(
          found.length > 0
            ? `Loaded ${found.length} ${category === 'hospital' ? 'hospitals' : 'fire stations'} from live Google Places data.`
            : 'No matching facilities found inside the current map area.',
        );
      } catch (err) {
        if (isQuotaError(err)) triggerQuotaBanner();
        setNearbyMsg('Unable to search nearby places right now.');
        console.error('searchNearby failed:', err);
      } finally {
        setSearchingNearby(false);
      }
    },
    [placesLib, map],
  );

  const handleSelectOrigin = useCallback(
    (p: { name: string; location: LatLngLiteral }) => {
      setOrigin(p);
      map?.panTo(p.location);
      map?.setZoom(13);
    },
    [map],
  );

  const handleSelectDestination = useCallback(
    (p: { name: string; location: LatLngLiteral }) => {
      setDestination(p);
      map?.panTo(p.location);
    },
    [map],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Control Rail */}
      <aside className="lg:col-span-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-snug text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Educational planning demo only. Do not use for real-world emergency dispatch, life-safety routing, or autonomous vehicle control.
          </span>
        </div>

        <div className="space-y-2.5">
          <PlaceAutocompleteInput
            label="Origin Point"
            placeholder="Search a starting city or landmark..."
            onSelect={handleSelectOrigin}
          />
          <PlaceAutocompleteInput
            label="Destination Point"
            placeholder="Search a destination hospital or station..."
            onSelect={handleSelectDestination}
          />
        </div>

        {/* Live Nearby Places Search (Places API New) */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            Discover Nearby Facilities
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={searchingNearby}
              onClick={() => void searchNearbyFacilities('hospital')}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-sky-50 hover:border-sky-200 disabled:opacity-60"
            >
              <Building2 className="h-3.5 w-3.5 text-emerald-700" /> Hospitals
            </button>
            <button
              type="button"
              disabled={searchingNearby}
              onClick={() => void searchNearbyFacilities('fire_station')}
              className="flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 hover:bg-sky-50 hover:border-sky-200 disabled:opacity-60"
            >
              <Navigation className="h-3.5 w-3.5 text-rose-700" /> Fire Stations
            </button>
          </div>
          {nearbyMsg && <p className="text-[11px] text-slate-600">{nearbyMsg}</p>}
        </div>

        {/* Route Summary Card */}
        {(routeSummary || routeError) && (
          <div className="pt-2 border-t border-slate-100">
            {routeError ? (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {routeError}
              </div>
            ) : (
              routeSummary && (
                <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2.5 space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-800">
                    Computed Road Route
                  </span>
                  <div className="flex items-center justify-between text-xs text-slate-900 tabular-nums">
                    <span>Distance</span>
                    <strong>{(routeSummary.distanceMeters / 1000).toFixed(2)} km</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-900 tabular-nums">
                    <span>Estimated Drive</span>
                    <strong>{Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min</strong>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Discovered Facilities List */}
        {facilities.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex-1 min-h-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Facilities in View ({facilities.length})
            </span>
            <ul className="mt-1.5 max-h-48 overflow-y-auto space-y-1.5 aegis-scroll pr-1">
              {facilities.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFacility(f);
                      setDestination({ name: f.name, location: f.location });
                      map?.panTo(f.location);
                    }}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-left hover:bg-sky-50 hover:border-sky-200 transition-colors"
                  >
                    <div className="text-xs font-medium text-slate-900 truncate">{f.name}</div>
                    <div className="text-[10.5px] text-slate-500 truncate">{f.address}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      {/* Google Map Canvas Container with explicit height (CF2) */}
      <div className="lg:col-span-8 h-[64vh] min-h-[460px] max-h-[720px] rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={12}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {origin && (
            <AdvancedMarker position={origin.location} title={origin.name}>
              <Pin background="#0369a1" borderColor="#0c4a6e" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}
          {destination && (
            <AdvancedMarker position={destination.location} title={destination.name}>
              <Pin background="#0f766e" borderColor="#115e59" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}
          {facilities.map((f) => (
            <AdvancedMarker
              key={f.id}
              position={f.location}
              title={f.name}
              onClick={() => setSelectedFacility(f)}
            >
              <Pin
                background={f.category === 'hospital' ? '#059669' : '#dc2626'}
                borderColor={f.category === 'hospital' ? '#065f46' : '#991b1b'}
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          ))}
          {selectedFacility && (
            <InfoWindow
              position={selectedFacility.location}
              onCloseClick={() => setSelectedFacility(null)}
            >
              <div className="p-1 max-w-[200px]">
                <div className="text-xs font-semibold text-slate-900">{selectedFacility.name}</div>
                <div className="text-[11px] text-slate-600 mt-0.5">{selectedFacility.address}</div>
                <button
                  type="button"
                  onClick={() =>
                    setDestination({
                      name: selectedFacility.name,
                      location: selectedFacility.location,
                    })
                  }
                  className="mt-1.5 text-[11px] font-medium text-sky-700 hover:underline"
                >
                  Set as route destination
                </button>
              </div>
            </InfoWindow>
          )}
          <ModernRouteOverlay
            origin={origin?.location ?? null}
            destination={destination?.location ?? null}
            onSummary={setRouteSummary}
            onError={setRouteError}
          />
        </GoogleMap>
      </div>
    </div>
  );
}

export default function RealMapView() {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900">Real-World Map Sandbox</h1>
        <p className="text-xs text-slate-600">
          Explore real locations, look up nearby hospitals or fire stations via Places API (New), and compute road routes via the Routes API.
        </p>
      </div>

      {!apiKey ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-amber-950">Google Maps API Key Pending</h2>
            <p className="mt-1 text-xs text-amber-900">
              Enable Google Maps in Settings &gt; Secrets (VITE_GOOGLE_MAPS_API_KEY) to activate the live interactive map, nearby place lookup, and route calculation.
            </p>
          </div>
        </div>
      ) : (
        <APIProvider apiKey={apiKey} language="en" region="IN">
          <RealMapWorkspace />
        </APIProvider>
      )}
    </div>
  );
}
