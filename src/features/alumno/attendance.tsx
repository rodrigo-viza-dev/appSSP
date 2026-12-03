import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge, Button, Field, typography } from '@/components/ui';
import { QueryFeedback } from '@/components/query-feedback';
import { useStudentQuery } from '@/features/shared/use-student-query';
import { ApiError, type Session } from '@/services/api';
import { anularJornada, distanciaTexto, getEstadoJornada, leerUbicacion, marcarEntrada, marcarSalida, solicitud, type EstadoJornada, type Jornada } from '@/services/jornadas';
import { useAuth } from '@/state/auth';
import { studentColors as c } from '@/theme/student';
import { clock, formatHours } from '@/utils/hours';
import { useAppRouter } from './navigation';
import { useStudent } from './state';
import { StudentEmpty, StudentGroup, StudentPage, StudentRow, studentStyles as s } from './components';

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/Lima' });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });

function Ring({ open, offset }: { open: Jornada | null; offset: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!open) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [open]);
  const seconds = open ? (now + offset - Date.parse(open.entrada)) / 1000 : 0;
  return <View style={st.center}><View style={[st.ring, open && { borderColor: c.green }]}><Text style={st.timer}>{clock(seconds)}</Text><Text style={s.eyebrow}>{open ? 'En el centro' : 'Listo para empezar'}</Text></View>
    <Text style={[s.muted, { textAlign: 'center' }]}>{open ? `Entrada a las ${hora(open.entrada)} · a ${distanciaTexto(open.distanciaEntrada)} del centro` : 'Marca tu entrada al llegar al centro de prácticas.'}</Text></View>;
}

function History({ rows, practicaId }: { rows: Jornada[]; practicaId: string }) {
  const router = useAppRouter();
  if (!rows.length) return null;
  return <><Text style={s.eyebrow}>Jornadas recientes</Text><StudentGroup>{rows.map(j => <StudentRow key={j.id}
    title={j.estado === 'CERRADA' ? formatHours(0, j.minutos ?? 0) : 'Jornada anulada'}
    subtitle={`${dia(j.entrada)} · ${hora(j.entrada)}${j.salida ? ` – ${hora(j.salida)}` : ''}`}
    end={j.estado === 'CERRADA' ? 'GPS ✓' : undefined}
    onPress={j.registroId ? () => router.push({ pathname: '/actividad' as Href, params: { practicaId, registroId: j.registroId! } } as Href) : undefined} />)}</StudentGroup></>;
}

export function StudentAttendance() {
  const router = useAppRouter(), student = useStudent(), { session, signOut } = useAuth();
  const params = useLocalSearchParams<{ practicaId?: string }>();
  const id = typeof params.practicaId === 'string' ? params.practicaId : student.data?.practica?.id ?? '';
  const q = useStudentQuery(`jornada:${id}`, useCallback((s: Session, signal: AbortSignal) => getEstadoJornada(s, id, signal), [id]), !!id);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [descripcion, setDescripcion] = useState(''), [confirmCancel, setConfirmCancel] = useState(false);
  const key = useRef(solicitud()), pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const data = q.data, open = data?.abierta ?? null, centro = data?.centro ?? null;
  // Desfase con la hora del servidor: se fija al recibir cada respuesta, no en cada render.
  const offset = useMemo(() => data ? Date.parse(data.ahora) - Date.now() : 0, [data]);
  // Al volver (p. ej. tras registrar la ubicación del centro) se recarga el estado.
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => { if (firstFocus.current) firstFocus.current = false; else if (!pending.current) q.retry(); }, [q.retry]));

  async function run(label: string, action: (signal: AbortSignal) => Promise<EstadoJornada>, done: (v: EstadoJornada) => void) {
    if (!session || pending.current) return;
    const controller = new AbortController(); pending.current = controller; setBusy(label); setError(''); setNotice('');
    try { const v = await action(controller.signal); if (!controller.signal.aborted) { q.setData(v); key.current = solicitud(); done(v); } }
    catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 401) { signOut(true); return; }
      setError(e instanceof Error ? e.message : 'No se pudo completar la operación.');
      if (!(e instanceof ApiError) || e.status >= 500) q.retry();
    } finally { pending.current = null; if (!controller.signal.aborted) setBusy(''); }
  }
  const entrar = () => void run('Leyendo tu ubicación…', async signal => marcarEntrada(session!, id, await leerUbicacion(), key.current, signal), () => setNotice('Entrada registrada. Que tengas una buena jornada.'));
  const salir = () => void run('Leyendo tu ubicación…', async signal => { if (!descripcion.trim()) throw new ApiError(400, 'Describe brevemente lo que hiciste en la jornada.'); return marcarSalida(session!, id, open!.id, await leerUbicacion(), descripcion, key.current, signal); },
    v => { setDescripcion(''); const last = v.recientes[0]; setNotice(`Jornada registrada: ${formatHours(0, last?.minutos ?? 0)}. Quedó en tu bitácora, pendiente de validación del supervisor.`); student.refresh(); });
  const anular = () => void run('Anulando…', signal => anularJornada(session!, id, open!.id, signal), () => { setConfirmCancel(false); setNotice('Jornada anulada. No se registraron horas.'); });

  return <StudentPage title="Asistencia" subtitle={new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Lima' })} back={() => router.canGoBack() ? router.back() : router.replace('/panel')} keyboard>
    {!id && !student.loading && <StudentEmpty title="Aún no tienes una práctica"><Text style={s.muted}>La asistencia se activa cuando la coordinación asigna tu práctica.</Text></StudentEmpty>}
    <QueryFeedback {...q} notFound="La asistencia no está disponible para esta práctica." />
    {data && !centro && <View style={s.notice}><Text style={s.rowTitle}>Tu práctica aún no tiene centro asociado</Text><Text style={s.muted}>Consulta con la coordinación para vincular tu centro de prácticas.</Text></View>}
    {data && centro && centro.latitud == null && <>
      <View style={s.notice}><Text style={s.rowTitle}>Falta la ubicación de {centro.nombre}</Text><Text style={s.muted}>Regístrala una vez estando en el centro. Después podrás marcar entrada y salida.</Text></View>
      <Button title="Registrar ubicación del centro" onPress={() => router.push('/centro')} />
    </>}
    {data && centro && centro.latitud != null && centro.validada === false && <>
      <View style={s.notice}><Text style={s.rowTitle}>Ubicación pendiente de validación</Text><Text style={s.muted}>Elegiste la ubicación de {centro.nombre} en el mapa. Podrás marcar asistencia cuando la coordinación la valide.</Text></View>
      <Button title="Ver ubicación del centro" secondary onPress={() => router.push('/centro')} />
    </>}
    {data && centro && centro.latitud != null && centro.validada !== false && <>
      <View style={s.line}><Text style={[s.rowTitle, { flex: 1 }]}>{centro.nombre}</Text><Badge title={`Radio ${centro.radio} m`} tone="neutral" /></View>
      <Ring open={open} offset={offset} />
      {!!notice && <Text accessibilityLiveRegion="polite" style={[s.notice, { backgroundColor: c.greenSoft }]}>{notice}</Text>}
      {!!error && <Text accessibilityRole="alert" style={typography.error}>{error}</Text>}
      {data.practicaEstado === 'CERRADA' ? <Text style={s.muted}>La práctica está cerrada; la asistencia queda solo para consulta.</Text> : !open ? <Button title={busy || 'Marcar entrada'} disabled={!!busy} onPress={entrar} /> : <>
        <Field label="¿Qué hiciste en esta jornada?" value={descripcion} onChangeText={setDescripcion} multiline maxLength={2000} editable={!busy} />
        <Button title={busy || 'Marcar salida'} disabled={!!busy} onPress={salir} />
        {confirmCancel ? <View style={s.notice}><Text style={s.muted}>La jornada se anulará y no sumará horas.</Text><Button title="Sí, anular jornada" secondary disabled={!!busy} onPress={anular} /><Button title="No anular" secondary disabled={!!busy} onPress={() => setConfirmCancel(false)} /></View>
          : <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => setConfirmCancel(true)} style={[s.textButton, { alignSelf: 'center' }]}><Text style={s.link}>Anular jornada</Text></Pressable>}
      </>}
      <Text style={[s.mini, { color: c.muted, textAlign: 'center' }]}>Tu ubicación solo se lee al marcar entrada y salida; no se sigue tu recorrido. La hora la registra el servidor.</Text>
      <History rows={data.recientes} practicaId={id} />
    </>}
    {data && <Button title="Actualizar asistencia" secondary disabled={q.loading || !!busy} onPress={q.retry} />}
  </StudentPage>;
}

const st = StyleSheet.create({
  center: { alignItems: 'center', gap: 16, paddingVertical: 8 },
  ring: { width: 210, height: 210, borderRadius: 105, borderWidth: 7, borderColor: c.soft, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center', gap: 6 },
  timer: { fontSize: 40, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
});
