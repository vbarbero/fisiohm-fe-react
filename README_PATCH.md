# Patch WeekView: botón '+' por día (sin hora)

## Archivos incluidos
- `src/features/agenda/views/WeekView.tsx`

## Cambios
- Añadido botón `+` en la cabecera de cada día (L-V) para crear una cita con **solo fecha** (sin hora).
- El callback `onCreateAppointment` ahora acepta `hour` y `room` como opcionales.
- Se mantiene el botón `+` por slot (día+hora+sala) para acceso rápido.

## Integración
En `AgendaPage`, al abrir el modal:
- Si `preset.hour` es `undefined` => fecha preseleccionada, hora vacía.
- Si `preset.hour` tiene valor => fecha y hora preseleccionadas.
