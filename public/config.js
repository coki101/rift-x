// Public configuration. Never place private keys or API secrets here.
export const CONFIG = Object.freeze({
  name: 'RIFT X', symbol: 'RIFTX', mint: '', // Fill ONLY after the real RIFTX token is created,
  links: { pumpfun: '', x: '', telegram: '' },
  unlockAt: '2026-12-05T19:00:00Z',
  minimumUSDT: 20, baseAPR: 30, boostStepUSD: 10, feeBps: 100, feeCurrency: 'SOL',
  // Set only after validating funding and deploying an audited staking program.
  maxMultiplier: null,
  stakingProgram: '', stakingAdmin: '',
  refreshMs: 30000
});
