// The off-chain service never requests a transfer or token approval.
let session=null;
export function clearOffchainSession(){session=null;}
async function request(path,data,token){
 const headers={};if(data!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 const r=await fetch('/api/offchain/'+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 const result=await r.json();if(!r.ok){const e=Error(result.error||'Service unavailable');e.status=r.status;throw e;}return result;
}
export async function loginOffchain(provider){
 const wallet=provider?.publicKey?.toString();if(!wallet)throw Error('Connect Phantom first');
 const c=await request('challenge',{wallet});
 const signed=await provider.signMessage(new TextEncoder().encode(c.message),'utf8');
 if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');
 const r=await request('login',{wallet,nonce:c.nonce,signature:btoa(String.fromCharCode(...signed.signature))});
 if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');
 session={wallet,token:r.token};return r.position;
}
export function hasOffchainSession(wallet){return session?.wallet===wallet;}
export async function offchainPosition(wallet){if(!hasOffchainSession(wallet))throw Error('Sign in first');try{return await request('position',undefined,session.token);}catch(e){if(e.status===401)clearOffchainSession();throw e;}}
export async function offchainOperation(wallet,kind,amount,requestId){if(!hasOffchainSession(wallet))throw Error('Sign in first');return request('operation',{kind,amount,requestId},session.token);}

export async function calloutVolume(wallet,data){if(!hasOffchainSession(wallet))throw Error('Sign in first');try{return await request('volume',data,session.token);}catch(e){if(e.status===401)clearOffchainSession();throw e;}}
