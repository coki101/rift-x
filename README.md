# RIFT X — The End Is The Beginning

Implementación responsive del mockup aprobado. HTML/CSS/JavaScript modular y servidor Node.js nativo (sin dependencias externas). La interfaz está en inglés.

## Arranque local (Windows / macOS / Linux)

Requiere Node.js 20 o posterior. Descomprime el ZIP, abre una terminal en la carpeta `RIFT-X` y ejecuta:

```powershell
npm start
```

Abre http://localhost:3000. No se necesita `npm install`. Para inspeccionar las tarjetas con valores de ejemplo claramente identificados: http://localhost:3000/?preview=1. Para modo desarrollo: `npm run dev`. Para ejecutar las pruebas: `npm test`.

## Configuración de lanzamiento

Edita `public/config.js`: `mint` (contrato real SPL), `links.pumpfun`, `links.x`, `links.telegram`. Solscan se construye automáticamente desde el mint. El servidor utiliza la variable de entorno `SOLANA_RPC_URL` para el RPC (por defecto el público de Solana). No guardes claves privadas en el frontend.

El contador termina el 5 de diciembre de 2026 a las 19:00 UTC (20:00 CET). La misma fecha se usa en los dos contadores. El frontend muestra el estado desbloqueado al llegar la fecha; no sustituye un bloqueo on-chain.

## Funcionalidades y límites

- Navegación responsive y anclas, contador de tiempo real, dossiers interactivos, copia de direcciones, enlaces externos, animación CSS y modo de vista previa explícito.
- Conexión Phantom mediante proveedor inyectado; lectura del saldo SPL a través de RPC y cotización USD de DexScreener cuando se configura el mint. La equivalencia de 20 USDT se estima a partir de USD en esta versión, no es un oráculo USDT on-chain.
- Fórmula provisional: `max(1, floor(earningsUSD / 10))`; 20 USD → x2 → 60%, 30 → x3 → 90%. Falta confirmar si el incremento indicado de 2 USD era intencional. APR sin garantía. No hay un máximo confirmado.
- Depósito mínimo de 20 USDT equivalentes antes de comisión. El 1% se descuenta del depósito bruto para calcular capital neto, y se muestra en el resumen. Recompensas previstas en $RIFTX, capital bloqueado hasta la fecha, claim independiente.
- **No existe un programa de staking desplegado en esta entrega**. Stake, Claim y Unstake abren vistas de revisión/estado, no firman ni transfieren tokens. Configurar `stakingProgram` no los habilita por sí solo: faltan el contrato auditado, IDL, adaptador de transacciones y tesorería prefinanciada.
- **No se ha integrado una fuente autorizada de ingresos de Pump.fun por usuario y token**. El leaderboard real queda vacío, y no se atribuyen ingresos ficticios en modo normal. El contrato deberá validar las ganancias mediante un mecanismo autenticado, evitar duplicados, limitar APR y gestionar los cambios de forma no retroactiva.
- La referencia de origen tiene 724 × 2172 px. Los personajes son imágenes recortadas de esa maqueta y no modelos 3D independientes ni recursos 4K. La composición reproduce sus colores, imágenes, secciones y proporciones, pero no es pixel-perfect. Los efectos actuales son CSS.
- Los expedientes representan ficción del universo propio, no filtraciones confirmadas. El proyecto es independiente de Epic Games. El ticker, enlaces y token son provisionales.

## Deploy en Render / servidor Node

Build command: `npm install` (no dependencias); Start command: `npm start`. El servidor escucha en `0.0.0.0` y respeta `PORT`. `render.yaml` incluye la configuración. HTTPS obligatorio para producción y conexión segura con Phantom. No habilitar transacciones con dinero real antes de auditoría, verificación de fuentes y pruebas en devnet.

## Pruebas

`npm test` valida umbrales de boost, expiración del contador, depósito mínimo, comisiones y formato básico de direcciones. El servidor fue comprobado con peticiones HTTP locales. Prueba de interfaz Chromium mediante HTML/JS y recursos locales embebidos (el navegador del entorno bloquea navegación de red): tamaños 1440 y 390 px, sin desbordamiento horizontal, diálogo de stake, diálogo de claim, dossier, modo preview y navegación móvil. No se probó Phantom real, API externa ni transacciones on-chain.

### Integrated vault and callout verification
Run npm install and npm start from the project root (Node 22). The visual site and callout routes share the same origin. Configure public/config.js with the deployed mint, stakingProgram and stakingAdmin. Supply the matching Anchor-generated IDL at RIFT-X-staking/target/idl/rift_staking.json or set STAKING_IDL_PATH. Use SOLANA_RPC_URL for the deployment network. Initialize and fund the pool and maintain its price oracle using the staking module instructions.

Set WEB_ORIGIN to the exact site origin and RIFT_MINT to the same mint. Supply the verifier environment settings from RIFT-X-callout-verifier/.env.example to the root server process. A signed message proves wallet ownership. Payout attribution requires signed settlement records and finalized receipts. The verifier displays eligibility. Publishing an on-chain boost remains a separate authorized operation documented in the verifier module.

Stake uses the entered amount. Claim and unstake review the available rewards or entire principal respectively. The modal displays the exact gross amount, fee and net tokens. Phantom submits the signed transaction. Dashboard balances refresh periodically.
