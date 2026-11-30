import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Badge, Button, typography } from '@/components/ui';
import { StudentGroup, StudentRow, studentStyles as s } from '@/features/alumno/components';
import { ApiError } from '@/services/api';
import type { Centro } from '@/services/centro';
import { fijarUbicacionCentro, leerUbicacion, mapaUrl, type Lectura } from '@/services/jornadas';
import { useAuth } from '@/state/auth';
import { academicDate } from '@/utils/date';

/** El practicante fija una sola vez la ubicación del centro estando allí. */
export function CentroLocation({ centro, onSaved }: { centro: Centro; onSaved: (c: Centro) => void }) {
  const { session, signOut } = useAuth();
  const [reading, setReading] = useState<Lectura | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const radio = centro.radio ?? 150;

  if (centro.latitud != null && centro.longitud != null) {
    const lat = centro.latitud, lng = centro.longitud;
    return <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={s.sectionTitle}>Ubicación para la asistencia</Text>
      <StudentGroup><StudentRow title="Ubicación registrada" subtitle={`${centro.ubicacionFecha ? academicDate(centro.ubicacionFecha) + ' · ' : ''}Marcas tu asistencia a menos de ${radio} m de este punto.`} onPress={() => void Linking.openURL(mapaUrl(lat, lng))} end="Mapa" /></StudentGroup>
    </View>;
  }

  async function read() {
    setBusy(true); setError('');
    try { setReading(await leerUbicacion()); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos obtener tu ubicación.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!session || !reading || pending.current) return;
    const controller = new AbortController(); pending.current = controller; setBusy(true); setError('');
    try { onSaved(await fijarUbicacionCentro(session, reading, controller.signal)); }
    catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) { signOut(true); return; }
      setError(e instanceof Error ? e.message : 'No se pudo guardar la ubicación.');
    } finally { pending.current = null; if (!controller.signal.aborted) setBusy(false); }
  }

  return <View style={{ gap: 12 }}>
    <Text accessibilityRole="header" style={s.sectionTitle}>Ubicación para la asistencia</Text>
    <Badge title="Ubicación por registrar" tone="warning" />
    <View style={s.notice}>
      <Text style={s.rowTitle}>Regístrala estando en el centro</Text>
      <Text style={s.muted}>Tu asistencia se marca con GPS y solo se acepta a menos de {radio} m de este punto. Después de confirmarla, solo la coordinación puede cambiarla.</Text>
    </View>
    {reading && <StudentGroup><StudentRow title={`Precisión ±${Math.round(reading.precision)} m`} subtitle={`${reading.latitud.toFixed(5)}, ${reading.longitud.toFixed(5)}`} onPress={() => void Linking.openURL(mapaUrl(reading.latitud, reading.longitud))} end="Mapa" /></StudentGroup>}
    {reading && reading.precision > 100 && <Text style={s.muted}>La señal es imprecisa. Activa la ubicación precisa del celular o acércate a una ventana y vuelve a leerla.</Text>}
    {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
    {!reading ? <Button title={busy ? 'Leyendo ubicación…' : 'Usar mi ubicación actual'} disabled={busy} onPress={() => void read()} /> : <>
      <Button title={busy ? 'Guardando…' : 'Confirmar ubicación del centro'} disabled={busy || reading.precision > 100} onPress={() => void confirm()} />
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void read()} style={[s.textButton, { alignSelf: 'center' }]}><Text style={s.link}>Volver a leer la ubicación</Text></Pressable>
    </>}
  </View>;
}
