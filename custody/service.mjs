import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID,timingSafeEqual,verify,createHash} from 'node:crypto';
import {address,walletKey} from '../RIFT-X-callout-verifier/src/core.mjs';
import {quoteUnits,displayUnits,solFeeLamports,settleTime,maximumReward,assertMinimum,requestChange} from './math.mjs';
import {resolveWallets} from './wallet-config.mjs';
// Select the off-chain engine when wallet addresses are configured, unless explicitly disabled.
// This never enables real transfers: RIFT_REAL_FUNDS and the persistent operator pause remain independent.
function custodyMode(env=process.env){
 if(env.RIFT_CUSTODY_ENABLED!==undefined)return env.RIFT_CUSTODY_ENABLED==='yes';
 if(env.RIFT_OFFCHAIN_TEST==='yes')return false;
 try{resolveWallets(env);return true;}catch{return false;}
}
export const custodyEnabled=custodyMode();
const end=Date.parse('2026-12-05T19:00:00Z');
const origin=process.env.WEB_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
let pool,chain,ready=false,busy=false,initializing=null,retryTimer=null,retryAttempt=0;
const challenges=new Map(),sessions=new Map();
const ctl='rift_custody.control',pos='rift_custody.positions',orders='rift_custody.orders',audit='rift_custody.audit';
const now=()=>Date.now();
const account=row=>({principal:BigInt(row.principal),claim:BigInt(row.claim),remainder:BigInt(row.remainder),last:Number(row.last_ms)});
const send=(res,status,x)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(x));};
const admin=req=>{const secret=process.env.RIFT_OPERATOR_TOKEN||'',value=String(req.headers.authorization||'').replace(/^Bearer /,'');return secret.length>=32&&value.length===secret.length&&Buffer.byteLength(value)===Buffer.byteLength(secret)&&timingSafeEqual(Buffer.from(value),Buffer.from(secret));};
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('JSON required');let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>4096)throw Error('Body too large');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString());}
async function transaction(fn){const db=await pool.connect();try{await db.query('BEGIN');const c=(await db.query('SELECT * FROM '+ctl+' WHERE id=1 FOR UPDATE')).rows[0];const r=await fn(db,c);await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}}
async function event(db,name,id,details={}){await db.query('INSERT INTO '+audit+'(event,order_id,details) VALUES($1,$2,$3)',[name,id,JSON.stringify(details)]);}
async function pause(db,reason){await db.query('UPDATE '+ctl+' SET paused=true,reason=$1 WHERE id=1',[reason]);}
async function save(db,w,p){await db.query('UPDATE '+pos+' SET principal=$2,claim=$3,remainder=$4,last_ms=$5 WHERE wallet=$1',[w,String(p.principal),String(p.claim),String(p.remainder),p.last]);}
function requireOpen(c){if(c.paused||process.env.RIFT_REAL_FUNDS!=='yes')throw Error('Vault paused');}
async function reconcile(db){
 const t=now();const list=(await db.query('SELECT * FROM '+pos)).rows;
 let principal=0n,rewards=0n;
 for(const row of list){const p=settleTime(account(row),t,end);principal+=p.principal;rewards+=p.claim+maximumReward(p.principal,end-p.last)+(p.principal>0n||p.remainder>0n?1n:0n);}
 const height=await chain.blockHeight();
 const pending=(await db.query("SELECT kind,gross,net,details,status FROM "+orders+" WHERE status IN ('QUOTED','REQUESTED','PREPARED','REVIEW')")).rows;
 for(const o of pending){
 if(o.kind!=='stake'&&o.status==='QUOTED')continue;
 if(o.kind==='stake'){if(o.status==='QUOTED'&&!o.details.submittedSignature&&Number.isSafeInteger(o.details.lastValidBlockHeight)&&height>o.details.lastValidBlockHeight)continue;rewards+=maximumReward(BigInt(o.net),end-Math.min(t,end))+1n;}
 else if(o.kind==='unstake')principal+=BigInt(o.gross);
 else{rewards+=BigInt(o.gross);if(o.kind==='compound')rewards+=maximumReward(BigInt(o.net),end-Math.min(t,end))+1n;}
 }
 const actual=await chain.balances(),ok=actual.principal>=principal&&actual.rewards>=rewards;
 const report={ok,principalRequired:String(principal),principalAvailable:String(actual.principal),rewardsRequired:String(rewards),rewardsAvailable:String(actual.rewards),asOf:new Date(t).toISOString()};
 await db.query('UPDATE '+ctl+' SET last_reconciled=now(),reconciliation=$1 WHERE id=1',[JSON.stringify(report)]);if(!ok)await pause(db,'Insufficient backing');
 return report;
}
async function state(wallet){const row=(await pool.query('SELECT * FROM '+pos+' WHERE wallet=$1',[wallet])).rows[0];const c=(await pool.query('SELECT paused,reason FROM '+ctl+' WHERE id=1')).rows[0];const p=settleTime(account(row),now(),end);const total=(await pool.query('SELECT COALESCE(SUM(principal),0) AS total FROM '+pos)).rows[0].total;const history=(await pool.query("SELECT id,kind,status,gross,fee,net,signature,details->>'submittedSignature' AS submitted_signature,details->'solFee'->>'lamports' AS fee_lamports FROM "+orders+' WHERE wallet=$1 ORDER BY created_at DESC LIMIT 20',[wallet])).rows;return {mode:'CUSTODY',total:displayUnits(total,chain.decimals),staked:displayUnits(p.principal,chain.decimals),claim:displayUnits(p.claim,chain.decimals),apr:30,multiplier:1,paused:c.paused||process.env.RIFT_REAL_FUNDS!=='yes',reason:c.reason,unlockAt:new Date(end).toISOString(),decimals:chain.decimals,orders:history.map(o=>({...o,gross:displayUnits(o.gross,chain.decimals),feeCurrency:'SOL',feeSOL:o.fee_lamports?displayUnits(o.fee_lamports,9):null,net:displayUnits(o.net,chain.decimals)}))};}
async function newOrder(wallet,d){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(d.id||''))throw Error('Request ID required');
 const n=quoteUnits(d.amount,chain.decimals),s={gross:n,fee:0n,net:n},kind=d.kind;if(!['stake','claim','unstake','compound'].includes(kind))throw Error('Unknown action');
 const [price,solPrice]=await Promise.all([chain.pricePico(),chain.pricePico('So11111111111111111111111111111111111111112')]);
 const feeLamports=solFeeLamports(n,price,solPrice,chain.decimals);
 return transaction(async(db,c)=>{
 const existing=(await db.query('SELECT * FROM '+orders+' WHERE id=$1',[d.id])).rows[0];if(existing){if(existing.wallet!==wallet||existing.kind!==kind||BigInt(existing.gross)!==n)throw Error('Duplicate request ID');return {id:d.id,status:existing.status,wire:existing.status==='QUOTED'?existing.details.wire:undefined,authority:existing.details.authority,solFee:existing.details.solFee,transfers:existing.details.transfers,tokenProgram:chain.tokenProgram,mint:chain.mint,decimals:chain.decimals,expires:existing.details.expires,feeCurrency:'SOL',feeLamports:existing.details.solFee?.lamports,networkFeeLamports:existing.details.networkFeeLamports,gross:displayUnits(existing.gross,chain.decimals),net:displayUnits(existing.net,chain.decimals)};}
 requireOpen(c);
 const report=await reconcile(db);if(!report.ok)return {error:'Vault paused: insufficient backing'};
 const row=(await db.query('SELECT * FROM '+pos+' WHERE wallet=$1 FOR UPDATE',[wallet])).rows[0],t=now();
 const plan=chain.plan(kind,wallet,n,feeLamports,d.id);
 let detail={...plan,created:t,expires:t+120000,pricePico:String(price),solPricePico:String(solPrice),feeCurrency:'SOL'},status='QUOTED';
 const active=await db.query("SELECT 1 FROM "+orders+" WHERE wallet=$1 AND ((status='QUOTED' AND ((details->>'expires')::bigint>$2 OR details ? 'submittedSignature')) OR (kind<>'stake' AND status IN ('REQUESTED','PREPARED','REVIEW')))",[wallet,t]);if(active.rowCount)throw Error('Existing active order');
 if(kind==='stake'){
 if(t>=end-120000)throw Error('Staking period closed');
 assertMinimum(n,price,chain.decimals,1000000000000n);

 if(BigInt(report.rewardsAvailable)-BigInt(report.rewardsRequired)<maximumReward(s.net,end-t)+1n)throw Error('Rewards reserve unavailable');

 }else{
 requestChange(account(row),kind,n,t,end);
 if(kind==='compound'&&BigInt(report.rewardsAvailable)-BigInt(report.rewardsRequired)<maximumReward(s.net,end-t)+1n)throw Error('Compound reserve unavailable');
 }
 detail={...detail,...await chain.build(plan)};
 await db.query('INSERT INTO '+orders+'(id,wallet,kind,gross,fee,net,status,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[d.id,wallet,kind,String(n),String(s.fee),String(s.net),status,JSON.stringify(detail)]);
 await event(db,'ORDER_CREATED',d.id,{kind,status});
 return {id:d.id,status,wire:status==='QUOTED'?detail.wire:undefined,authority:detail.authority,solFee:detail.solFee,transfers:detail.transfers,tokenProgram:chain.tokenProgram,mint:chain.mint,decimals:chain.decimals,expires:status==='QUOTED'?detail.expires:undefined,gross:displayUnits(n,chain.decimals),feeCurrency:'SOL',feeLamports:String(feeLamports),networkFeeLamports:detail.networkFeeLamports,net:displayUnits(s.net,chain.decimals)};
 });
}
async function finalize(id,signature,wallet){
 return transaction(async(db,c)=>{
 const o=(await db.query('SELECT * FROM '+orders+' WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!o||(wallet&&o.wallet!==wallet)||wallet&&o.kind!=='stake')throw Error('Order unavailable');
 if(o.status==='FINALIZED'){if(o.signature!==signature)throw Error('Different receipt already credited');return {status:'FINALIZED'};}
 if(!(o.kind==='stake'?['QUOTED','REVIEW']:['PREPARED','REVIEW']).includes(o.status)||!o.details.wire)throw Error('Order not prepared');
 if(o.details.submittedSignature&&o.details.submittedSignature!==signature)throw Error('Different signature from stored authorization');
 const valid=await chain.receipt(signature,o.details);if(!valid)return {status:'AWAITING_FINALITY'};
 const row=(await db.query('SELECT * FROM '+pos+' WHERE wallet=$1 FOR UPDATE',[o.wallet])).rows[0];
 const p=settleTime(account(row),now(),end);
 if(o.kind==='stake'||o.kind==='compound')p.principal+=BigInt(o.net);
 await save(db,o.wallet,p);
 await db.query("UPDATE "+orders+" SET status='FINALIZED',signature=$2,finalized_at=now() WHERE id=$1",[id,signature]);await event(db,'FINALIZED',id,{signature});
 // A valid historical deposit is credited even when paused. Reconciliation then freezes new orders if needed.
 try{await reconcile(db);}catch{await pause(db,'Reconciliation unavailable after finalized transfer');}
 return {status:'FINALIZED'};
 });
}
async function submitStake(wallet,d){
 const result=await transaction(async(db,c)=>{
  const o=(await db.query('SELECT * FROM '+orders+' WHERE id=$1 FOR UPDATE',[d.id])).rows[0];
  if(!o||o.wallet!==wallet||o.kind!=='stake')throw Error('Deposit unavailable');
  if(o.status==='FINALIZED')return {id:o.id,status:'FINALIZED',signature:o.signature};
  if(o.status!=='QUOTED')throw Error('Deposit not quoted');
  if(o.details.submittedSignature)return {id:o.id,status:'AWAITING_FINALITY',signature:o.details.submittedSignature};
  requireOpen(c);
  if(now()>o.details.expires)throw Error('Deposit quote expired');
  const signed=await chain.acceptUserSignature(d.wire,o.details);
  await db.query('UPDATE '+orders+' SET details=$2 WHERE id=$1',[o.id,JSON.stringify({...o.details,signedWire:signed.wire,submittedSignature:signed.signature})]);
  await event(db,'DEPOSIT_SIGNED',o.id,{signature:signed.signature});
  return {id:o.id,status:'AWAITING_FINALITY',signature:signed.signature,wire:signed.wire};
 });
 // Persist the signed wire and its exact signature before broadcast. A lost
 // network response can only be recovered using the same signature.
 if(result.wire){try{const sig=await chain.broadcast(result.wire);if(sig!==result.signature)console.warn('Unexpected RPC signature response:',result.id);}catch{console.warn('Deposit broadcast outcome requires finality check:',result.id);}}
 const {wire,...publicResult}=result;return publicResult;
}
async function submitPayout(wallet,d){
 return transaction(async(db,c)=>{
  requireOpen(c);
  const o=(await db.query('SELECT * FROM '+orders+' WHERE id=$1 FOR UPDATE',[d.id])).rows[0];
  if(!o||o.wallet!==wallet||o.kind==='stake')throw Error('Payout unavailable');
  if(['REQUESTED','PREPARED','FINALIZED'].includes(o.status))return {id:o.id,status:o.status};
  if(o.status!=='QUOTED'||now()>o.details.expires)throw Error('Quote expired');
  const signed=await chain.acceptUserSignature(d.wire,o.details);
  const report=await reconcile(db);if(!report.ok)return {error:'Vault paused: insufficient backing'};
  const row=(await db.query('SELECT * FROM '+pos+' WHERE wallet=$1 FOR UPDATE',[wallet])).rows[0],t=now();
  const p=requestChange(account(row),o.kind,BigInt(o.gross),t,end);
  if(o.kind==='compound'&&BigInt(report.rewardsAvailable)-BigInt(report.rewardsRequired)<maximumReward(BigInt(o.net),end-t)+1n)throw Error('Compound reserve unavailable');
  await save(db,wallet,p);
  await db.query("UPDATE "+orders+" SET status='REQUESTED',details=$2 WHERE id=$1",[o.id,JSON.stringify({...o.details,wire:signed.wire,userSignature:signed.signature,submittedSignature:signed.signature})]);
  await event(db,'USER_SOL_FEE_AUTHORIZED',o.id);
  return {id:o.id,status:'REQUESTED',expires:o.details.expires};
 });
}
async function cancelExpiredPayout(id,wallet=null){
 return transaction(async(db,c)=>{
  const o=(await db.query('SELECT * FROM '+orders+' WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!o||wallet&&wallet!==o.wallet)throw Error('Order unavailable');
  if(o.status==='CANCELLED'||o.status==='FINALIZED')return {id,status:o.status};
  const stake=o.kind==='stake';
  if(stake?o.status!=='QUOTED'||!o.details.signedWire:!['REQUESTED','PREPARED','REVIEW'].includes(o.status))throw Error('Order not reserved');
  const proof=await chain.expiredPayout(stake?{...o.details,wire:o.details.signedWire,userSignature:o.details.submittedSignature}:o.details);
  if(!['EXPIRED','FAILED'].includes(proof))return {id,status:o.status,recovery:proof};
  if(!stake){const row=(await db.query('SELECT * FROM '+pos+' WHERE wallet=$1 FOR UPDATE',[o.wallet])).rows[0],p=settleTime(account(row),now(),end);
  if(o.kind==='unstake')p.principal+=BigInt(o.gross);else p.claim+=BigInt(o.gross);
  await save(db,o.wallet,p);}
  await db.query("UPDATE "+orders+" SET status='CANCELLED' WHERE id=$1",[id]);await event(db,'EXPIRED_ORDER_CANCELLED',id,{proof});
  try{await reconcile(db);}catch{await pause(db,'Reconciliation unavailable after payout recovery');}
  return {id,status:'CANCELLED',recovery:proof};
 });
}
async function prepare(id){return transaction(async(db,c)=>{
 requireOpen(c);const report=await reconcile(db);if(!report.ok)return {error:'Vault paused: insufficient backing'};
 const o=(await db.query('SELECT * FROM '+orders+' WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!o||o.kind==='stake')throw Error('Not a payout order');
 if(!['REQUESTED','PREPARED'].includes(o.status))throw Error('Not pending');
 if(now()>o.details.expires)throw Error('Payout quote expired; manual reconciliation required');
 const detail=o.details;
 if(o.status==='PREPARED')return {id,authority:detail.authority,feePayer:detail.feePayer,solFee:detail.solFee,transfers:detail.transfers,wire:detail.wire,lastValidBlockHeight:detail.lastValidBlockHeight,expires:detail.expires};
 await db.query("UPDATE "+orders+" SET status='PREPARED',details=$2 WHERE id=$1",[id,JSON.stringify(detail)]);await event(db,'PAYOUT_PREPARED',id);
 return {id,authority:detail.authority,feePayer:detail.feePayer,solFee:detail.solFee,transfers:detail.transfers,wire:detail.wire,lastValidBlockHeight:detail.lastValidBlockHeight,expires:detail.expires};
 });}
async function cycle(){if(busy||!ready)return;busy=true;try{
 const receipts=await chain.recent();const pending=(await pool.query("SELECT id,details->>'submittedSignature' AS submitted_signature FROM "+orders+" WHERE (kind='stake' AND status='QUOTED') OR (kind<>'stake' AND status='PREPARED') ORDER BY created_at DESC LIMIT 250")).rows;
 for(const o of pending){const matches=receipts.filter(r=>!r.err&&String(r.memo||'').includes('RIFT-X:'+o.id));const signatures=new Set(matches.map(r=>r.signature));if(o.submitted_signature)signatures.add(o.submitted_signature);for(const signature of signatures){try{const result=await finalize(o.id,signature,null);if(result.status==='FINALIZED')break;}catch{console.warn('Transfer needs manual review:',o.id);}}}
 const expired=(await pool.query("SELECT id FROM "+orders+" WHERE ((kind<>'stake' AND status IN ('REQUESTED','PREPARED')) OR (kind='stake' AND status='QUOTED' AND details ? 'signedWire')) AND (details->>'expires')::bigint<$1 AND (details->>'created')::bigint>$2 LIMIT 20",[now(),now()-900000])).rows;
 for(const row of expired){try{await cancelExpiredPayout(row.id);}catch{console.warn('Payout recovery needs review:',row.id);}}
 await transaction(async db=>{await reconcile(db);});
 }catch{try{await transaction(db=>pause(db,'Automatic verification or reconciliation unavailable'));}catch{}console.warn('Custody worker unavailable');}finally{busy=false;}}
export function custodyReady(){return custodyEnabled&&ready;}
let startupCode='NOT_INITIALIZED';
const safeStartupCodes=new Set(['WALLET_CONFIG_INVALID','RPC_CONFIG_INVALID','RPC_UNAVAILABLE','RPC_WRONG_NETWORK','MINT_INVALID','RPC_MINT_LOOKUP_FAILED','MINT_NOT_FOUND','MINT_PROGRAM_UNSUPPORTED','MINT_READ_FAILED','MINT_EXTENSIONS_UNSUPPORTED','WALLET_OWNER_INVALID','PRINCIPAL_ATA_MISSING','REWARDS_ATA_MISSING','TREASURY_ATA_MISSING','PRINCIPAL_ATA_CHECK_FAILED','REWARDS_ATA_CHECK_FAILED','TREASURY_ATA_CHECK_FAILED','DB_REQUIRED','DB_CONNECTION_FAILED','DB_SCHEMA_FAILED','DB_WALLET_MISMATCH','MODE_CONFLICT','SOLANA_INIT_FAILED']);
export function custodyDiagnostic(){return {code:!custodyEnabled?'DISABLED':ready?'READY':startupCode,retryScheduled:!!retryTimer};}
const transientStartup=new Set(['RPC_UNAVAILABLE','RPC_MINT_LOOKUP_FAILED','MINT_READ_FAILED','PRINCIPAL_ATA_CHECK_FAILED','REWARDS_ATA_CHECK_FAILED','DB_CONNECTION_FAILED']);
function scheduleRecovery(mint){if(retryTimer||ready||!transientStartup.has(startupCode))return;const delay=Math.min(300000,30000*2**Math.min(retryAttempt++,4));retryTimer=setTimeout(()=>{retryTimer=null;void initializeCustody(mint).catch(()=>{});},delay);retryTimer.unref();}
export function initializeCustody(mint){if(!custodyEnabled||ready)return Promise.resolve();if(initializing)return initializing;if(retryTimer){clearTimeout(retryTimer);retryTimer=null;}initializing=initializeOnce(mint).catch(e=>{scheduleRecovery(mint);throw e;}).finally(()=>{initializing=null;});return initializing;}
async function initializeOnce(mint){
 if(!custodyEnabled)return;
 try{
  if(process.env.RIFT_OFFCHAIN_TEST==='yes'&&process.env.RIFT_MONITOR_ONLY!=='yes'){startupCode='MODE_CONFLICT';throw Error(startupCode);}
  if(!process.env.DATABASE_URL?.trim()){startupCode='DB_REQUIRED';throw Error(startupCode);}
  // Verify persistence before attempting Solana checks.
  startupCode='DB_CONNECTION_FAILED';
  const {Pool}=await import('pg');
  pool=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:5000,statement_timeout:20000});
  pool.on('error',()=>console.error('[RIFT CUSTODY] DB_POOL_ERROR'));
  await pool.query('SELECT 1');
  startupCode='SOLANA_INIT_FAILED';
  const {connectCustody}=await import('./solana.mjs');chain=await connectCustody(mint);
  startupCode='DB_SCHEMA_FAILED';
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const fingerprint=createHash('sha256').update(JSON.stringify({mint,owners:chain.owners,decimals:chain.decimals,tokenProgram:chain.tokenProgram,end,feeCurrency:'SOL_V1'})).digest('hex');
  await pool.query('INSERT INTO '+ctl+'(id,fingerprint) VALUES(1,$1) ON CONFLICT DO NOTHING',[fingerprint]);
  const c=(await pool.query('SELECT fingerprint FROM '+ctl+' WHERE id=1')).rows[0];
  if(c.fingerprint!==fingerprint){startupCode='DB_WALLET_MISMATCH';throw Error(startupCode);}
  ready=true;startupCode='READY';retryAttempt=0;console.log('[RIFT CUSTODY] READY');void cycle();setInterval(cycle,30000).unref();
 }catch(e){
  if(safeStartupCodes.has(e?.code))startupCode=e.code;
  ready=false;
  if(pool){await pool.end().catch(()=>{});pool=undefined;}
  console.error('[RIFT CUSTODY]',startupCode);
  throw Object.assign(Error(startupCode),{code:startupCode});
 }
}
function issue(wallet){if(!address(wallet))throw Error('Invalid wallet');for(const [k,v] of challenges)if(v.expires<now())challenges.delete(k);if(challenges.size>=1000)throw Error('Challenge limit');const nonce=randomBytes(24).toString('hex'),expires=now()+120000;const message=['RIFT X | Custody account login','Origin: '+origin,'Wallet: '+wallet,'Nonce: '+nonce,'Expires: '+new Date(expires).toISOString(),'Centralized custody. This message opens a session only and authorizes no token transfer.'].join('\n');challenges.set(nonce,{wallet,expires,message});return {nonce,message};}
let count=0,windowStart=0;
export async function handleCustody(req,res){
 if(!custodyReady())return send(res,503,{error:'Vault temporarily unavailable',...custodyDiagnostic()});
 if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,{error:'Origin not allowed'});
 if(now()-windowStart>60000){windowStart=now();count=0;}if(++count>300)return send(res,429,{error:'Rate limit'});
 try{
 const route=new URL(req.url,'http://localhost').pathname.slice('/api/custody/'.length);
 if(req.method==='GET'&&route==='health'){const c=(await pool.query('SELECT paused,reason,last_reconciled FROM '+ctl+' WHERE id=1')).rows[0];return send(res,200,{ok:true,paused:c.paused||process.env.RIFT_REAL_FUNDS!=='yes',reason:c.reason,lastReconciled:c.last_reconciled});}
 if(route.startsWith('admin/')){
 if(!admin(req))return send(res,401,{error:'Operator authentication required'});
 if(req.method==='GET'&&route==='admin/orders'){const list=(await pool.query("SELECT id,wallet,kind,gross,net,details->'solFee'->>'lamports' AS fee_lamports,status,signature,created_at FROM "+orders+" WHERE status IN ('REQUESTED','PREPARED','REVIEW') ORDER BY created_at LIMIT 100")).rows;return send(res,200,{decimals:chain.decimals,orders:list});}
 if(req.method!=='POST')return send(res,405,{error:'Method not allowed'});
 const d=await body(req);
 if(route==='admin/pause')return send(res,200,await transaction(async db=>{await pause(db,'Operator emergency pause');await event(db,'PAUSE',null);return {paused:true};}));
 if(route==='admin/reconcile')return send(res,200,await transaction(db=>reconcile(db)));
 if(route==='admin/resume')return send(res,200,await transaction(async db=>{if(process.env.RIFT_REAL_FUNDS!=='yes')throw Error('Real funds flag disabled');const r=await reconcile(db);if(!r.ok)return {paused:true,...r};await db.query("UPDATE "+ctl+" SET paused=false,reason='Operator authorized' WHERE id=1");await event(db,'RESUME',null);return {paused:false,...r};}));
 if(route==='admin/cancel-expired')return send(res,200,await cancelExpiredPayout(d.id));
 if(route==='admin/prepare')return send(res,200,await prepare(d.id));
 if(route==='admin/finalize')return send(res,200,await finalize(d.id,d.signature,null));
 return send(res,404,{error:'Unknown operator route'});
 }
 if(req.method==='POST'&&route==='challenge')return send(res,200,issue((await body(req)).wallet));
 if(req.method==='POST'&&route==='login'){
 const d=await body(req),c=challenges.get(d.nonce);if(!c||c.wallet!==d.wallet||c.expires<now())throw Error('Challenge expired');challenges.delete(d.nonce);
 const sig=Buffer.from(d.signature||'','base64');if(sig.length!==64||!verify(null,Buffer.from(c.message),walletKey(d.wallet),sig))throw Error('Wallet signature invalid');
 for(const [k,v] of sessions)if(v.expires<now())sessions.delete(k);if(sessions.size>=2000)throw Error('Session limit');
 await pool.query('INSERT INTO '+pos+'(wallet,last_ms) VALUES($1,$2) ON CONFLICT DO NOTHING',[d.wallet,Math.min(now(),end)]);
 const token=randomBytes(32).toString('hex');sessions.set(token,{wallet:d.wallet,expires:now()+3600000});return send(res,200,{token,position:await state(d.wallet)});
 }
 const token=String(req.headers.authorization||'').replace(/^Bearer /,''),session=sessions.get(token);if(!session||session.expires<now())return send(res,401,{error:'Sign in with Phantom'});
 const wallet=session.wallet;
 if(req.method==='GET'&&route==='position')return send(res,200,await state(wallet));
 if(req.method==='POST'&&route==='order'){const r=await newOrder(wallet,await body(req));return send(res,r.error?409:200,r);}
 if(req.method==='POST'&&route==='stake-signature')return send(res,200,await submitStake(wallet,await body(req)));
 if(req.method==='POST'&&route==='recover-payout')return send(res,200,await cancelExpiredPayout((await body(req)).id,wallet));
 if(req.method==='POST'&&route==='payout-signature'){const r=await submitPayout(wallet,await body(req));return send(res,r.error?409:200,r);}
 if(req.method==='POST'&&route==='receipt'){const d=await body(req);return send(res,200,await finalize(d.id,d.signature,wallet));}
 return send(res,404,{error:'Unknown endpoint'});
 }catch(e){console.warn('Custody request rejected:',e.code||e.name);return send(res,400,{error:'Request rejected. Check vault status, token account, amount, reserve and timing.'});}
}
