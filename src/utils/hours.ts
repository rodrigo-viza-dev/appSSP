// Las horas llegan con fracción (minutos exactos / 60) desde el incremento 41.
export const hoursAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export const toMinutes = (hours: number) => Math.round((hours || 0) * 60);
export const sameHours = (a: number, b: number) => toMinutes(a) === toMinutes(b);

/** 4.5 → "4 h 30 min"; 0.9833 → "59 min"; 8 → "8 h". */
export function formatHours(hours: number, minutes?: number) {
  const total = minutes ?? toMinutes(hours);
  const h = Math.floor(total / 60), m = total % 60;
  if (h && m) return `${h} h ${m} min`;
  return h ? `${h} h` : `${m} min`;
}

/** Duración de un cronómetro en HH:MM:SS. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join(':');
}
