export function quoteUnits(s,d){if(typeof s!=="string"||!Number.isInteger(d)||d<0||d>9||!/^(0|[1-9]\d{0,19})(\.\d{1,9})?$/.test(s))throw Error("Invalid amount");const [a,b=""]=s.split(".");if(b.length>d)throw Error("Too many decimals");const n=BigInt(a)*10n**BigInt(d)+BigInt(b.padEnd(d,"0")||"0");if(n<=0n||n>18446744073709551615n)throw Error("Amount out of range");return n;}

export function displayUnits(n,d){n=BigInt(n);if(n<0n)throw Error("Negative balance");const scale=10n**BigInt(d);return String(n/scale)+(d?"."+String(n%scale).padStart(d,"0"):"");}

export function split(n){if(typeof n!=="bigint"||n<=0n||n>18446744073709551615n)throw Error("Invalid amount");const fee=n/100n;return {gross:n,fee,net:n-fee};}

export function settleTime(p,now,end){const t=Math.min(now,end);if(!Number.isSafeInteger(t)||t<p.last)throw Error("Invalid accounting time");const denominator=3153600000000n;const numerator=p.principal*30n*BigInt(t-p.last)+p.remainder;return {...p,claim:p.claim+numerator/denominator,remainder:numerator%denominator,last:t};}

export function maximumReward(principal,ms){if(principal<0n||!Number.isSafeInteger(ms))throw Error("Invalid reserve");const n=principal*30n*BigInt(Math.max(0,ms));return (n+3153600000000n-1n)/3153600000000n;}

export function assertMinimum(n,priceMicro,decimals,usdScale=1000000n){if(n*priceMicro<20n*usdScale*10n**BigInt(decimals))throw Error("Minimum deposit is 20 USD equivalent");}

export function requestChange(p,kind,n,now,end){const q=settleTime(p,now,end);if(kind==="unstake"){if(now<end||n>q.principal)throw Error("Capital locked or insufficient");q.principal-=n;}else if(kind==="claim"||kind==="compound"){if(n>q.claim||kind==="compound"&&now>=end)throw Error("Rewards unavailable");q.claim-=n;}else throw Error("Unknown request");return q;}

export function checkTransferReceipt(tx,order,cfg){if(!tx?.meta||tx.meta.err!==null||!Number.isSafeInteger(tx.blockTime)||tx.blockTime*1000<order.created-5000||tx.blockTime*1000>order.expires||tx.transaction?.signatures?.[0]!==order.signature)throw Error("Unconfirmed or mismatched receipt");const msg=tx.transaction.message;const addr=x=>typeof x==='string'?x:x?.toBase58?.();if(msg.recentBlockhash!==order.blockhash||addr(msg.accountKeys[0]?.pubkey)!==(order.feePayer||order.authority))throw Error('Transaction does not match prepared blockhash or fee payer');const keys=msg.accountKeys.map(k=>addr(typeof k==="string"?k:k.pubkey));if(!msg.accountKeys.some(k=>addr(k.pubkey)===order.authority&&k.signer===true))throw Error("Authority did not sign");if((tx.meta.innerInstructions||[]).some(x=>x.instructions.length))throw Error("Unexpected inner instruction");const expected=order.transfers.filter(x=>BigInt(x.amount)>0n);if(msg.instructions.length!==expected.length+1)throw Error("Unexpected instruction count");const memo=msg.instructions.at(-1);if(addr(memo.programId)!==cfg.memoProgram||memo.parsed!==order.memo)throw Error("Wrong memo");const delta=new Map(),owners=new Map();const add=(key,n,owner)=>{delta.set(key,(delta.get(key)||0n)+n);if(owner)owners.set(key,owner);};for(let i=0;i<expected.length;i++){const e=expected[i],ins=msg.instructions[i],x=ins.parsed?.info;if(addr(ins.programId)!==cfg.tokenProgram||ins.parsed?.type!=="transferChecked"||x?.mint!==cfg.mint||x.authority!==order.authority||x.source!==e.source||x.destination!==e.destination||x.tokenAmount?.decimals!==cfg.decimals||String(x.tokenAmount?.amount)!==String(e.amount))throw Error("Transfer does not match request");add(e.source,-BigInt(e.amount),e.sourceOwner);add(e.destination,BigInt(e.amount),e.destinationOwner);}for(const [key,n] of delta){const idx=keys.indexOf(key),a=tx.meta.preTokenBalances?.find(b=>b.accountIndex===idx),b=tx.meta.postTokenBalances?.find(b=>b.accountIndex===idx);if(idx<0||!a||!b||[a,b].some(v=>v.mint!==cfg.mint||v.uiTokenAmount?.decimals!==cfg.decimals)||a.owner!==b.owner||owners.has(key)&&a.owner!==owners.get(key)||BigInt(b.uiTokenAmount.amount)-BigInt(a.uiTokenAmount.amount)!==n)throw Error("Token balance delta mismatch");}return true;}

 // 1% of the RIFTX USD notional, charged separately in native SOL.
export function solFeeLamports(units,riftUsdMicro,solUsdMicro,decimals){
 if([units,riftUsdMicro,solUsdMicro].some(x=>typeof x!=='bigint'||x<=0n)||!Number.isInteger(decimals)||decimals<0||decimals>9)throw Error('Invalid fee quote');
 const denominator=100n*solUsdMicro*10n**BigInt(decimals),numerator=units*riftUsdMicro*1000000000n;
 const fee=(numerator+denominator-1n)/denominator;
 if(fee>BigInt(Number.MAX_SAFE_INTEGER))throw Error('SOL fee out of range');
 return fee;
}
export function checkSolFeeReceipt(tx,order,cfg){
 if(!order.solFee||!order.feePayer||order.solFee.source!==order.feePayer||order.solFee.destination!==cfg.treasury||order.solFee.source===order.solFee.destination||!/^\d+$/.test(order.solFee.lamports)||BigInt(order.solFee.lamports)<=0n)throw Error('Invalid SOL fee plan');
 const msg=tx?.transaction?.message,addr=x=>typeof x==='string'?x:x?.toBase58?.();
 if(!msg||msg.instructions.length!==order.transfers.length+2||addr(msg.accountKeys[0]?.pubkey)!==order.feePayer)throw Error('Unexpected SOL fee transaction');
 const signers=msg.accountKeys.filter(k=>k.signer).map(k=>addr(k.pubkey));
 const expectedSigners=[...new Set([order.authority,order.feePayer])];
 if(signers.length!==expectedSigners.length||expectedSigners.some(s=>!signers.includes(s)))throw Error('Wrong transaction signers');
 const ins=msg.instructions[order.transfers.length],x=ins.parsed?.info;
 if(addr(ins.programId)!=='11111111111111111111111111111111'||ins.parsed?.type!=='transfer'||x?.source!==order.solFee.source||x.destination!==order.solFee.destination||!Number.isSafeInteger(x.lamports)||String(x.lamports)!==order.solFee.lamports)throw Error('SOL fee mismatch');
 const keys=msg.accountKeys.map(k=>addr(k.pubkey)),source=keys.indexOf(order.feePayer),dest=keys.indexOf(cfg.treasury),meta=tx.meta;
 if(source<0||dest<0||![meta?.fee,meta?.preBalances?.[source],meta?.postBalances?.[source],meta?.preBalances?.[dest],meta?.postBalances?.[dest]].every(Number.isSafeInteger))throw Error('Invalid SOL balance data');
 const lamports=BigInt(order.solFee.lamports);
 if(BigInt(meta.preBalances[source])-BigInt(meta.postBalances[source])!==lamports+BigInt(meta.fee)||BigInt(meta.postBalances[dest])-BigInt(meta.preBalances[dest])!==lamports)throw Error('SOL balance delta mismatch');
 // Reuse strict token receipt validation, retaining the actual authority signature and
 // original fee payer check above; only the already-verified SOL instruction is removed.
 const tokenMessage={...msg,accountKeys:[...msg.accountKeys],instructions:msg.instructions.filter((_,i)=>i!==order.transfers.length)};
 return checkTransferReceipt({...tx,transaction:{...tx.transaction,message:tokenMessage}},{...order,feePayer:order.feePayer,expires:Number.MAX_SAFE_INTEGER},cfg);
}

 // Decimal USD prices at 10^-12 precision. Never derive fees from floats.
export function usdPricePico(value){
 const m=/^(\d{1,30})(?:\.(\d{1,30}))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(value));
 if(!m)throw Error('Invalid USD price');
 const fraction=m[2]||'',exp=Number(m[3]||0);
 if(Math.abs(exp)>30)throw Error('USD price exponent out of range');
 const shift=12+exp-fraction.length,digits=BigInt(m[1]+fraction);
 const n=shift>=0?digits*10n**BigInt(shift):digits/10n**BigInt(-shift);
 if(n<=0n||n>10n**30n)throw Error('USD price precision unavailable');
 return n;
}
export function encodeSignature(bytes){
 if(!bytes||bytes.length!==64)throw Error('Invalid transaction signature');
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
 let n=0n;for(const b of bytes)n=n*256n+BigInt(b);
 let s='';while(n){s=alphabet[Number(n%58n)]+s;n/=58n;}
 let zero=0;while(zero<bytes.length&&bytes[zero]===0)zero++;
 return '1'.repeat(zero)+s;
}
