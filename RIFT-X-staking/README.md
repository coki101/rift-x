# RIFT X — Rift Vault / staking v0.1.0

**Estado: código fuente candidato a pruebas, NO auditado, NO desplegado y sin compilación Rust/SBF verificada. No depositar fondos reales.** La página RIFT-X-v1.0 sigue intacta; este paquete añade el contrato y un adaptador TypeScript para su integración posterior.

## Reglas

- Solana, SPL Token clásico y Token-2022 (solo mint sin extensiones o con MetadataPointer / TokenMetadata). Mint y freeze authorities deben estar revocadas. Se rechazan transfer fees, transfer hooks, permanent delegate, pausable, etc. Verificar el mint real de Pump.fun antes de inicializar.
- Depósito bruto mínimo: equivalente a 20 USDT en $RIFTX, comprobado con un precio publicado por una autoridad independiente. No se deposita USDT. Los depósitos posteriores también deben cumplir el mínimo.
- Comisión del 1% sobre cada depósito, reclamación y retirada de capital, redondeada hacia abajo a la unidad mínima del token. Los depósitos de 20 USDT acreditan aproximadamente 19,80 USDT en tokens. Mostrar bruto/comisión/neto antes de firmar, además de los costes de red. No hay reinversión automática.
- APR base 30%; incremento según los ejemplos aprobados: earnings en USD (centavos) de Pump.fun 0–19.99 → x1, 20 → x2, 30 → x3, 40 → x4. Fórmula max(1, floor(earnings/10)), limitada por max_multiplier obligatorio al inicializar (1–100). El propietario no puede cambiar el límite de un pool existente. El valor real está pendiente de aprobación y presupuesto.
- El tiempo de Solana determina el desbloqueo fijo: 2026-12-05 19:00 UTC, 20:00 CET, Unix 1796497200. Fase I: depósitos y boosts hasta esa fecha. **Decisión provisional de seguridad:** la acumulación termina entonces, se pueden reclamar ganancias y retirar capital indefinidamente; un futuro staking flexible requiere otro pool/programa. No hay retiro anticipado ni administrador capaz de alterar la fecha.
- Recompensas en $RIFTX, lineales, anualizadas sobre principal neto, sin capitalización. Los boosts son prospectivos. Se retienen los residuos fraccionarios de cálculo para que las reclamaciones frecuentes no reduzcan el devengo. APR no garantiza el valor monetario del token.
- Pausar detiene depósitos nuevos, no las reclamaciones ni la retirada al vencer. Las bóvedas de capital/recompensas/comisiones tienen autoridad PDA; no hay instrucción de extracción administrativa del capital.

## Arquitectura

`Pool` PDA: ["pool", mint, admin]. `Position` PDA: ["position", pool, wallet]. Tres token accounts PDA: ["principal", pool], ["rewards", pool], ["fees", pool]. El cliente debe fijar programa, mint, admin y pool legítimos; otra persona puede crear un pool distinto con su propio admin. El programa no es un registro de pools oficiales.

La bóveda de recompensas debe cubrir el peor caso al máximo multiplicador hasta el fin para cada nuevo depósito. La reserva contable se reduce al reclamar. Al retirar capital después del final, se libera el exceso de la reserva de esa posición pero se conserva lo devengado no reclamado. Después del final la tesorería solo puede recuperar recompensa no reservada. No se utiliza el capital de usuarios para pagar recompensas. Los tokens enviados directamente a la bóveda de capital fuera del programa no generan una posición y no tienen recuperación automática.

### Instrucciones

| Instrucción | Firmante | Acción |
|---|---|---|
| initialize | admin | Crea pool y 3 bóvedas, fija autoridades y cap |
| update_price | oracle | Cotización USDT por token, escala 10^12, timestamp con antigüedad máxima 120 s |
| open_position | usuario | Crea posición una vez |
| fund_rewards | financiador | Deposita tokens en reserva |
| stake | usuario | Verifica mínimo, solvencia, fecha y precio; cobra comisión |
| update_boost | verifier | Publica ingresos acumulados, monotónicos; liquida APR anterior |
| claim | usuario | Retira recompensas brutas (0=todas), con min_net |
| unstake | usuario | Retira capital parcial o total (0=todo), después de END |
| pause_deposits | admin | Pausa/reactiva depósitos |
| sweep_fees | treasury | Recoge comisiones acumuladas |
| recover_surplus | treasury | Solo excedente libre de obligaciones y después de END |

## Instalación (Windows: Ubuntu/WSL2)

Usar toolchain fijada Anchor 0.32.1 / Agave 2.3.0; consultar https://www.anchor-lang.com/docs/updates/release-notes/0-32-1 y https://www.anchor-lang.com/docs/installation. Instalar Rust, Solana CLI, AVM, Node 20+ y Python 3 según la documentación. No copiar claves privadas a la web ni al repositorio.

```bash
avm install 0.32.1
avm use 0.32.1
solana --version
anchor --version
# Solo si no existe una wallet local:
# solana-keygen new
npm install
npm run setup:id  # crea la keypair del programa localmente y sincroniza ID en Rust/Anchor.toml
anchor build
cargo test --workspace
npm test
npx tsc --noEmit
anchor test
```

El Program ID original es un identificador de ejemplo sin keypair distribuida. `setup:id` genera una nueva identidad del programa si no existe y modifica ambos archivos. Conservar el keypair generado y controlar la autoridad de actualización. Las pruebas de integración incluidas requieren reloj anterior al 5/12/2026; para probar vencimiento y operaciones posteriores hace falta un harness con control de reloj (LiteSVM o equivalente). El contrato no incluye ningún override del reloj. Generar y conservar Cargo.lock y package-lock.json tras la primera compilación satisfactoria, usar compilaciones reproducibles y auditar el binario.

### Ejemplo de despliegue en Devnet

Solo después de superar compilación y pruebas. No utilizar el mint de mainnet en devnet: son redes distintas. Crear un mint de prueba SPL/Token-2022 y acuñar fondos de prueba antes de revocar la mint authority. Configurar el RPC de pruebas y una wallet financiada con SOL de devnet.

```bash
solana config set --url devnet
anchor deploy --provider.cluster devnet
export ANCHOR_PROVIDER_URL=https://api.devnet.solana.com
export ANCHOR_WALLET=$HOME/.config/solana/id.json
export RIFT_MINT=REEMPLAZAR_MINT_DEVNET
export RIFT_ADMIN=REEMPLAZAR_ADMIN
export RIFT_TOKEN_PROGRAM=REEMPLAZAR_TOKEN_PROGRAM
export RIFT_ORACLE=REEMPLAZAR_ORACLE_PUBLIC_KEY
export RIFT_VERIFIER=REEMPLAZAR_VERIFIER_PUBLIC_KEY
export RIFT_TREASURY=REEMPLAZAR_TREASURY_PUBLIC_KEY
export RIFT_MAX_MULTIPLIER=10  # exclusivamente ejemplo de pruebas
npm run admin -- init
export RIFT_FUND_TOKENS=1000000  # ejemplo; debe existir saldo real de prueba
npm run admin -- fund
# Con wallet autorizada ORACLE, cotización de prueba:
export ANCHOR_WALLET=/ruta/segura/oracle-keypair.json
export RIFT_PRICE_USDT=0.0002
export RIFT_PRICE_OBSERVED_AT=$(date +%s)
npm run admin -- price
# Con wallet autorizada VERIFIER, después de que el usuario abra su posición:
export ANCHOR_WALLET=/ruta/segura/verifier-keypair.json
export RIFT_USER=REEMPLAZAR_USER_PUBLIC_KEY
export RIFT_VERIFIED_USD=30.00
npm run admin -- boost
```

Las dos últimas operaciones manuales son únicamente ejemplos para pruebas, NO son una verificación real de Pump.fun ni un oráculo de producción. El cliente y el script usan el IDL generado en `target/idl/rift_staking.json`. No hay autorización ni acceso a datos reales de callouts en este paquete.

## Integración frontend existente

La web existente usa módulos ES sin bundler; `client/index.ts` requiere un bundler (Vite/esbuild) y dependencias npm instaladas para producir código de navegador. Copiar el IDL generado, configurar RPC/Program ID/Mint/Admin/Token Program y crear AnchorProvider con adaptador Phantom. No activar los botones reales hasta verificar todas estas condiciones.

```ts
const client = new RiftClient(provider, idl, programId, mint, admin, tokenProgram);
const {pool, position} = await client.state();
const gross = parseUnits(inputAmount, decimals);
const commission = fee(gross);
// Mostrar gross, commission, gross-commission y coste de red; solicitar confirmación explícita.
const tx = await client.buildStake(gross);
// SOLO tras confirmación del usuario y simulación correcta:
// await provider.sendAndConfirm(tx);
```

Para reclamar, estimar el monto disponible con `estimateClaim(position, chainTime)`; usar cantidad exacta y confirmar bruto/neto. Los cambios de saldo y la confirmación deben refrescarse desde on-chain. La estimación local no sustituye al cálculo del contrato. No mostrar datos ficticios como reales. El `stakingProgram` de public/config.js permanece vacío hasta que exista un programa desplegado y auditado. Cambiar `maxMultiplier` de la web al límite on-chain. El gráfico de precio debe usar datos reales independientes del oráculo.

## Verificador Pump.fun / Oracle: trabajos obligatorios

1. Autenticar usuario mediante firma de un nonce de wallet, asociar su perfil de Pump.fun a la wallet y verificar atribución real de recompensas al mint RIFTX. No contar volumen de compra ni un simple ingreso USDC que no esté atribuido. Confirmar API, permisos y términos de uso.
2. Almacenar cada evento verificado con identificador único (mint, recompensa/evento, wallet), conservar evidencia, esperar finalización, deduplicar y calcular total acumulado; no aceptar montos del navegador. La autoridad verifier firma únicamente la cifra agregada validada. El programa impide disminuir el total; si hay correcciones de datos se requiere procedimiento operativo adicional.
3. Cotización USDT por token a partir de fuentes líquidas y verificables, controles de liquidez/TWAP/desviación, detección de datos desactualizados; publicar continuamente con timestamp de observación. El contrato confía en ese signer (no es un oráculo descentralizado). Cuando falta precio, bloquea nuevos depósitos, no las salidas.
4. Separar claves de oráculo y verificador; custodiar en servicio protegido con autorización, registros, límites y alertas. Admin y treasury preferiblemente multisig (verificar compatibilidad signer vía CPI). Mantener autoridad de upgrade bajo gobernanza/multisig o revocarla tras auditoría; una autoridad de upgrade comprometida puede cambiar el programa.
5. Definir financiación y cap, auditoría independiente, pruebas con mint real, pruebas de tiempo, simulación de insolvencia/DoS, extensiones Token-2022 y condiciones de cuenta. Revisar requisitos regulatorios, consentimiento y transparencia de incentivos y comisiones.

## Pruebas y limitaciones

Ejecutadas aquí: seis pruebas de referencia JavaScript BigInt, incluidas 500 secuencias pseudoaleatorias; sintaxis de shell y TypeScript (transpilación sin resolución de dependencias). Incluidas pero no ejecutadas: pruebas Rust, integración local con SPL clásico y Token-2022. No hay Rust/Cargo, Anchor CLI, Solana CLI ni dependencias locales de Node para la compilación completa. No se ha generado binario SBF ni IDL, y no se ha desplegado ningún contrato. Ver TEST-RESULTS.txt. No utilizar en mainnet hasta finalizar las comprobaciones y la auditoría.
