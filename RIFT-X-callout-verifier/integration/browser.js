// Use from a user-initiated button only. No signing of transactions or approvals.
export async function verifyCallouts(provider,baseUrl='http://localhost:3001'){
 const wallet=provider?.publicKey?.toString();if(!wallet)throw Error('Connect Phantom first');
 const post=async(path,payload)=>{const r=await fetch(baseUrl+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Callout verification unavailable');return r.json();};
 const challenge=await post('/api/callouts/challenge',{wallet});
 const signed=await provider.signMessage(new TextEncoder().encode(challenge.message),'utf8');
 if(provider.publicKey?.toString()!==wallet)throw Error('Wallet changed');
 const signature=btoa(String.fromCharCode(...signed.signature));
 return post('/api/callouts/verify',{wallet,nonce:challenge.nonce,signature});
}
