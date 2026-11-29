import {CONFIG as defaults} from './public/config.js';
import {readFileSync} from 'node:fs';

export const CONFIG = Object.freeze({
  ...defaults,
  mint: process.env.RIFT_MINT || defaults.mint,
  stakingProgram: process.env.RIFT_PROGRAM_ID || defaults.stakingProgram,
  stakingAdmin: process.env.RIFT_ADMIN || defaults.stakingAdmin
});
export const idlPath = process.env.STAKING_IDL_PATH || 'RIFT-X-staking/target/idl/rift_staking.json';
export function stakingConfigured(){
  if (!CONFIG.stakingProgram || !CONFIG.stakingAdmin || !CONFIG.mint) return false;
  try { return JSON.parse(readFileSync(idlPath, 'utf8')).address === CONFIG.stakingProgram; }
  catch { return false; }
}
