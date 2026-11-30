import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Field, typography } from '@/components/ui';
import { ApiError } from '@/services/api';
import { getHoras, corregirHoras, registrarHoras, revisarHoras, validateHoras, type HorasDraft, type PracticaHoras, type RegistroHoras } from '@/services/horas';
import { todayLima } from '@/services/asistencia';
import { useAuth } from '@/state/auth';
import { useDraft } from '@/features/shared/use-draft';
import { formatHours, sameHours, toMinutes } from '@/utils/hours';

// Identificador de deduplicación; no se usa como credencial ni como secreto.
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
function useWrite(onBusy: (value: boolean) => void) {
  const { session, signOut } = useAuth();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => () => { pending.current?.abort(); onBusy(false); }, [session, onBusy]);
  async function run(action: (signal: AbortSignal) => Promise<void>, reconciling = false) {
    if (!session || pending.current || (uncertain && !reconciling)) return;
    const controller = new AbortController(); pending.current = controller; setBusy(true); onBusy(true); setError('');
    try { await action(controller.signal); }
    catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) { signOut(true); return; }
      setError(reason instanceof Error ? reason.message : 'No se pudo confirmar la operación.');
      setUncertain(reconciling || !(reason instanceof ApiError) || reason.status === 0 || reason.status === 409 || reason.status >= 500);
    } finally { if (!controller.signal.aborted) { pending.current = null; setBusy(false); onBusy(false); } }
  }
  return { run, busy, error, setError, uncertain, setUncertain, session };
}
export function RegisterHoursForm({ practica, registro, onSaved, refresh, onBusy }: { practica: PracticaHoras; registro?: RegistroHoras; onSaved: () => void; refresh: () => void; onBusy: (v: boolean) => void }) {
  const draft = useDraft<HorasDraft>('horas', registro ? `${practica.id}:${registro.id}` : practica.id, `Actividad · ${practica.aulaNombre}`, { practica, ...(registro ? { registro } : {}) }, { fecha: registro?.fecha.slice(0, 10) ?? todayLima(), horas: registro ? String(Math.floor(toMinutes(registro.horas) / 60)) : '', minutos: registro ? String(toMinutes(registro.horas) % 60) : '', descripcion: registro?.descripcion ?? '', solicitudId: newId() });
  const { value, setValue } = draft;
  const [review, setReview] = useState(false);
  const write = useWrite(onBusy);
  const change = (key: keyof HorasDraft, text: string) => setValue(v => ({ ...v, [key]: text }));
  const finish = async () => { await draft.clear(); onSaved(); };
  function prepare() { try { const payload = validateHoras(value); if (registro && sameHours(payload.horas, registro.horas) && payload.descripcion === registro.descripcion && value.fecha === registro.fecha.slice(0, 10)) throw new Error('Modifica la actividad antes de reenviarla.'); write.setError(''); setReview(true); } catch (e) { write.setError((e as Error).message); } }
  if (!draft.ready) return <Text style={typography.body}>Recuperando borrador de actividad…</Text>;
  return <Card><Text style={typography.title}>{registro ? 'Corregir actividad rechazada' : 'Registrar actividad'}</Text><Text accessibilityLiveRegion="polite" style={typography.body}>{draft.notice || 'Tu actividad se conserva como borrador en este dispositivo al editarla.'}</Text>
    {!!write.error && <Text accessibilityRole="alert" style={typography.error}>{write.error}</Text>}
    {write.uncertain ? <><Text style={typography.body}>No se confirmó el resultado. Consulta la bitácora antes de registrar otra actividad.</Text><Button title={write.busy ? 'Consultando bitácora…' : 'Consultar bitácora actual'} disabled={write.busy} onPress={() => void write.run(async signal => {
      const rows = await getHoras(write.session!, practica.id, signal);
      if (signal.aborted) return;
      if (registro) {
        const found = rows.find(r => r.id === registro.id);
        const payload = validateHoras(value);
        if (found?.revision === (registro.revision ?? -1) + 1 && found.estadoValidacion === 'PENDIENTE' && sameHours(found.horas, payload.horas) && found.descripcion === payload.descripcion && found.fecha.slice(0, 10) === value.fecha) { await finish(); return; }
        write.setUncertain(false);
        if (found && found.revision === registro.revision && found.estadoValidacion === 'RECHAZADO') { setReview(true); write.setError('La corrección aún no figura. Puedes confirmar el mismo reenvío.'); }
        else { refresh(); write.setError('La actividad cambió. Consulta los datos actualizados.'); }
        return;
      }
      const found = rows.find(r => r.id === `h-${value.solicitudId}`);
      if (found) {
        const payload = validateHoras(value);
        if (!sameHours(found.horas, payload.horas) || found.descripcion !== payload.descripcion || found.fecha.slice(0, 10) !== value.fecha) throw new ApiError(409, 'La solicitud guardada tiene otros datos.');
        await finish();
      } else { write.setUncertain(false); setReview(true); write.setError('La actividad aún no figura. Puedes confirmar la misma solicitud sin duplicarla.'); }
    }, true)} /></> : review ? <>
      <Text style={typography.body}>{value.fecha} · {(() => { try { return formatHours(validateHoras(value).horas); } catch { return ''; } })()}</Text><Text style={typography.body}>{value.descripcion.trim()}</Text>
      <Text style={typography.body}>Se enviará al supervisor y quedará pendiente de validación.</Text>
      <Button title="Guardar envío pendiente en este dispositivo" secondary disabled={write.busy} onPress={() => void draft.pending().then(() => write.setError('Envío pendiente guardado. Puedes enviarlo desde Borradores cuando tengas conexión.')).catch(() => write.setError('No se pudo guardar el envío pendiente.'))} />
      <Button title={write.busy ? 'Guardando actividad…' : registro ? 'Confirmar corrección y reenviar' : 'Confirmar actividad'} disabled={write.busy} onPress={() => void write.run(async signal => { await draft.pending(); if (registro) await corregirHoras(write.session!, practica, registro, value, signal); else await registrarHoras(write.session!, practica, value, signal); if (!signal.aborted) await finish(); })} />
      <Button title="Corregir actividad" secondary disabled={write.busy} onPress={() => setReview(false)} />
    </> : <>
      <Field label="Fecha de actividad (AAAA-MM-DD)" value={value.fecha} onChangeText={text => change('fecha', text)} maxLength={10} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Field label="Horas" value={value.horas} onChangeText={text => change('horas', text)} keyboardType="number-pad" maxLength={2} /></View>
        <View style={{ flex: 1 }}><Field label="Minutos" value={value.minutos ?? ''} onChangeText={text => change('minutos', text)} keyboardType="number-pad" maxLength={2} /></View>
      </View>
      <Field label="Descripción de la actividad" value={value.descripcion} onChangeText={text => change('descripcion', text)} multiline maxLength={2000} />
      <Button title="Revisar actividad" onPress={prepare} />
    </>}
  </Card>;
}
export function ReviewHoursForm({ registro, onSaved, refresh, onBusy, disabled }: { disabled: boolean; registro: RegistroHoras; onSaved: () => void; refresh: () => void; onBusy: (v: boolean) => void }) {
  const [decision, setDecision] = useState<'VALIDADO' | 'RECHAZADO' | null>(null);
  const [observacion, setObservacion] = useState('');
  const write = useWrite(onBusy);
  return <View style={{ gap: 12 }}>
    {!!write.error && <Text accessibilityRole="alert" style={typography.error}>{write.error}</Text>}
    {write.uncertain ? <Button title="Consultar revisión actual" onPress={refresh} /> : decision ? <>
      <Text style={typography.body}>{decision === 'VALIDADO' ? `Se validarán ${formatHours(registro.horas)}.` : 'Las horas quedarán rechazadas y no sumarán al avance.'} El alumno podrá corregir las actividades rechazadas.</Text>
      <Field label={decision === 'RECHAZADO' ? 'Motivo del rechazo' : 'Observación (opcional)'} value={observacion} onChangeText={setObservacion} multiline maxLength={2000} editable={!write.busy} />
      <Button title={write.busy ? 'Guardando revisión…'  : 'Confirmar revisión'} disabled={write.busy || disabled} onPress={() => void write.run(async signal => { await revisarHoras(write.session!, registro, decision, observacion, signal); if (!signal.aborted) onSaved(); })} />
      <Button title="Cancelar revisión" secondary disabled={write.busy || disabled} onPress={() => setDecision(null)} />
    </> : <>
      <Button title="Validar horas" disabled={disabled} onPress={() => setDecision('VALIDADO')} />
      <Button title="Rechazar horas" secondary disabled={disabled} onPress={() => setDecision('RECHAZADO')} />
    </>}
  </View>;
}
