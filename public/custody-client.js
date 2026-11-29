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
export const recoverCustodyPayout=(wallet,id)=>auth(wallet,'recover-payout',{id});
export const custodyStakeSignature=(wallet,id,wire)=>auth(wallet,'stake-signature',{id,wire});
export const custodyPayoutSignature=(wallet,id,wire)=>auth(wallet,'payout-signature',{id,wire});
async function sdk(){if(!window.solanaWeb3)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/wallet-sdk.js';s.onload=resolve;s.onerror=()=>reject(Error('Wallet SDK unavailable'));document.head.append(s);});return window.solanaWeb3;}
async function checkedTransaction(provider,wallet,order){
 const lib=await sdk();if(provider?.publicKey?.toString()!==wallet)throw Error('Wallet changed');
 if(Date.now()>order.expires||order.feeCurrency!=='SOL'||order.transfers?.length!==1||order.solFee?.source!==wallet||order.feeLamports!==order.solFee.lamports)throw Error('Invalid or expired quote');
 const tx=lib.Transaction.from(Uint8Array.from(atob(order.wire),c=>c.charCodeAt(0)));
 const key=k=>k.toBase58(),[token,fee,memo]=tx.instructions,t=order.transfers[0];
 if(key(tx.feePayer)!==wallet||tx.instructions.length!==3||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(order.tokenProgram)||key(token.programId)!==order.tokenProgram||token.data.length!==10||token.data[0]!==12||token.data[9]!==order.decimals||new DataView(token.data.buffer,token.data.byteOffset,token.data.byteLength).getBigUint64(1,true).toString()!==t.amount||token.keys.length!==4||token.keys.map(k=>key(k.pubkey)).join('|')!==[t.source,order.mint,t.destination,order.authority].join('|'))throw Error('Unexpected token transfer');
 if(key(fee.programId)!=='11111111111111111111111111111111')throw Error('Unexpected fee program');
 const decoded=lib.SystemInstruction.decodeTransfer(fee);
 if(key(decoded.fromPubkey)!==wallet||key(decoded.toPubkey)!==order.solFee.destination||String(decoded.lamports)!==order.feeLamports)throw Error('Unexpected SOL fee');
 if(key(memo.programId)!=='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'||new TextDecoder().decode(memo.data)!=='RIFT-X:'+order.id||memo.keys.length!==1||key(memo.keys[0].pubkey)!==order.authority)throw Error('Unexpected memo');
 return tx;
}
export async function signDeposit(provider,wallet,order){const tx=await checkedTransaction(provider,wallet,order);if(order.authority!==wallet)throw Error('Unexpected deposit authority');const signed=await provider.signTransaction(tx);if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');return btoa(String.fromCharCode(...signed.serialize({requireAllSignatures:true,verifySignatures:true})));}
export async function signPayout(provider,wallet,order){const tx=await checkedTransaction(provider,wallet,order);if(order.authority===wallet)throw Error('Unexpected custody authority');const signed=await provider.signTransaction(tx);if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');return btoa(String.fromCharCode(...signed.serialize({requireAllSignatures:false,verifySignatures:true})));}
