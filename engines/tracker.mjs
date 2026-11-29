import {readFile} from 'node:fs/promises';
import {createPublicKey} from 'node:crypto';
import {resolve} from 'node:path';
import {config,USDC,checkReceipt,validateStatement,rpcTransaction} from '../RIFT-X-callout-verifier/src/core.mjs';
import {accrue,boost} from './math.mjs';
// Read-only discovery; an on-chain transfer is never sufficient attribution.
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
async function rpc(c,method,params){const r=await fetch(c.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('RPC unavailable');const d=await r.json();if(d.error)throw Error('RPC error');return d.result;}
export async function discover(c,wallet){
 if(!c.sources.length)return [];
 const accounts=await rpc(c,'getTokenAccountsByOwner',[wallet,{mint:USDC},{encoding:'jsonParsed',commitment:'finalized'}]);
 const seen=new Set(),out=[];
 for(const a of accounts.value.slice(0,5)){
 const list=await rpc(c,'getSignaturesForAddress',[a.pubkey,{limit:25,commitment:'finalized'}]);
 for(const x of list){
 if(x.err||seen.has(x.signature)||!x.blockTime||x.blockTime*1000<c.start||x.blockTime*1000>=c.end)continue;
 seen.add(x.signature);
 const tx=await rpcTransaction(c,x.signature);if(!tx?.meta||tx.meta.err!==null)continue;
 const keys=tx.transaction.message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey);
 const ins=[...tx.transaction.message.instructions,...(tx.meta.innerInstructions||[]).flatMap(i=>i.instructions)];
 for(const i of ins){const v=i.parsed?.info;if(i.programId!==TOKEN||!['transfer','transferChecked'].includes(i.parsed?.type)||!v||!c.sources.includes(v.source)||!tx.meta.postTokenBalances?.some(b=>keys[b.accountIndex]===v.destination&&b.owner===wallet&&b.mint===USDC))continue;
 const item={tx:x.signature,amountMicro:String(v.amount??v.tokenAmount?.amount),observedAt:Date.now()};
 try{const n=checkReceipt(tx,item,wallet,c);if(n>0n)out.push({signature:x.signature,amount:String(n)});}catch{/* mixed or ambiguous receipts remain uncredited */}
 }
 }
 }
 return out;
}
async function attributed(c,wallet){
 if(!c.settlementApproved||!c.keyFile||!c.cap)return null;
 const envelope=JSON.parse(await readFile(resolve(c.dir,wallet+'.json'),'utf8'));
 const key=createPublicKey(await readFile(c.keyFile));
 const p=validateStatement(envelope,wallet,c,key);
 const receipts=[];
 for(const i of p.items){const n=checkReceipt(await rpcTransaction(c,i.tx),i,wallet,c);receipts.push({signature:i.tx,amount:String(n),calloutId:i.calloutId});}
 return receipts;
}
export function startTracker(pool,mint,end){
 const c=config({...process.env,RIFT_MINT:mint});let active=false,cursor='';
 async function cycle(){
 if(active)return;active=true;let db;
 try{
 db=await pool.connect();const lock=await db.query('SELECT pg_try_advisory_lock(72631851) AS ok');if(!lock.rows[0].ok)return;
 if(await rpc(c,'getGenesisHash',[])!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')throw Error('Wrong network');
 const list=await db.query('SELECT wallet FROM rift_test_positions WHERE wallet>$1 ORDER BY wallet LIMIT 10',[cursor]);
 if(!list.rowCount){cursor='';return;}
 for(const {wallet} of list.rows){cursor=wallet;
 let status=c.sources.length?'SCAN_COMPLETE':'PAYOUT_SOURCE_NOT_CONFIGURED';
 try{
 const candidates=await discover(c,wallet);
 for(const x of candidates)await db.query("INSERT INTO rift_callout_receipts(signature,wallet,amount_micro,status) VALUES($1,$2,$3,'PENDING_ATTRIBUTION') ON CONFLICT DO NOTHING",[x.signature,wallet,x.amount]);
 if(candidates.length)status='PENDING_ATTRIBUTION';
 let verified=null;try{verified=await attributed(c,wallet);}catch{status='ATTRIBUTION_UNAVAILABLE';}
 if(verified!==null){
 await db.query('BEGIN');try{
 const r=await db.query('SELECT * FROM rift_test_positions WHERE wallet=$1 FOR UPDATE',[wallet]),row=r.rows[0];
 for(const x of verified){
 const result=await db.query("INSERT INTO rift_callout_receipts(signature,wallet,amount_micro,status,callout_id) VALUES($1,$2,$3,'VERIFIED',$4) ON CONFLICT(signature) DO UPDATE SET status='VERIFIED',callout_id=EXCLUDED.callout_id WHERE rift_callout_receipts.wallet=EXCLUDED.wallet AND rift_callout_receipts.amount_micro=EXCLUDED.amount_micro RETURNING signature",[x.signature,wallet,x.amount,x.calloutId]);
 if(!result.rowCount)throw Error('Conflicting receipt');
 }
 const total=BigInt((await db.query("SELECT COALESCE(SUM(amount_micro),0) AS total FROM rift_callout_receipts WHERE wallet=$1 AND status='VERIFIED'",[wallet])).rows[0].total);
 const p=accrue({principal:BigInt(row.principal),claim:BigInt(row.claim),remainder:BigInt(row.remainder),last:Number(row.last_ms),multiplier:row.multiplier},Date.now(),end);
 await db.query("UPDATE rift_test_positions SET verified_micro=$2,claim=$3,remainder=$4,last_ms=$5,multiplier=$6,scan_status='ATTRIBUTED',scanned_at=now() WHERE wallet=$1",[wallet,String(total),String(p.claim),String(p.remainder),p.last,boost(total/10000n,c.cap)]);
 await db.query('COMMIT');continue;
 }catch(e){await db.query('ROLLBACK');throw e;}
 }
 }catch{status='SCAN_UNAVAILABLE';}
 await db.query('UPDATE rift_test_positions SET scan_status=$2,scanned_at=now() WHERE wallet=$1',[wallet,status]);
 }
 }catch{console.warn('Rift callout scan unavailable');}finally{if(db){await db.query('SELECT pg_advisory_unlock(72631851)').catch(()=>{});db.release();}active=false;}
 }
 void cycle();const timer=setInterval(cycle,300000);timer.unref();return ()=>clearInterval(timer);
}
