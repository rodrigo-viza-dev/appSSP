import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Badge, Button, Field, typography } from '@/components/ui';
import { StudentGroup, StudentRow, studentStyles as s } from '@/features/alumno/components';
import { FilterChip } from '@/features/alumno/paged-components';
import { ApiError, type Session } from '@/services/api';
import type { Centro } from '@/services/centro';
import { fijarUbicacionCentro, leerUbicacion, mapaUrl, resolverMapa, type Lectura } from '@/services/jornadas';
import { useAuth } from '@/state/auth';
import { academicDate } from '@/utils/date';
import { MapPicker } from './map-picker';

type Punto = { latitud: number; longitud: number };

/** Pegar un enlace de Google Maps o coordenadas; el servidor resuelve también los enlaces cortos. */
export function MapLinkField({ session, onPoint, disabled }: { session: Session; onPoint: (p: Punto) => void; disabled?: boolean }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function use() {
    setBusy(true); setError('');
    const controller = new AbortController();
    try { onPoint(await resolverMapa(session, text, controller.signal)); setText(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos leer el enlace.'); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 10 }}>
    <Field label="O pega un enlace de Google Maps o las coordenadas" value={text} onChangeText={v => { setText(v); setError(''); }} maxLength={2000} autoCapitalize="none" autoCorrect={false} placeholder="https://maps.app.goo.gl/…  o  -16.3988, -71.5369" />
    {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
    <Button title={busy ? 'Leyendo enlace…' : 'Usar este enlace'} secondary disabled={busy || disabled || !text.trim()} onPress={() => void use()} />
  </View>;
}

function Editor({ centro, onSaved, cancel }: { centro: Centro; onSaved: (c: Centro, origen: 'GPS' | 'MAPA') => void; cancel?: () => void }) {
  const { session, signOut } = useAuth();
  const [mode, setMode] = useState<'GPS' | 'MAPA'>('GPS');
  const [reading, setReading] = useState<Lectura | null>(null);
  const [point, setPoint] = useState<Punto | null>(centro.latitud != null && centro.longitud != null ? { latitud: centro.latitud, longitud: centro.longitud } : null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const radio = centro.radio ?? 150;

  async function read() {
    setBusy(true); setError('');
    try { setReading(await leerUbicacion()); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos obtener tu ubicación.'); }
    finally { setBusy(false); }
  }
  async function confirm(lectura: Lectura, origen: 'GPS' | 'MAPA') {
    if (!session || pending.current) return;
    const controller = new AbortController(); pending.current = controller; setBusy(true); setError('');
    try { onSaved(await fijarUbicacionCentro(session, lectura, controller.signal, origen), origen); }
    catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) { signOut(true); return; }
      setError(e instanceof Error ? e.message : 'No se pudo guardar la ubicación.');
    } finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }

  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <FilterChip title="Estoy en el centro (GPS)" selected={mode === 'GPS'} onPress={() => { setMode('GPS'); setError(''); }} />
      <FilterChip title="Elegir en el mapa" selected={mode === 'MAPA'} onPress={() => { setMode('MAPA'); setError(''); }} />
    </View>
    {mode === 'GPS' ? <>
      <Text style={s.muted}>Úsalo estando en el centro. Se guarda de inmediato y solo la coordinación podrá cambiarla.</Text>
      {reading && <StudentGroup><StudentRow title={`Precisión ±${Math.round(reading.precision)} m`} subtitle={`${reading.latitud.toFixed(5)}, ${reading.longitud.toFixed(5)}`} onPress={() => void Linking.openURL(mapaUrl(reading.latitud, reading.longitud))} end="Mapa" /></StudentGroup>}
      {reading && reading.precision > 100 && <Text style={s.muted}>La señal es imprecisa. Activa la ubicación precisa del celular o acércate a una ventana y vuelve a leerla.</Text>}
      {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
      {!reading ? <Button title={busy ? 'Leyendo ubicación…' : 'Usar mi ubicación actual'} disabled={busy} onPress={() => void read()} /> : <>
        <Button title={busy ? 'Guardando…' : 'Confirmar ubicación del centro'} disabled={busy || reading.precision > 100} onPress={() => void confirm(reading, 'GPS')} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void read()} style={[s.textButton, { alignSelf: 'center' }]}><Text style={s.link}>Volver a leer la ubicación</Text></Pressable>
      </>}
    </> : <>
      <Text style={s.muted}>Busca la dirección y toca la entrada del centro, o pega el enlace que copias en Google Maps con "Compartir". La coordinación validará el punto antes de que puedas marcar asistencia.</Text>
      <MapPicker value={point} onChange={(latitud, longitud) => { setPoint({ latitud, longitud }); setError(''); }} radius={radio} initialQuery={centro.direccion} />
      {session && <MapLinkField session={session} disabled={busy} onPoint={p => { setPoint(p); setError(''); }} />}
      {point && <StudentGroup><StudentRow title="Punto elegido" subtitle={`${point.latitud.toFixed(5)}, ${point.longitud.toFixed(5)}`} onPress={() => void Linking.openURL(mapaUrl(point.latitud, point.longitud))} end="Ver" /></StudentGroup>}
      {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
      <Button title={busy ? 'Guardando…' : 'Enviar ubicación para validar'} disabled={busy || !point} onPress={() => point && void confirm({ ...point, precision: 0 }, 'MAPA')} />
    </>}
    {cancel && <Button title="Cancelar" secondary disabled={busy} onPress={cancel} />}
  </View>;
}

/** Ubicación del centro: GPS en el lugar (válida de inmediato) o punto del mapa (pendiente de validación). */
export function CentroLocation({ centro, onSaved }: { centro: Centro; onSaved: (c: Centro, origen: 'GPS' | 'MAPA') => void }) {
  const [editing, setEditing] = useState(false);
  const radio = centro.radio ?? 150;
  const has = centro.latitud != null && centro.longitud != null;
  const validated = has && centro.ubicacionValidada !== false;
  const title = <Text accessibilityRole="header" style={s.sectionTitle}>Ubicación para la asistencia</Text>;
  const save = (c: Centro, origen: 'GPS' | 'MAPA') => { setEditing(false); onSaved(c, origen); };

  if (has && !editing) {
    const lat = centro.latitud!, lng = centro.longitud!;
    return <View style={{ gap: 12 }}>{title}
      <Badge title={validated ? 'Ubicación validada' : 'Pendiente de validación'} tone={validated ? 'success' : 'warning'} />
      <StudentGroup><StudentRow title={validated ? 'Ubicación registrada' : 'Elegida en el mapa'} subtitle={`${centro.ubicacionFecha ? academicDate(centro.ubicacionFecha) + ' · ' : ''}${validated ? `Marcas tu asistencia a menos de ${radio} m de este punto.` : 'La coordinación debe validarla antes de que puedas marcar asistencia.'}`} onPress={() => void Linking.openURL(mapaUrl(lat, lng))} end="Mapa" /></StudentGroup>
      {!validated && <Button title="Cambiar ubicación" secondary onPress={() => setEditing(true)} />}
    </View>;
  }
  return <View style={{ gap: 12 }}>{title}
    {!has && <Badge title="Ubicación por registrar" tone="warning" />}
    <View style={s.notice}>
      <Text style={s.rowTitle}>¿Dónde queda tu centro?</Text>
      <Text style={s.muted}>Tu asistencia se marca con GPS y solo se acepta a menos de {radio} m de este punto.</Text>
    </View>
    <Editor centro={centro} onSaved={save} cancel={has ? () => setEditing(false) : undefined} />
  </View>;
}
