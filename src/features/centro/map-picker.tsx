import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { Button, Field, typography } from '@/components/ui';
import { studentStyles as s } from '@/features/alumno/components';

export type MapPickerProps = {
  value: { latitud: number; longitud: number } | null;
  onChange: (latitud: number, longitud: number) => void;
  radius: number;
  initialQuery?: string;
};

const AREQUIPA = { latitud: -16.3989, longitud: -71.535 };

// Mismo mapa Leaflet/OpenStreetMap de la web, dentro de un WebView. Comunica los toques con postMessage.
function html(start: { latitud: number; longitud: number }, zoom: number) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>html,body,#m{height:100%;margin:0}</style></head><body><div id="m"></div><script>
var m=L.map('m').setView([${start.latitud},${start.longitud}],${zoom});
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
var c=null,d=null;
m.on('click',function(e){window.ReactNativeWebView.postMessage(JSON.stringify({lat:e.latlng.lat,lng:e.latlng.lng}));});
window.setPoint=function(lat,lng,r){if(lat===null){if(c){c.remove();d.remove();c=d=null;}return;}
 if(!c){c=L.circle([lat,lng],{radius:r,color:'#5E151D',weight:2,fillOpacity:0.12}).addTo(m);d=L.circleMarker([lat,lng],{radius:7,color:'#fff',weight:2,fillColor:'#5E151D',fillOpacity:1}).addTo(m);}
 else{c.setLatLng([lat,lng]).setRadius(r);d.setLatLng([lat,lng]);}
 if(!m.getBounds().contains([lat,lng]))m.setView([lat,lng],Math.max(m.getZoom(),16));};
window.goTo=function(lat,lng){m.setView([lat,lng],17);};
window.ReactNativeWebView.postMessage('{"ready":true}');
</script></body></html>`;
}

/** En Android: el mismo mapa de la web para buscar la dirección y tocar el punto del centro. */
export function MapPicker({ value, onChange, radius, initialQuery }: MapPickerProps) {
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [source] = useState(() => ({ html: html(value ?? AREQUIPA, value ? 17 : 13), baseUrl: 'https://practicascc-entrega-27nov-2026.vercel.app/' }));
  const [query, setQuery] = useState(initialQuery ?? '');
  const [results, setResults] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    web.current?.injectJavaScript(value ? `window.setPoint(${value.latitud},${value.longitud},${radius});true;` : 'window.setPoint(null);true;');
  }, [value, radius, ready]);

  function message(e: WebViewMessageEvent) {
    try {
      const data = JSON.parse(e.nativeEvent.data) as { ready?: boolean; lat?: number; lng?: number };
      if (data.ready) setReady(true);
      else if (Number.isFinite(data.lat) && Number.isFinite(data.lng)) onChange(data.lat!, data.lng!);
    } catch { /* mensaje ajeno */ }
  }
  const goTo = (lat: number, lng: number) => web.current?.injectJavaScript(`window.goTo(${lat},${lng});true;`);

  async function search() {
    const q = query.trim();
    if (q.length < 3) { setError('Escribe al menos 3 caracteres de la dirección o el nombre del lugar.'); return; }
    setBusy(true); setError(''); setResults([]);
    try {
      const params = new URLSearchParams({ format: 'json', q, limit: '5', countrycodes: 'pe', 'accept-language': 'es' });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { Accept: 'application/json', 'User-Agent': 'PracticasCC/1.3 (app Android)' } });
      const rows = await response.json() as { display_name: string; lat: string; lon: string }[];
      const found = rows.map(r => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) })).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng));
      if (!found.length) setError('No encontramos ese lugar. Prueba con la calle y el distrito, o toca el punto en el mapa.');
      setResults(found);
      if (found[0]) goTo(found[0].lat, found[0].lng);
    } catch { setError('No se pudo buscar ahora. Mueve el mapa y toca el punto del centro.'); }
    finally { setBusy(false); }
  }

  return <View style={{ gap: 10 }}>
    <Field label="Buscar dirección o lugar" value={query} onChangeText={setQuery} maxLength={200} placeholder="Calle, número y distrito" onSubmitEditing={() => void search()} />
    <Button title={busy ? 'Buscando…' : 'Buscar en el mapa'} secondary disabled={busy} onPress={() => void search()} />
    {!!error && <Text style={typography.error}>{error}</Text>}
    {results.length > 1 && <View style={{ gap: 6 }}>{results.map(r => <Text key={`${r.lat},${r.lng}`} accessibilityRole="button" style={s.link} onPress={() => { goTo(r.lat, r.lng); setResults([]); }}>{r.label}</Text>)}</View>}
    <View accessibilityLabel="Mapa para elegir la ubicación del centro" style={{ height: 320, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E7DFD7' }}>
      <WebView ref={web} source={source} originWhitelist={['*']} onMessage={message} nestedScrollEnabled javaScriptEnabled setSupportMultipleWindows={false} style={{ flex: 1 }} />
    </View>
    <Text style={s.muted}>Toca el mapa en la entrada del centro. El círculo muestra el radio en el que se podrá marcar asistencia.</Text>
  </View>;
}
