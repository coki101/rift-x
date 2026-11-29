import {randomBytes,verify} from 'node:crypto';
import {address,walletKey} from '../RIFT-X-callout-verifier/src/core.mjs';

// A separate, single-use challenge scope. A callout/login signature cannot authorize setup.
export function createSetupAuth({allowedWallet,origin,now=Date.now}){
 const challenges=new Map(),sessions=new Map();
 const purge=(map)=>{for(const [k,v] of map)if(v.expires<=now())map.delete(k);};
 const allowed=wallet=>address(wallet)&&wallet===allowedWallet();
 return {
  issue(wallet){
   if(!allowed(wallet))throw Error('Administrator wallet required');
   purge(challenges);if(challenges.size>=30)throw Error('Too many challenges');
   const nonce=randomBytes(24).toString('hex'),expires=now()+120000;
   const message=['RIFT X | PRIVATE VAULT SETUP','Origin: '+origin,'Administrator: '+wallet,'Nonce: '+nonce,'Expires: '+new Date(expires).toISOString(),'Authorizes a temporary setup session only. No token transfer or transaction approval.'].join('\n');
   challenges.set(nonce,{wallet,message,expires});return {nonce,message};
  },
  login({wallet,nonce,signature}){
   const c=challenges.get(nonce);
   if(!c||!allowed(wallet)||c.wallet!==wallet||c.expires<=now())throw Error('Invalid or expired administrator challenge');
   challenges.delete(nonce);
   const sig=Buffer.from(signature||'','base64');
   if(sig.length!==64||!verify(null,Buffer.from(c.message),walletKey(wallet),sig))throw Error('Invalid administrator signature');
   purge(sessions);if(sessions.size>=20)throw Error('Session limit');
   const token=randomBytes(32).toString('hex');sessions.set(token,{wallet,expires:now()+900000});return token;
  },
  session(token){const s=sessions.get(token);if(!s||s.expires<=now()||!allowed(s.wallet)){sessions.delete(token);return null;}return s.wallet;},
  logout(token){sessions.delete(token);}
 };
}
