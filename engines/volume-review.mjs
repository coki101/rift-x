// Manual review of Pump.fun trading-volume evidence, isolated from financial custody.
import {address} from '../RIFT-X-callout-verifier/src/core.mjs';
export function volumeCents(input){
 if(typeof input!=='string'||!/^\d{1,20}(?:\.\d{1,2})?$/.test(input))throw Error('INVALID_VOLUME');
 const [whole,fraction='']=input.split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
}
export function calloutLink(input,mint){
 if(typeof input!=='string'||input.length>300||!address(mint))throw Error('INVALID_CALLOUT_LINK');
 let u;try{u=new URL(input);}catch{throw Error('INVALID_CALLOUT_LINK');}
 const m=/^\/callouts\/([1-9A-HJ-NP-Za-km-z]{32,44})\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/?$/i.exec(u.pathname);
 if(u.origin!=='https://pump.fun'||u.username||u.password||!m||m[1]!==mint)throw Error('RIFTX_CALLOUT_LINK_REQUIRED');
 return {id:m[2].toLowerCase(),url:'https://pump.fun/callouts/'+mint+'/'+m[2].toLowerCase()};
}
export function displayVolume(cents){
 const n=BigInt(cents);return String(n/100n)+'.'+String(n%100n).padStart(2,'0');
}
export function modeledBoost(cents){
 const n=BigInt(cents),level=n/1000n>1n?n/1000n:1n;
 return {volumeUSD:displayVolume(n),multiplier:String(level),potentialAPR:String(level*30n),nextUSD:String((level+1n)*10n)};
}
const table='rift_monitor.callout_volume_review';
const audit='rift_monitor.callout_volume_audit';
export async function volumeStatus(db,mint,wallet){
 const row=(await db.query('SELECT callout_id,link,reported_cents,reviewed_cents,status,revision,updated_at,reviewed_at,note FROM '+table+' WHERE mint=$1 AND wallet=$2',[mint,wallet])).rows[0];
 return row?{status:row.status,link:row.link,reportedUSD:displayVolume(row.reported_cents),reviewed:row.status==='REVIEWED'?modeledBoost(row.reviewed_cents):null,revision:row.revision,updatedAt:row.updated_at,reviewedAt:row.reviewed_at,note:row.note,source:'MANUAL_OPERATOR_REVIEW',financialBoostActive:false}:{status:'NOT_SUBMITTED',reviewed:null,financialBoostActive:false};
}
export async function submitVolume(db,mint,wallet,data){
 const link=calloutLink(data.link,mint),cents=volumeCents(data.volumeUSD);
 // One cumulative wallet/mint snapshot, not an additive deposit. A later
 // submission invalidates the displayed review until the operator rechecks it.
 const r=await db.query(`INSERT INTO ${table} AS existing(mint,wallet,callout_id,link,reported_cents) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(mint,wallet) DO UPDATE SET callout_id=EXCLUDED.callout_id,link=EXCLUDED.link,reported_cents=EXCLUDED.reported_cents,status='PENDING',reviewed_cents=NULL,reviewed_at=NULL,note='',revision=existing.revision+1,updated_at=now()
 WHERE existing.updated_at<now()-interval '30 seconds' RETURNING revision`,[mint,wallet,link.id,link.url,String(cents)]);
 if(!r.rowCount)throw Error('WAIT_BEFORE_RESUBMITTING');
 return volumeStatus(db,mint,wallet);
}
export async function reviewQueue(db,mint){
 return (await db.query('SELECT wallet,callout_id,link,reported_cents,revision,updated_at FROM '+table+" WHERE mint=$1 AND status='PENDING' ORDER BY updated_at LIMIT 100",[mint])).rows.map(r=>({wallet:r.wallet,calloutId:r.callout_id,link:r.link,reportedUSD:displayVolume(r.reported_cents),revision:r.revision,updatedAt:r.updated_at}));
}
export async function decideVolume(pool,mint,admin,data){
 if(!address(data.wallet)||!Number.isInteger(data.revision)||data.revision<1||!['REVIEWED','REJECTED'].includes(data.decision))throw Error('INVALID_REVIEW');
 const note=typeof data.note==='string'?data.note.trim():'';
 if(!note||note.length>300)throw Error('REVIEW_NOTE_REQUIRED');
 const cents=data.decision==='REVIEWED'?volumeCents(data.volumeUSD):null;
 if(data.decision==='REVIEWED'&&data.confirmEvidence!==true)throw Error('EVIDENCE_CONFIRMATION_REQUIRED');
 const db=await pool.connect();try{
 await db.query('BEGIN');
 const result=await db.query('UPDATE '+table+" SET status=$4,reviewed_cents=$5,note=$6,reviewed_at=now() WHERE mint=$1 AND wallet=$2 AND revision=$3 AND status='PENDING' RETURNING callout_id,link,reported_cents",[mint,data.wallet,data.revision,data.decision,cents===null?null:String(cents),note]);
 if(!result.rowCount)throw Error('REVIEW_CHANGED_REFRESH');
 const row=result.rows[0];
 await db.query('INSERT INTO '+audit+'(mint,wallet,revision,callout_id,link,reported_cents,reviewed_cents,decision,admin,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[mint,data.wallet,data.revision,row.callout_id,row.link,row.reported_cents,cents===null?null:String(cents),data.decision,admin,note]);
 await db.query('COMMIT');return {ok:true,status:data.decision,financialBoostActive:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
