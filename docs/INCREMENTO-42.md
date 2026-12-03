# Incremento 42 · Ubicación del centro desde el mapa, con validación del admin

Decisión del usuario (30 nov 2026): además del GPS en el lugar, el alumno puede elegir su centro en un mapa o con un enlace de Google Maps o coordenadas. Esa ubicación queda pendiente hasta que el admin la valide.

## Funcionamiento

- **Alumno** (Más → Centro y supervisor):
  - "Estoy en el centro (GPS)": funciona igual que en el incremento 41 y se valida de inmediato.
  - "Elegir en el mapa":
    - Mapa de OpenStreetMap con Leaflet, sin clave ni costo. Busca la dirección con Nominatim, empezando por la dirección registrada, y toca el punto exacto. Un círculo muestra el radio.
    - El campo "O pega un enlace de Google Maps o las coordenadas" acepta `-16.3988, -71.5369`, enlaces largos (`@lat,lng`, `!3d…!4d…`, `?q=`, `?ll=`, `query=`) y los cortos `maps.app.goo.gl` del botón Compartir. El servidor sigue las redirecciones solo dentro de dominios de Google, para evitar SSRF.
    - "Enviar ubicación para validar" la deja **pendiente de validación**. Mientras no se valide, el alumno puede cambiarla y la pantalla Asistencia avisa que no puede marcar (el servidor responde 409).
- **Admin** (Asignaciones → centro):
  - La fila muestra "Ubicación por validar" y el botón "Revisar y validar ubicación".
  - La pantalla muestra la dirección que registró el alumno, el origen del punto (GPS, mapa o coordinación) y el mapa con el punto y el radio.
  - Puede mover el punto tocando el mapa o pegando un enlace, cambiar el radio y luego "Validar ubicación" o "Corregir y validar ubicación". También puede "Rechazar y borrar ubicación".
  - Todo queda en la auditoría.
- **Datos:**
  - `empresas.ubicacion_origen` (GPS, MAPA o ADMIN) y `ubicacion_validada`.
  - La migración `migrate_jornadas`, ampliada e idempotente, da por validadas las ubicaciones anteriores tomadas con GPS.
- En Android el mapa interactivo no está disponible y se usa el enlace o las coordenadas. La asistencia sigue siendo solo web.

## Verificación

- Backend: `test_jornadas` 8/8:
  - Flujo pendiente → validar → marcar entrada.
  - El alumno puede cambiar la ubicación mientras está pendiente y no después de validada.
  - El admin puede corregirla.
  - Formatos de Google Maps, enlace corto con la redirección simulada (mock) y rechazo de un dominio ajeno.
- Suite completa del backend OK y TypeScript correcto.
- Recorrido real local con la API 8001, Expo 5174 y `ssp_test` (`.expo/dev/verificar-mapa42.cjs`): 6 de 6 comprobaciones y 0 errores de página.
  - El alumno toca el mapa con los mosaicos de OSM cargados y pega un enlace de Google Maps. El punto queda pendiente y la asistencia se bloquea.
  - El admin valida y el alumno marca entrada; después se anula la jornada.
  - Los datos se limpiaron con `limpiar-gps41.py`.
- Nominatim responde con CORS abierto desde el navegador.
- Sin verificar: un enlace corto real `maps.app.goo.gl`, porque no había uno disponible. Si Google cambia la redirección, el mensaje pide copiar las coordenadas.

## Entrega 1.3 (30 nov 2026)

- `migrate_jornadas` se aplicó dos veces sobre `ssp_entrega_20261127` (es idempotente). La API y la web se desplegaron en los mismos enlaces de entrega, con la web `1.3.0-entrega.20261127`. El APK sigue siendo la 1.1.0.
- Recorridos en el enlace público:
  - `verificar-mapa42`: 6 de 6.
  - `verificar-gps41`: 7 de 7 (texto del admin actualizado a "validada").
  - `verificar-entrega36`: 4 roles, 22 pantallas, 0 errores y 0 escrituras académicas.
- Los datos de prueba se limpiaron con `limpiar-gps41.py`.
- Tag `entrega-final-2026-11-27-v1.3.0` en ambos repositorios.

## APK 1.3.0 (versionCode 26)

- **Problema encontrado:** el APK 1.1.0 validaba las horas como números enteros. Desde la 1.2 la API devuelve horas con decimales (minutos/60), así que cualquier jornada GPS o actividad con minutos rompía las pantallas de horas, bitácora y expediente del APK con "respuesta inválida". Se reemplazó por un APK compilado con el código actual.
- **Asistencia GPS en Android:** `leerUbicacion` usa `expo-location` en nativo (permiso de ubicación precisa, servicio activo y tiempo máximo de 25 s). La web sigue usando `navigator.geolocation`.
- **Mapa en Android:** `src/features/centro/map-picker.tsx` usa `react-native-webview` con el mismo Leaflet/OSM (con SRI), búsqueda Nominatim y `postMessage` al tocar.
- `app.json` incluye el plugin `expo-location` y `app.config.js` sube a versionCode 26. Compilado con `.expo/dev/compilar-apk42.ps1`, con las mismas firma y arquitecturas que la 1.1.
- **Comprobado con aapt y descompresión:**
  - versionName 1.3.0 y versionCode 26.
  - Permisos `ACCESS_FINE_LOCATION` y `ACCESS_COARSE_LOCATION`.
  - Clases `RNCWebView` presentes.
  - El bundle apunta a la API de entrega y contiene "Elegir en el mapa".
- **Publicación:**
  - Publicado en `/descargas` como `PracticasCC-1.3.0.apk` (SHA-256 `da422e7b…7febb`, comprobado al descargarlo del enlace público).
  - El APK 1.1.0 ya no está en `/descargas`.
- **Probado en un teléfono real** (3 dic 2026, Xiaomi 22101316UG con Android 14, por ADB, contra la entrega pública):
  - Inicio y Bitácora cargan sin errores.
  - El mapa en WebView carga los mosaicos de OSM y, al tocarlo, marca el punto elegido.
  - El GPS da una lectura de ±13 m. La ubicación se guarda validada.
  - Se marcó la entrada (a 2 m del centro) y la salida, y la jornada de 4 min aparece en Bitácora como "4 min". Esa lectura de horas con decimales era lo que fallaba en la 1.1.
  - Después se limpiaron los datos con `limpiar-gps41.py`.
- **Sigue pendiente:** las notificaciones push en el APK, que requieren un proyecto de Firebase.
