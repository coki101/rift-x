import {CONFIG as defaults} from './public/config.js';
import {readFileSync} from 'node:fs';

export const CONFIG = Object.freeze({
  ...defaults,
  // The public config is the single source of truth for the project mint.
  mint: String(defaults.mint || '').trim(),
  stakingProgram: process.env.RIFT_PROGRAM_ID || defaults.stakingProgram,
  stakingAdmin: process.env.RIFT_ADMIN || defaults.stakingAdmin
});
if(process.env.RIFT_MINT && process.env.RIFT_MINT !== CONFIG.mint)console.warn('[RIFT X] RIFT_MINT environment override ignored; use public/config.js');
export const idlPath = process.env.STAKING_IDL_PATH || 'RIFT-X-staking/target/idl/rift_staking.json';
export function stakingConfigured(){
  // The legacy Anchor contract deducts RIFTX fees; it cannot implement native SOL fees.
  if(CONFIG.feeCurrency==='SOL')return false;
  if (!CONFIG.stakingProgram || !CONFIG.stakingAdmin || !CONFIG.mint) return false;
  try { return JSON.parse(readFileSync(idlPath, 'utf8')).address === CONFIG.stakingProgram; }
  catch { return false; }
}
