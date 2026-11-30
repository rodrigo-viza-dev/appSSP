import { useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Badge, Button, Field, typography } from '@/components/ui';
import { StudentGroup, StudentPage, StudentRow, studentStyles as s } from '@/features/alumno/components';
import { ApiError } from '@/services/api';
import type { CentroPagina } from '@/services/asignaciones';
import { corregirUbicacionCentro, mapaUrl } from '@/services/jornadas';
import { useAuth } from '@/state/auth';
import { MapPicker } from './map-picker';
import { MapLinkField } from './location';

const ORIGEN: Record<string, string> = { GPS: 'tomada con GPS en el centro', MAPA: 'elegida por el alumno en el mapa', ADMIN: 'fijada por la coordinación' };

/** La coordinación revisa el punto en el mapa, lo ajusta si hace falta y lo valida, o lo borra. */
export function AdminCentroLocation({ centro, close, saved }: { centro: CentroPagina; close: () => void; saved: (message: string) => void }) {
  const { session, signOut } = useAuth();
  const has = centro.latitud != null && centro.longitud != null;
  const [point, setPoint] = useState(has ? { latitud: centro.latitud!, longitud: centro.longitud! } : null);
  const [radio, setRadio] = useState(String(centro.radio ?? 150));
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirmDelete, setConfirmDelete] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const radius = /^\d+$/.test(radio) ? Number(radio) : 150;
  const moved = has && point && (Math.abs(point.latitud - centro.latitud!) > 1e-6 || Math.abs(point.longitud - centro.longitud!) > 1e-6);

  async function send(value: { latitud: number | null; longitud: number | null }, message: string) {
    if (!session || pending.current) return;
    if (!/^\d+$/.test(radio) || radius < 50 || radius > 1000) { setError('El radio debe estar entre 50 y 1000 m.'); return; }
    const controller = new AbortController(); pending.current = controller; setBusy(true); setError('');
    try { await corregirUbicacionCentro(session, centro.id, { ...value, radio: radius }, controller.signal); saved(message); }
    catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) { signOut(true); return; }
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }

  return <StudentPage title="Ubicación de asistencia" subtitle={`${centro.nombre} · ${centro.alumnoNombre}`} keyboard back={close}>
    <StudentGroup><StudentRow title="Dirección registrada por el alumno" subtitle={centro.direccion || 'Sin dirección'} /></StudentGroup>
    {has ? <View style={{ gap: 8 }}>
      <Badge title={centro.ubicacionValidada ? 'Ubicación validada' : 'Pendiente de validación'} tone={centro.ubicacionValidada ? 'success' : 'warning'} />
      <Text style={s.muted}>Ubicación {ORIGEN[centro.ubicacionOrigen ?? 'GPS'] ?? 'registrada'}. Comprueba que el punto coincide con la dirección; si no, muévelo tocando el mapa.</Text>
    </View> : <Text style={s.muted}>El alumno aún no registra la ubicación. Puedes fijarla tú buscando la dirección en el mapa.</Text>}
    <MapPicker value={point} onChange={(latitud, longitud) => { setPoint({ latitud, longitud }); setError(''); }} radius={radius} initialQuery={centro.direccion} />
    {session && <MapLinkField session={session} disabled={busy} onPoint={p => { setPoint(p); setError(''); }} />}
    {point && <StudentGroup><StudentRow title={moved ? 'Punto corregido' : 'Punto actual'} subtitle={`${point.latitud.toFixed(5)}, ${point.longitud.toFixed(5)}`} onPress={() => void Linking.openURL(mapaUrl(point.latitud, point.longitud))} end="Ver" /></StudentGroup>}
    <Field label="Radio permitido en metros (50 a 1000)" value={radio} onChangeText={v => { setRadio(v.replace(/\D/g, '')); setError(''); }} keyboardType="number-pad" maxLength={4} />
    {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
    <Button title={busy ? 'Guardando…' : !has ? 'Fijar y validar ubicación' : moved ? 'Corregir y validar ubicación' : centro.ubicacionValidada ? 'Guardar radio' : 'Validar ubicación'} disabled={busy || !point}
      onPress={() => point && void send(point, centro.ubicacionValidada && !moved ? 'Radio guardado.' : 'Ubicación validada. El alumno ya puede marcar su asistencia.')} />
    {has && (confirmDelete ? <View style={s.notice}><Text style={s.muted}>Se borrará la ubicación y el alumno deberá registrarla de nuevo.</Text><Button title="Sí, borrar ubicación" secondary disabled={busy} onPress={() => void send({ latitud: null, longitud: null }, 'Ubicación borrada. El alumno debe registrarla de nuevo.')} /><Button title="No borrar" secondary disabled={busy} onPress={() => setConfirmDelete(false)} /></View>
      : <Button title="Rechazar y borrar ubicación" secondary disabled={busy} onPress={() => setConfirmDelete(true)} />)}
    <Button title="Cancelar" secondary disabled={busy} onPress={close} />
  </StudentPage>;
}
