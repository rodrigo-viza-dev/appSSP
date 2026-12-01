import { Platform } from 'react-native';
import { ApiError, request, type Session } from './api';
import type { Centro } from './centro';

export type Lectura = { latitud: number; longitud: number; precision: number };
export type Jornada = { id: string; practicaId: string; estado: 'ABIERTA' | 'CERRADA' | 'ANULADA'; entrada: string; distanciaEntrada: number; salida: string | null; distanciaSalida: number | null; minutos: number | null; registroId: string | null };
export type CentroJornada = { id: string; nombre: string; direccion: string; latitud: number | null; longitud: number | null; radio: number; validada?: boolean };
export type EstadoJornada = { practicaId: string; practicaEstado: string; centro: CentroJornada | null; abierta: Jornada | null; recientes: Jornada[]; ahora: string };

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const maybe = (v: unknown, check: (x: unknown) => boolean) => v === null || v === undefined || check(v);
function invalid(): never { throw new ApiError(502, 'La respuesta de asistencia no es compatible. Actualiza la pantalla.'); }

// Identificador de deduplicación; no es una credencial.
export const solicitud = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

export const gpsDisponible = () => Platform.OS !== 'web' || (typeof navigator !== 'undefined' && !!navigator.geolocation);

/** Android: permiso de ubicación precisa y lectura con expo-location. */
async function leerUbicacionNativa(): Promise<Lectura> {
  const Location = await import('expo-location');
  const permiso = await Location.requestForegroundPermissionsAsync();
  if (!permiso.granted) throw new ApiError(0, 'Permite el acceso a tu ubicación en los ajustes del celular para marcar la asistencia.');
  if (!(await Location.hasServicesEnabledAsync())) throw new ApiError(0, 'Activa la ubicación (GPS) del celular e inténtalo de nuevo.');
  try {
    const p = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 25000)),
    ]);
    return { latitud: p.coords.latitude, longitud: p.coords.longitude, precision: p.coords.accuracy ?? 9999 };
  } catch {
    throw new ApiError(0, 'No pudimos obtener tu ubicación. Activa el GPS, acércate a una ventana e inténtalo de nuevo.');
  }
}

/** Lee la ubicación actual del dispositivo con la mayor precisión disponible. */
export function leerUbicacion(): Promise<Lectura> {
  if (Platform.OS !== 'web') return leerUbicacionNativa();
  if (!gpsDisponible()) return Promise.reject(new ApiError(0, 'Este navegador no permite leer la ubicación.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    p => resolve({ latitud: p.coords.latitude, longitud: p.coords.longitude, precision: p.coords.accuracy ?? 9999 }),
    e => reject(new ApiError(0, e.code === 1 ? 'Permite el acceso a tu ubicación en el navegador para marcar la asistencia.'
      : e.code === 3 ? 'La ubicación tardó demasiado. Activa el GPS del celular e inténtalo de nuevo.'
      : 'No pudimos obtener tu ubicación. Activa el GPS e inténtalo de nuevo.')),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }));
}

function jornada(v: unknown, practicaId: string): Jornada {
  if (!object(v) || !text(v.id) || v.practicaId !== practicaId || !['ABIERTA', 'CERRADA', 'ANULADA'].includes(String(v.estado)) || !text(v.entrada) || !num(v.distanciaEntrada)
    || !maybe(v.salida, text) || !maybe(v.distanciaSalida, num) || !maybe(v.minutos, num) || !maybe(v.registroId, text)) invalid();
  return { ...(v as Jornada), salida: (v.salida as string) ?? null, distanciaSalida: (v.distanciaSalida as number) ?? null, minutos: (v.minutos as number) ?? null, registroId: (v.registroId as string) ?? null };
}
function estado(v: unknown, practicaId: string): EstadoJornada {
  if (!object(v) || v.practicaId !== practicaId || !text(v.practicaEstado) || !text(v.ahora) || !Array.isArray(v.recientes)) invalid();
  const c = v.centro;
  if (c !== null && (!object(c) || !text(c.id) || !text(c.nombre) || typeof c.direccion !== 'string' || !maybe(c.latitud, num) || !maybe(c.longitud, num) || !num(c.radio))) invalid();
  return { practicaId, practicaEstado: v.practicaEstado as string, ahora: v.ahora as string, centro: c as CentroJornada | null,
    abierta: v.abierta === null ? null : jornada(v.abierta, practicaId), recientes: (v.recientes as unknown[]).map(j => jornada(j, practicaId)) };
}
const base = (id: string) => `/practicas/${encodeURIComponent(id)}/jornadas`;

export async function getEstadoJornada(s: Session, practicaId: string, signal: AbortSignal) {
  return estado(await request<unknown>(`${base(practicaId)}/estado`, s.token, undefined, signal), practicaId);
}
export async function marcarEntrada(s: Session, practicaId: string, lectura: Lectura, solicitudId: string, signal: AbortSignal) {
  if (s.user.role !== 'ALUMNO') throw new ApiError(403, 'Solo el practicante marca su asistencia.');
  return estado(await request<unknown>(`${base(practicaId)}/entrada`, s.token, { ...lectura, solicitudId }, signal, { method: 'POST', expectedStatus: 200 }), practicaId);
}
export async function marcarSalida(s: Session, practicaId: string, jornadaId: string, lectura: Lectura, descripcion: string, solicitudId: string, signal: AbortSignal) {
  if (s.user.role !== 'ALUMNO') throw new ApiError(403, 'Solo el practicante marca su asistencia.');
  if (!descripcion.trim()) throw new ApiError(400, 'Describe brevemente lo que hiciste en la jornada.');
  return estado(await request<unknown>(`${base(practicaId)}/${encodeURIComponent(jornadaId)}/salida`, s.token, { ...lectura, solicitudId, descripcion: descripcion.trim() }, signal, { method: 'POST', expectedStatus: 200 }), practicaId);
}
export async function anularJornada(s: Session, practicaId: string, jornadaId: string, signal: AbortSignal) {
  return estado(await request<unknown>(`${base(practicaId)}/${encodeURIComponent(jornadaId)}/anular`, s.token, undefined, signal, { method: 'POST', expectedStatus: 200 }), practicaId);
}
export async function fijarUbicacionCentro(s: Session, lectura: Lectura, signal: AbortSignal, origen: 'GPS' | 'MAPA' = 'GPS'): Promise<Centro> {
  if (s.user.role !== 'ALUMNO') throw new ApiError(403, 'Solo el practicante registra la ubicación de su centro.');
  const v = await request<unknown>('/empresa/mine/ubicacion', s.token, { ...lectura, origen }, signal, { method: 'PUT', expectedStatus: 200 });
  if (!object(v) || !text(v.id) || v.practicanteId !== s.user.id || !num(v.latitud) || !num(v.longitud)) invalid();
  return v as Centro;
}
export async function corregirUbicacionCentro(s: Session, empresaId: string, value: { latitud: number | null; longitud: number | null; radio: number }, signal: AbortSignal) {
  if (s.user.role !== 'ADMIN') throw new ApiError(403, 'Solo la coordinación corrige la ubicación.');
  const v = await request<unknown>(`/admin/centros/${encodeURIComponent(empresaId)}/ubicacion`, s.token, value, signal, { method: 'PUT', expectedStatus: 200 });
  if (!object(v) || v.id !== empresaId || !num(v.radio)) invalid();
  return v as Centro;
}

/** Convierte un enlace de Google Maps (también los cortos de "Compartir") o unas coordenadas en un punto. */
export async function resolverMapa(s: Session, texto: string, signal: AbortSignal): Promise<{ latitud: number; longitud: number }> {
  if (!texto.trim()) throw new ApiError(400, 'Pega un enlace de Google Maps o unas coordenadas.');
  const v = await request<unknown>('/empresa/ubicacion/resolver', s.token, { texto: texto.trim().slice(0, 2000) }, signal, { method: 'POST', expectedStatus: 200 });
  if (!object(v) || !num(v.latitud) || !num(v.longitud)) invalid();
  return { latitud: v.latitud as number, longitud: v.longitud as number };
}
export const mapaUrl = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=18/${lat.toFixed(6)}/${lng.toFixed(6)}`;
export const distanciaTexto = (m: number) => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
