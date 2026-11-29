// Public configuration. Never place private keys or API secrets here.
export const CONFIG = Object.freeze({
  name: 'RIFT X', symbol: 'RIFTX', mint: '5Xh7zwR5KgKMXwaN74DpCCnuUrKD9jvU7RGxe9fkpump', // Fill ONLY after the real RIFTX token is created,
  links: { pumpfun: 'https://pump.fun/callouts/5Xh7zwR5KgKMXwaN74DpCCnuUrKD9jvU7RGxe9fkpump/af430f26-1df3-41fd-9d37-3db193a71ae7', x: 'https://x.com/riftX_fornite', telegram: '' },
  unlockAt: '2026-12-05T19:00:00Z',
  minimumUSDT: 20, baseAPR: 30, boostStepUSD: 10, feeBps: 100, feeCurrency: 'SOL',
  // Set only after validating funding and deploying an audited staking program.
  maxMultiplier: null,
  stakingProgram: '', stakingAdmin: '',
  refreshMs: 30000
});
