// Real custody client. The wallet only signs the login message and exact deposit transaction.
let session=null;
export function clearCustody(){session=null;}
export function hasCustody(wallet){return session?.wallet===wallet;}
async function request(path,data,token){
 const headers={};if(data!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 const r=await fetch('/api/custody/'+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(60000)});
 const result=await r.json();if(!r.ok){const e=Error(result.error||'Custody unavailable');e.status=r.status;throw e;}return result;
}
export async function custodyLogin(provider){const wallet=provider?.publicKey?.toString();if(!wallet)throw Error('Connect Phantom first');const c=await request('challenge',{wallet});const signed=await provider.signMessage(new TextEncoder().encode(c.message),'utf8');if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');const r=await request('login',{wallet,nonce:c.nonce,signature:btoa(String.fromCharCode(...signed.signature))});if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');session={wallet,token:r.token};return r.position;}
async function auth(wallet,path,data){if(!hasCustody(wallet))throw Error('Sign in first');try{return await request(path,data,session.token);}catch(e){if(e.status===401)clearCustody();throw e;}}
export const custodyPosition=wallet=>auth(wallet,'position');
export const custodyOrder=(wallet,id,kind,amount)=>auth(wallet,'order',{id,kind,amount});
export const custodyReceipt=(wallet,id,signature)=>auth(wallet,'receipt',{id,signature});
export async function signDeposit(provider,wallet,wire){if(!window.solanaWeb3)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/wallet-sdk.js';s.onload=resolve;s.onerror=()=>reject(Error('Wallet SDK unavailable'));document.head.append(s);});if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');const tx=window.solanaWeb3.Transaction.from(Uint8Array.from(atob(wire),c=>c.charCodeAt(0)));const result=await provider.signAndSendTransaction(tx);return result.signature;}
