import {readFile} from 'node:fs/promises';
import {randomBytes,verify} from 'node:crypto';
import {address,walletKey} from '../RIFT-X-callout-verifier/src/core.mjs';
import {units,fmt,accrue,apply} from './math.mjs';
import {startTracker} from './tracker.mjs';
import {volumeStatus,submitVolume,reviewQueue,decideVolume} from './volume-review.mjs';
const end=Date.parse('2026-12-05T19:00:00Z'), price=25000n; // fixed test-only price, 0.025 USD
export const monitorOnly=process.env.RIFT_MONITOR_ONLY==='yes';
export const testMode=!monitorOnly&&process.env.RIFT_OFFCHAIN_TEST==='yes';
export const enabled=monitorOnly||testMode;
let pool, ready=false,monitorMint='';
const origin=process.env.WEB_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
const pending=new Map(),sessions=new Map();
const challenges={
 issue(wallet){if(!address(wallet))throw Error('Invalid wallet');for(const [k,v] of pending)if(v.expires<=Date.now())pending.delete(k);if(pending.size>=1000)throw Error('Too many requests');const nonce=randomBytes(24).toString('hex'),expires=Date.now()+120000;const message=[monitorOnly?'RIFT X | Callout monitoring login':'RIFT X | Off-chain TEST account login','Origin: '+origin,'Wallet: '+wallet,'Nonce: '+nonce,'Expires: '+new Date(expires).toISOString(),monitorOnly?'Authorizes read-only monitoring of public Solana receipts. No transaction, token approval or custody.':'Authorizes a temporary session for fictitious staking operations only. No transaction, token approval or real funds.'].join('\n');pending.set(nonce,{wallet,message,expires});return {nonce,message};},
 consume(d){const c=pending.get(d.nonce);if(!c||c.wallet!==d.wallet||c.expires<=Date.now())return false;pending.delete(d.nonce);try{const sig=Buffer.from(d.signature,'base64');return sig.length===64&&verify(null,Buffer.from(c.message),walletKey(d.wallet),sig);}catch{return false;}}
};
let windowStart=0, requests=0;
function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('JSON required');let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>4096)throw Error('Request too large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export function offchainReady(){return enabled&&ready;}
export async function initializeOffchain(mint){
 if(!enabled)return;
 if(!address(mint)||!process.env.DATABASE_URL)throw Error('Off-chain service requires mint and DATABASE_URL');
 if(!monitorOnly&&process.env.RIFT_REAL_FUNDS==='yes')throw Error('Test balances cannot coexist with real custody');
 const {Pool}=await import('pg');
 pool=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:5000,statement_timeout:15000,...(monitorOnly?{options:'-c search_path=rift_monitor'}:{})});
 pool.on('error',()=>console.error('Off-chain database connection error'));
 // Public monitoring is physically separated from fictional balances.
 if(monitorOnly)await pool.query('CREATE SCHEMA IF NOT EXISTS rift_monitor');
 await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 if(monitorOnly){await pool.query(await readFile(new URL('./volume-schema.sql',import.meta.url),'utf8'));monitorMint=mint;}
 startTracker(pool,mint,end);ready=true;
 console.log('[RIFT MONITOR] '+(monitorOnly?'READY (read-only volume review)':'TEST_READY'));
}
export function fromRow(row){return {balance:BigInt(row.balance),principal:BigInt(row.principal),claim:BigInt(row.claim),remainder:BigInt(row.remainder),last:Number(row.last_ms),multiplier:row.multiplier};}
function view(row,p){if(monitorOnly){const verified=BigInt(row.verified_micro);const known=row.scan_status==='ATTRIBUTED'||verified>0n;return {mode:'MONITOR_ONLY',balance:null,staked:null,claim:null,multiplier:null,apr:null,eligibleMultiplier:known?p.multiplier:null,eligibleAPR:known?30*p.multiplier:null,publishedEarnings:known?Number(verified)/1000000:null,scanStatus:row.scan_status,scannedAt:row.scanned_at,unlockAt:new Date(end).toISOString()};}return {mode:'TEST_ONLY',balance:fmt(p.balance),staked:fmt(p.principal),claim:fmt(p.claim),multiplier:p.multiplier,apr:30*p.multiplier,publishedEarnings:row.scan_status==='ATTRIBUTED'||BigInt(row.verified_micro)>0n?Number(row.verified_micro)/1000000:null,scanStatus:row.scan_status,scannedAt:row.scanned_at,price:0.025,unlockAt:new Date(end).toISOString()};}
export async function listVolumeReviews(){if(!monitorOnly||!offchainReady())throw Object.assign(Error('CALLOUT_MONITOR_NOT_READY'),{safeCode:'CALLOUT_MONITOR_NOT_READY'});return reviewQueue(pool,monitorMint);}
export async function adminVolumeReview(admin,data){if(!monitorOnly||!offchainReady())throw Object.assign(Error('CALLOUT_MONITOR_NOT_READY'),{safeCode:'CALLOUT_MONITOR_NOT_READY'});try{return await decideVolume(pool,monitorMint,admin,data);}catch(e){throw Object.assign(Error(e.code==='23505'?'CALLOUT_ALREADY_REVIEWED':/^[A-Z_]+$/.test(e.message)?e.message:'REVIEW_FAILED'),{safeCode:e.code==='23505'?'CALLOUT_ALREADY_REVIEWED':/^[A-Z_]+$/.test(e.message)?e.message:'REVIEW_FAILED'});}}
async function state(wallet){const r=await pool.query('SELECT * FROM rift_test_positions WHERE wallet=$1',[wallet]);if(!r.rowCount)throw Error('Account not registered');return view(r.rows[0],accrue(fromRow(r.rows[0]),Date.now(),end));}
async function mutate(wallet,data){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.requestId||''))throw Error('Request ID required');
 const n=units(data.amount),kind=data.kind;
 const db=await pool.connect();try{
 await db.query('BEGIN');
 const r=await db.query('SELECT * FROM rift_test_positions WHERE wallet=$1 FOR UPDATE',[wallet]);
 if(!r.rowCount)throw Error('Unknown account');
 const row=r.rows[0];
 const prior=await db.query('SELECT kind,gross FROM rift_test_operations WHERE wallet=$1 AND request_id=$2',[wallet,data.requestId]);
 if(prior.rowCount){if(prior.rows[0].kind!==kind||BigInt(prior.rows[0].gross)!==n)throw Error('Request ID already used');await db.query('COMMIT');return {replayed:true,position:view(row,accrue(fromRow(row),Date.now(),end))};}
 const now=Date.now(), result=apply(fromRow(row),kind,n,now,end,price),p=result.position;
 await db.query('UPDATE rift_test_positions SET balance=$2,principal=$3,claim=$4,remainder=$5,last_ms=$6 WHERE wallet=$1',[wallet,String(p.balance),String(p.principal),String(p.claim),String(p.remainder),p.last]);
 await db.query('INSERT INTO rift_test_operations(wallet,request_id,kind,gross,fee,net) VALUES($1,$2,$3,$4,$5,$6)',[wallet,data.requestId,kind,String(result.gross),String(result.fee),String(result.net)]);
 await db.query('COMMIT');
 return {position:view(row,p),gross:fmt(result.gross),fee:fmt(result.fee),net:fmt(result.net),mode:'TEST_ONLY'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
function session(req){const token=String(req.headers.authorization||'').replace(/^Bearer /,'');const s=sessions.get(token);if(!s||s.expires<=Date.now()){sessions.delete(token);return null;}return s.wallet;}
export async function handleOffchain(req,res){
 if(!offchainReady())return send(res,503,{error:'Off-chain service unavailable'});
 if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,{error:'Origin not allowed'});
 if(Date.now()-windowStart>60000){windowStart=Date.now();requests=0;}if(++requests>240)return send(res,429,{error:'Rate limit'});
 try{
 const route=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&route==='/api/offchain/health'){await pool.query('SELECT 1');return send(res,200,{ok:true,mode:monitorOnly?'MONITOR_ONLY':'TEST_ONLY',realFunds:false,trackerIntervalMs:300000});}
 if(req.method==='POST'&&route==='/api/offchain/challenge'){const d=await body(req);return send(res,200,challenges.issue(d.wallet));}
 if(req.method==='POST'&&route==='/api/offchain/login'){
 const d=await body(req);if(!challenges.consume(d))return send(res,401,{error:'Invalid wallet signature'});
 for(const [k,v] of sessions)if(v.expires<=Date.now())sessions.delete(k);
 if(sessions.size>=2000)return send(res,429,{error:'Session limit'});
 await pool.query('INSERT INTO rift_test_positions(wallet,balance,last_ms) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[d.wallet,monitorOnly?'0':'12500000000',Math.min(Date.now(),end)]);
 const token=randomBytes(32).toString('hex');sessions.set(token,{wallet:d.wallet,expires:Date.now()+3600000});
 return send(res,200,{token,position:await state(d.wallet)});
 }
 const wallet=session(req);if(!wallet)return send(res,401,{error:'Sign in with Phantom'});
 if(monitorOnly&&req.method==='GET'&&route==='/api/offchain/volume')return send(res,200,await volumeStatus(pool,monitorMint,wallet));
 if(monitorOnly&&req.method==='POST'&&route==='/api/offchain/volume'){try{return send(res,200,await submitVolume(pool,monitorMint,wallet,await body(req)));}catch(e){return send(res,400,{error:/^[A-Z_]+$/.test(e.message)?e.message:'VOLUME_SUBMISSION_FAILED'});}}
 if(req.method==='GET'&&route==='/api/offchain/position')return send(res,200,await state(wallet));
 if(req.method==='POST'&&route==='/api/offchain/operation'){if(monitorOnly)return send(res,403,{error:'Real staking and custody are not enabled'});return send(res,200,await mutate(wallet,await body(req)));}
 return send(res,404,{error:'Unknown endpoint'});
 }catch(e){console.warn('Off-chain request rejected:',e.code||e.name);return send(res,400,{error:'Operation rejected; check balance, amount, lock date and configuration'});}
}
