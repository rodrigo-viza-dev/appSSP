import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Field, typography } from '@/components/ui';
import { studentStyles as s } from '@/features/alumno/components';
import type { MapPickerProps } from './map-picker';

type Leaflet = typeof import('leaflet');
const AREQUIPA: [number, number] = [-16.3989, -71.5350];
const CSS_ID = 'leaflet-css-1-9-4';

function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID; link.rel = 'stylesheet';
  link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  link.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; link.crossOrigin = '';
  document.head.appendChild(link);
}

/** Mapa de OpenStreetMap: buscar una dirección y tocar el punto exacto del centro. */
export function MapPicker({ value, onChange, radius, initialQuery }: MapPickerProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<import('leaflet').Map | null>(null);
  const marker = useRef<import('leaflet').Circle | null>(null);
  const dot = useRef<import('leaflet').CircleMarker | null>(null);
  const lib = useRef<Leaflet | null>(null);
  const change = useRef(onChange); change.current = onChange;
  const [query, setQuery] = useState(initialQuery ?? '');
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    ensureCss();
    void import('leaflet').then(L => {
      if (disposed || !box.current || map.current) return;
      lib.current = L;
      const m = L.map(box.current, { zoomControl: true }).setView(value ? [value.latitud, value.longitud] : AREQUIPA, value ? 17 : 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      m.on('click', e => change.current(e.latlng.lat, e.latlng.lng));
      map.current = m; setReady(true);
      setTimeout(() => m.invalidateSize(), 50);
    });
    return () => { disposed = true; map.current?.remove(); map.current = null; marker.current = null; dot.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const L = lib.current, m = map.current;
    if (!L || !m) return;
    if (!value) { marker.current?.remove(); dot.current?.remove(); marker.current = dot.current = null; return; }
    const at: [number, number] = [value.latitud, value.longitud];
    if (!marker.current) {
      marker.current = L.circle(at, { radius, color: '#5E151D', weight: 2, fillOpacity: 0.12 }).addTo(m);
      dot.current = L.circleMarker(at, { radius: 7, color: '#ffffff', weight: 2, fillColor: '#5E151D', fillOpacity: 1 }).addTo(m);
    } else { marker.current.setLatLng(at).setRadius(radius); dot.current?.setLatLng(at); }
    if (!m.getBounds().contains(at)) m.setView(at, Math.max(m.getZoom(), 16));
  }, [value, radius, ready]);

  async function search() {
    const q = query.trim();
    if (q.length < 3) { setError('Escribe al menos 3 caracteres de la dirección o el nombre del lugar.'); return; }
    setBusy(true); setError(''); setResults([]);
    try {
      const params = new URLSearchParams({ format: 'json', q, limit: '5', countrycodes: 'pe', 'accept-language': 'es' });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { Accept: 'application/json' } });
      const rows = await response.json() as { display_name: string; lat: string; lon: string }[];
      const found = rows.map(r => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) })).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng));
      if (!found.length) setError('No encontramos ese lugar. Prueba con la calle y el distrito, o toca el punto en el mapa.');
      setResults(found);
      if (found[0]) map.current?.setView([found[0].lat, found[0].lng], 17);
    } catch { setError('No se pudo buscar ahora. Mueve el mapa y toca el punto del centro.'); }
    finally { setBusy(false); }
  }

  return <View style={{ gap: 10 }}>
    <Field label="Buscar dirección o lugar" value={query} onChangeText={setQuery} maxLength={200} placeholder="Calle, número y distrito" onSubmitEditing={() => void search()} />
    <Button title={busy ? 'Buscando…' : 'Buscar en el mapa'} secondary disabled={busy} onPress={() => void search()} />
    {!!error && <Text style={typography.error}>{error}</Text>}
    {results.length > 1 && <View style={{ gap: 6 }}>{results.map(r => <Text key={`${r.lat},${r.lng}`} accessibilityRole="button" style={s.link} onPress={() => { map.current?.setView([r.lat, r.lng], 17); setResults([]); }}>{r.label}</Text>)}</View>}
    <div ref={box} aria-label="Mapa para elegir la ubicación del centro" style={{ height: 320, width: '100%', borderRadius: 16, overflow: 'hidden', border: '1px solid #E7DFD7', zIndex: 0 }} />
    <Text style={s.muted}>Toca el mapa en la entrada del centro. El círculo muestra el radio en el que se podrá marcar asistencia.</Text>
  </View>;
}
