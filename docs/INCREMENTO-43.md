# Incremento 43: prueba del APK 1.3.0 en un teléfono real y dos correcciones de Asistencia

Fecha: 2 de diciembre de 2026.

## Prueba en el teléfono

Xiaomi 22101316UG (HyperOS 2, Android 14, arm64), por USB con adb. El APK 1.3.0 (versionCode 26, SHA-256 `da422e7b…7febb`) se instaló sobre la 1.1.0 conservando los datos (misma firma). Contra la API de la entrega (`ssp_entrega_20261127`) con la cuenta de alumno de revisión:

| Paso | Resultado |
| --- | --- |
| Arranque y versión | Abre sin errores y muestra `1.3.0-entrega.20261127`. |
| Ingreso con contraseña | Correcto. El Inicio carga las horas con decimales (el fallo de la 1.1). |
| Mapa (WebView + Leaflet/OSM) | Carga y, al tocarlo, marca el punto y muestra las coordenadas. No se envió. |
| Permiso de ubicación | Android pide ubicación precisa. Con el GPS del teléfono apagado, la app muestra "Activa la ubicación (GPS) del celular e inténtalo de nuevo". |
| "Usar mi ubicación actual" | Guarda la ubicación del centro como validada. |
| Marcar entrada | Registrada a 6 m del centro. |
| Salida antes de 1 minuto | El servidor la rechaza con "La jornada debe durar al menos 1 minuto". |
| Marcar salida | "Jornada registrada: 1 min", en Jornadas recientes con GPS ✓. |
| Logs | Sin errores de JS ni cierres. |

Después se limpiaron los datos con `.expo/dev/limpiar-gps41.py` (`DATABASE_SCHEMA=ssp_entrega_20261127`): 1 jornada, 1 actividad, 1 historial y la ubicación del centro.

Nota de entorno: en HyperOS, adb solo puede tocar la pantalla con "Depuración USB (ajustes de seguridad)" activada, y el cambio tardó en aplicarse.

## Fallos encontrados y corregidos (`src/features/alumno/attendance.tsx`)

1. **El cronómetro retrocedía.** El desfase con la hora del servidor se recalculaba en cada render con `Date.now()`, así que al escribir la descripción el contador volvía a los segundos de la última respuesta (se vio 00:00:09 → 00:00:02). Ahora el desfase se fija una vez por respuesta (`useMemo` sobre `data`).
2. **Asistencia no se refrescaba al volver.** Tras registrar la ubicación del centro y regresar, seguía diciendo "Falta la ubicación" hasta tocar "Actualizar asistencia". Ahora recarga al recuperar el foco (mismo patrón que Aulas y Mensajes), salvo si hay una operación en curso.

Verificación: `tsc --noEmit` sin errores. Las dos correcciones aún no están en la web publicada ni en el APK; para eso hace falta volver a desplegar y compilar.

## Observado, sin cambiar

- Deslizar el dedo sobre el mapa lo mueve en vez de desplazar la página, igual que en la web. Se desplaza tocando fuera del mapa.

## Otros cambios del día

- Las 4 cuentas de revisión de la entrega tienen contraseñas más simples, a pedido del usuario (ver el archivo privado de accesos de la entrega) (script `.expo/dev/cambiar-claves-revision.py`, fuera de Git). Las 4 entran contra la API pública.
