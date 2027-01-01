# Project memory

## Product intent & audience

- Juego de gestión/estrategia con edificios sobre un planeta, minijuegos y economía de recursos.
- Accesible vía web y mini-app de Telegram; requiere registro/login (con modo invitado local).
- Dominio desplegado: `ace.alienflow.space` (debe estar en la lista de orígenes permitidos del servidor).

## Brand personality & voice

- Comunicación directa y honesta: reportar estado real, qué falta y qué está bloqueado.
- Tono conversacional en español.
- El usuario es sensible al consumo de créditos y frustrado con fallos persistentes (login web, Telegram, registro); priorizar soluciones verificables y avisos claros de bloqueos de plataforma.

## Visual design & UX direction

- Frontend 3D (Three.js + React): modelos 3D de edificios sobre un planeta; UI en paneles con slots numerados (2–12).
- Mina: minijuego de taps con stamina/turbo, música ambiental y botón de silencio; botón SHOP integrado.
- Games Hub: selección de minijuegos y boosts por edificio; todos los minijuegos con efectos de sonido.
- Riesgo conocido: pantalla negra/crash si se pasan props `undefined` desde `useGameState` a componentes hijos.

## Decisions, constraints & rationale

- **Arquitectura:** Backend con `buildings.ts` y migraciones SQL; estado frontend centralizado en `useGameState`.
- **Contenido:** 11 edificios (slots 2–12); 8 minijuegos (4 iniciales + Tower Defense, Tech Puzzle, Neon Racer, Power Grid); 3 recursos (minerales, datos, influencia).
- **Estado de implementación (build OK):**
  - Neon Racer y Power Grid: ✅ implementados.
  - Sonido en 8 minijuegos + música en mina: ✅.
  - Tienda de energía: ✅ (6 ítems: recarga stamina, turbo, regeneración, pico, escudo, skin); cobro en servidor para cuentas, local para invitados.
  - Login web: reimplementado — el servidor hace registro/login directamente (sin depender de claves del navegador).
  - Edificios 7–12, Tower Defense, Tech Puzzle, conexión frontend de economía y Games Hub con boosts: backend ✅, frontend ❌.
- **CORS:** se corrigió la omisión del dominio `ace.alienflow.space` en orígenes permitidos.
- **Bloqueo de plataforma:** el despliegue reporta éxito pero los cambios no se propagan (endpoint de prueba devolvía "no encontrada"); el login web y la tienda no quedan vivos hasta que el deploy se active. Es un problema de la plataforma, no del código.
- Las funciones de minijuegos referenciadas por `Index.tsx` (`gameResources`, `fetchGameResources`, `buyGameBuilding`) pueden no existir en `useGameState` — verificar antes de tocar esa pantalla.

## Open questions & assumptions

- El usuario reporta que siguen fallando el modo Telegram y las funciones con registro — re-verificar tras confirmar que el despliegue se propagó.
- El usuario menciona capturas y referencias externas (mejoras a la mina, otros juegos) que no llegaron al contexto; pedir re-adjuntarlas antes de implementar esas mejoras.
- Se asume backend/migraciones correctos; el trabajo pendiente principal es frontend y despliegue.
- Pendiente priorizar: edificios nuevos, minijuegos faltantes, conexión de recursos, o los tres.
- Presupuesto restante del usuario: ~109k créditos; evitar trabajo redundante y costes innecesarios.