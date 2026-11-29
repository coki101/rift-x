import {WALLET_CONFIG} from './wallets.config.mjs';
import {address} from '../RIFT-X-callout-verifier/src/core.mjs';

// Keep one complete configuration source; reject partial or conflicting values.
export function resolveWallets(env=process.env,config=WALLET_CONFIG){
  const names=['principal','rewards','treasury'];
  const keys=['RIFT_PRINCIPAL_WALLET','RIFT_REWARDS_WALLET','RIFT_TREASURY_WALLET'];
  const clean=value=>{
    if(value===undefined||value===null)return '';
    if(typeof value!=='string')throw Error('Wallet configuration must contain public address strings');
    return value.trim();
  };
  const file=names.map(name=>clean(config[name]));
  const environment=keys.map(name=>clean(env[name]));
  const fromFile=file.some(Boolean);
  const values=fromFile?file:environment;
  if(!values.every(Boolean))throw Error('Configure all three custody wallet addresses in custody/wallets.config.mjs or environment variables');
  if(fromFile&&environment.some((v,i)=>v&&v!==file[i]))throw Error('Conflicting custody wallet configuration: remove or align the environment variables');
  if(!values.every(address)||new Set(values).size!==3)throw Error('Three valid, distinct Solana public wallet addresses required');
  return Object.freeze(Object.fromEntries(names.map((name,i)=>[name,values[i]])));
}
