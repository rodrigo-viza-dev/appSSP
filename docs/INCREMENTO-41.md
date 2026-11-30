# Incremento 41 · Asistencia por GPS y bitácora con minutos

Decisiones del usuario (29 nov 2026):
- Se marca entrada y salida para llevar el control de horas.
- Se exige estar dentro de un radio del centro; fuera de él el registro se bloquea.
- El alumno registra la ubicación del centro estando allí; después solo la coordinación la corrige.
- El radio es de 150 m por defecto y el admin lo ajusta por centro, entre 50 y 1000 m.
- La salida crea una actividad en la bitácora pendiente de validación.
- La bitácora guarda minutos: una jornada de 59 min no se redondea a 0 h.
- Se usa la versión web, que es lo más simple para presentar.

## Funcionamiento

- **Ubicación del centro.** Se registra en Más → Centro y supervisor → "Usar mi ubicación actual". La app muestra la precisión y el enlace al mapa, y pide confirmar. Rechaza lecturas con precisión peor que ±100 m. Una vez guardada, el alumno ya no puede cambiarla (409).
- **Asistencia.** Se abre desde la tarjeta "Asistencia" de Inicio (`/alumno/inicio/asistencia`).
  - Muestra un cronómetro y el botón "Marcar entrada". Mientras la jornada está abierta, pide "¿Qué hiciste en esta jornada?" y ofrece "Marcar salida" y "Anular jornada".
  - Lista las jornadas recientes con el sello "GPS ✓".
  - Si el alumno está fuera del radio, el mensaje dice la distancia, por ejemplo "Estás a 1.2 km de… Debes estar a menos de 150 m".
- **Hora.** La pone el servidor, no el celular. La ubicación solo se lee al marcar; no se sigue el recorrido.
- **Salida.** Calcula los minutos exactos y crea el registro `h-<jornada>` en la bitácora como PENDIENTE, con historial y auditoría `JORNADA_GPS`.
- **Supervisor.** Cada actividad muestra "GPS ✓ · entrada a X m, salida a Y m" o "Registro manual". El alumno ve la misma evidencia en el detalle de la actividad.
- **Admin.** En Asignaciones → centro, ve si la ubicación está registrada, la abre en el mapa y entra a "Ubicación y radio de asistencia" para cambiar el radio o borrar la ubicación.
- **Bitácora con minutos.**
  - `registro_horas.horas` y `practicas.horas_acumuladas` pasan a `double precision`.
  - La API agrega `minutos` y acepta `minutos` (duración total) al registrar o corregir. `horas` entero sigue aceptándose para el APK 1.1.
  - La app muestra "4 h 30 min", "59 min" u "8 h" en la bitácora, Inicio, el expediente, las metas de horas, el supervisor y el docente. El formulario manual tiene campos de horas y minutos.
  - El PDF del expediente, los avisos y la auditoría usan el mismo formato.

## Backend (rama `desarrollo/post-presentacion-2026-10-23`)

- `app/routers/jornadas.py`:
  - `PUT /empresa/mine/ubicacion`
  - `PUT /admin/centros/{id}/ubicacion`
  - `GET /practicas/{id}/jornadas/estado`
  - `POST /practicas/{id}/jornadas/entrada`
  - `POST /practicas/{id}/jornadas/{jornadaId}/salida`
  - `POST /practicas/{id}/jornadas/{jornadaId}/anular`
  - La distancia se calcula con haversine. Las solicitudes son idempotentes por `solicitudId`.
- Tabla `jornadas` y columnas `latitud`, `longitud`, `radio_m`, `ubicacion_fecha` y `ubicacion_por` en `empresas`.
- Migración idempotente `python -m app.db.migrate_jornadas`:
  - Convierte las horas a double precision, activa RLS y revoca el acceso a `anon` y `authenticated`.
  - Crea un índice único para que haya una sola jornada abierta por práctica.
  - **Aplicada en `ssp_test`**, ejecutada dos veces. **No aplicada todavía en `ssp_entrega_20261127`.**
- Corrección hallada en la prueba real: en PostgreSQL hay que insertar la actividad antes de enlazarla a la jornada (FK). SQLite no lo detectaba.

## Verificación

- Backend: `test_jornadas` 6/6 (radio, precisión, ubicación fija, idempotencia, 59 min exactos, anulación y horas manuales con minutos) y la suite completa 124/124.
- TypeScript correcto.
- Recorrido real local con la API 8001 y Expo 5174 sobre `ssp_test`, en Chromium con ubicación simulada (`.expo/dev/verificar-gps41.cjs`). 7 comprobaciones y 0 errores de página:
  - Se registra la ubicación del centro.
  - La entrada se bloquea a 1,2 km.
  - Se marca entrada a 44 m y salida tras 1 min.
  - La actividad aparece en la bitácora.
  - El supervisor ve el sello GPS.
  - El admin ve la ubicación y el radio.
- Los datos de prueba se retiraron con `.expo/dev/limpiar-gps41.py`. La auditoría se conserva.

## Límites

- Un navegador o un celular con ubicación falsificada puede engañar al GPS. El servidor solo controla la distancia, la precisión y la hora.
- En el APK la pantalla indica que se use la web, porque no incluye `expo-location`.
- Si el alumno olvida marcar la salida, debe anular la jornada (o esperar a que supere 24 h) y registrar la actividad manualmente.

## Entrega 1.2 (mismo enlace, 30 nov 2026)

- Con autorización del usuario, `migrate_jornadas` se aplicó en `ssp_entrega_20261127` (es la misma base que usa la API de la entrega, comprobado sin imprimir credenciales). Se ejecutó dos veces para confirmar que es idempotente.
- API `practicascc-api-entrega-27nov-2026` publicada con el código del commit `32226eb`.
- Web `practicascc-entrega-27nov-2026` publicada con la versión `1.2.0-entrega.20261127`, adjuntos de hasta 4 MB y el mismo Client ID de Google. Se conservan `/descargas` y el APK 1.1.0, que no tiene GPS.
- Verificación en el enlace público:
  - Recorrido GPS (`verificar-gps41.cjs` con `SSP_WEB_URL`): 7 de 7 comprobaciones. Después se limpiaron los datos de prueba, así que el centro de la cuenta alumno vuelve a estar "por registrar" para la demostración.
  - Recorrido de 4 roles (`verificar-entrega36.cjs`): 22 pantallas, 0 errores, 0 errores 5xx y 0 escrituras académicas.
- Etiqueta `entrega-final-2026-11-27-v1.2.0` en ambos repositorios.
