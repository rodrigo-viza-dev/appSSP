import { StudentLegacyRoute, useAppRouter } from '@/features/alumno/navigation';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Button, Card, Header, typography } from '@/components/ui';
import { QueryFeedback } from '@/components/query-feedback';
import { Screen } from '@/components/screen';
import { RegisterHoursForm } from '@/features/horas/forms';
import { HoursHistory } from '@/features/horas/history';
import { SupervisorHours } from '@/features/horas/supervisor-hours';
import { useSessionQuery } from '@/features/shared/use-session-query';
import { getHoras, getPracticasHoras } from '@/services/horas';
import type { Session } from '@/services/api';
import { useAuth } from '@/state/auth';
import { academicDate } from '@/utils/date';
import { colors } from '@/theme';
import { formatHours } from '@/utils/hours';

function StudentHoursContent() {
  const router = useAppRouter();
  const params = useLocalSearchParams<{ practicaId?: string }>();
  const enabled = useAuth().session?.user.role === 'ALUMNO';
  const practices = useSessionQuery('practicas-horas', useCallback(getPracticasHoras, []), enabled);
  const [selected, setSelected] = useState(typeof params.practicaId === 'string' ? params.practicaId : '');
  const [editing, setEditing] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const practica = selected ? practices.data?.find(v => v.id === selected) : practices.data?.[0];
  const id = practica?.id ?? '';
  const hours = useSessionQuery(`horas:${id}`, useCallback((s: Session, signal: AbortSignal) => getHoras(s, id, signal), [id]), !!practica);
  const refresh = () => { setNotice(''); hours.retry(); practices.retry(); };
  const saved = () => { hours.retry(); practices.retry(); setNotice('Operación guardada y confirmada por el servidor.'); };
  const total = (state: string) => hours.data?.filter(v => v.estadoValidacion === state).reduce((sum, v) => sum + v.horas, 0) ?? 0;
  return <View style={{ flex: 1, backgroundColor: colors.white }}>
    <Header title="Mi bitácora de prácticas" subtitle="Registro y revisión de actividades" back={() => router.canGoBack() ? router.back() : router.replace('/panel')} />
    <Screen>
      <QueryFeedback {...practices} notFound="Este servidor todavía no tiene disponible el circuito de horas actualizado." />
      {practices.data?.length === 0 && <Text style={typography.body}>Todavía no tienes una práctica asignada.</Text>}
      {!!selected && practices.data && !practica && <Text accessibilityRole="alert" style={typography.error}>La práctica seleccionada no está disponible para tu cuenta. Elige una de tus prácticas para continuar.</Text>}
      {practices.data && (practices.data.length > 1 || !!selected && !practica) && practices.data.map(p => <Button key={p.id} title={`Ver práctica: ${p.practicanteNombre} · ${p.aulaNombre}`} secondary={p.id !== id} disabled={busy} onPress={() => { setSelected(p.id); setEditing(''); setNotice(''); }} />)}
      {practica && <>
        <Card><Text style={typography.title}>{practica.aulaNombre}</Text><Text style={typography.body}>{practica.practicanteNombre} · {practica.periodo}</Text><Badge title={practica.estado.replaceAll('_', ' ')} tone="neutral" /></Card>
        <Button title="Consultar requisitos y expediente" secondary disabled={busy} onPress={() => router.push({ pathname: '/expediente', params: { practicaId: id } })} />
        {!!notice && <Text accessibilityLiveRegion="polite" style={typography.body}>{notice}</Text>}
        <QueryFeedback {...hours} notFound="La bitácora no está disponible para tu cuenta." />
        {hours.data && <>
          <Card><Text style={typography.title}>{formatHours(total('VALIDADO'))} validadas · Meta: {practica.horasMinimas} h</Text><Text style={typography.body}>{formatHours(total('PENDIENTE'))} pendientes · {formatHours(total('RECHAZADO'))} rechazadas</Text><Text style={typography.body}>Solo las horas validadas suman al avance de la práctica.</Text></Card>
          {!editing && practica.estado !== 'CERRADA' && <RegisterHoursForm key={`new:${id}:${hours.data.map(v => v.id).join(',')}`} practica={practica} onSaved={saved} refresh={refresh} onBusy={setBusy} />}
          <Text style={typography.title}>Actividades registradas</Text>
          {hours.data.length === 0 && <Text style={typography.body}>Todavía no hay actividades registradas.</Text>}
          {hours.data.map(r => <Card key={`${r.id}:${r.estadoValidacion}:${r.revision}`}>
            <Text style={typography.title}>{formatHours(r.horas)} · {academicDate(r.fecha)}</Text><Text style={typography.body}>{r.descripcion}</Text>
            <Badge title={r.estadoValidacion === 'VALIDADO' ? 'Validado' : r.estadoValidacion === 'RECHAZADO' ? 'Rechazado' : 'Pendiente'} tone={r.estadoValidacion === 'VALIDADO' ? 'success' : 'warning'} />
            {!!r.observacion && <Text style={typography.body}>Observación del supervisor: {r.observacion}</Text>}
            {practica.correcciones && <HoursHistory registro={r} />}
            {practica.correcciones && r.estadoValidacion === 'RECHAZADO' && practica.estado !== 'CERRADA' && (editing === r.id ? <>
              <RegisterHoursForm practica={practica} registro={r} onSaved={() => { setEditing(''); saved(); }} refresh={() => { setEditing(''); refresh(); }} onBusy={setBusy} />
              <Button title="Cancelar corrección" secondary disabled={busy} onPress={() => setEditing('')} />
            </> : <Button title="Corregir y reenviar" disabled={busy || !!editing} onPress={() => setEditing(r.id)} />)}
          </Card>)}
        </>}
        <Button title="Actualizar bitácora" secondary disabled={busy || hours.loading || practices.loading} onPress={refresh} />
      </>}
    </Screen>
  </View>;
}

function HoursScreenContent() {
  if (useAuth().session?.user.role === 'SUPERVISOR') return <SupervisorHours />;
  return <StudentHoursContent />;
}

export default function HoursScreen(){return <StudentLegacyRoute route="/mis-horas"><HoursScreenContent /></StudentLegacyRoute>;}
