import {listVolumeReviews,adminVolumeReview} from '../engines/service.mjs';
import {createRequire} from 'node:module';
import {resolveWallets} from './wallet-config.mjs';
import {CONFIG} from '../runtime-config.mjs';
import {address} from '../RIFT-X-callout-verifier/src/core.mjs';
import {createSetupAuth} from './setup-auth.mjs';
import {custodyEnabled,custodyReady,custodyDiagnostic,initializeCustody} from './service.mjs';
const require=createRequire(import.meta.url);
const origin=process.env.WEB_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
const adminWallet=()=>{try{return (process.env.RIFT_SETUP_ADMIN_WALLET||resolveWallets().principal).trim();}catch{return '';}}; 
const auth=createSetupAuth({allowedWallet:adminWallet,origin});
let initializing=null,windowStart=0,requests=0;
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('JSON required');let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>4096)throw Error('Request too large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
function fail(code){throw Object.assign(Error(code),{safeCode:code});}
function summary(){return {custodyEnabled,custodyReady:custodyReady(),diagnostic:custodyDiagnostic().code,realFundsFlag:process.env.RIFT_REAL_FUNDS==='yes',stakingActivationPerformed:false};}
async function inspect(){
 const owners=resolveWallets();
 if(!address(CONFIG.mint))return {publicStatus:{mint:null,network:'Solana Mainnet',rows:Object.entries(owners).map(([role,owner])=>({role,owner,ata:null,status:role==='treasury'?'SOL_READY':'AWAITING_MINT'})),allReady:false,...summary()}};
 const {Connection,PublicKey,Transaction}=require('@solana/web3.js');
 const spl=require('@solana/spl-token');
 const connection=new Connection(process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com','finalized');
 if(await connection.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')fail('RPC_WRONG_NETWORK');
 const mint=new PublicKey(CONFIG.mint),raw=await connection.getAccountInfo(mint,'finalized'),program=raw?.owner;
 if(!program||(!program.equals(spl.TOKEN_PROGRAM_ID)&&!program.equals(spl.TOKEN_2022_PROGRAM_ID)))fail('MINT_PROGRAM_UNSUPPORTED');
 const info=await spl.getMint(connection,mint,'finalized',program);
 if(info.freezeAuthority||info.decimals>9||spl.getExtensionTypes(info.tlvData).some(x=>![spl.ExtensionType.MetadataPointer,spl.ExtensionType.TokenMetadata].includes(x)))fail('MINT_EXTENSIONS_UNSUPPORTED');
 const rows=await Promise.all(Object.entries(owners).map(async([role,value])=>{
  const owner=new PublicKey(value);
  if(role==='treasury'){const native=await connection.getAccountInfo(owner,'finalized');return {role,owner:value,ata:null,status:PublicKey.isOnCurve(owner.toBytes())&&(!native||native.owner.toBase58()==='11111111111111111111111111111111'&&!native.executable&&native.data.length===0)?'SOL_READY':'INCOMPATIBLE',solLamports:String(native?.lamports||0)};}
  const ata=spl.getAssociatedTokenAddressSync(mint,owner,false,program);
  const existing=await connection.getAccountInfo(ata,'finalized');
  const row={role,owner:value,ata:ata.toBase58()};
  if(!existing)return {...row,status:'MISSING'};
  try{const a=await spl.getAccount(connection,ata,'finalized',program);
   if(!a.mint.equals(mint)||!a.owner.equals(owner)||a.isFrozen||a.delegate||a.closeAuthority||spl.getExtensionTypes(a.tlvData).some(x=>x!==spl.ExtensionType.ImmutableOwner))return {...row,status:'INCOMPATIBLE'};
   return {...row,status:'READY',rawBalance:a.amount.toString()};
  }catch{return {...row,status:'INCOMPATIBLE'};}
 }));
 return {connection,PublicKey,Transaction,spl,mint,program,info,publicStatus:{mint:CONFIG.mint,network:'Solana Mainnet',tokenProgram:program.toBase58(),decimals:info.decimals,rows,allReady:rows.every(r=>r.status==='READY'||r.status==='SOL_READY'),...summary()}};
}
async function prepare(wallet){
 if(process.env.RIFT_REAL_FUNDS==='yes')fail('SETUP_BLOCKED_WHILE_REAL_FUNDS_ENABLED');
 const c=await inspect();const rows=c.publicStatus.rows;
 if(!c.publicStatus.mint)fail('AWAITING_MINT');
 if(rows.some(r=>r.status==='INCOMPATIBLE'))fail('INCOMPATIBLE_TOKEN_ACCOUNT');
 const missing=rows.filter(r=>r.status==='MISSING');
 if(!missing.length)return {alreadyReady:true,status:c.publicStatus};
 const payer=new c.PublicKey(wallet),latest=await c.connection.getLatestBlockhash('finalized'),tx=new c.Transaction({feePayer:payer,recentBlockhash:latest.blockhash});
 for(const r of missing)tx.add(c.spl.createAssociatedTokenAccountIdempotentInstruction(payer,new c.PublicKey(r.ata),new c.PublicKey(r.owner),c.mint,c.program));
 const fee=(await c.connection.getFeeForMessage(tx.compileMessage(),'finalized')).value;
 if(fee===null)fail('FEE_UNAVAILABLE');
 const bytes=c.program.equals(c.spl.TOKEN_2022_PROGRAM_ID)?c.spl.getAccountLen([c.spl.ExtensionType.ImmutableOwner]):c.spl.ACCOUNT_SIZE;
 const rent=await c.connection.getMinimumBalanceForRentExemption(bytes,'finalized');
 const balance=await c.connection.getBalance(payer,'finalized'),estimate=fee+rent*missing.length;
 return {wire:tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64'),blockhash:latest.blockhash,lastValidBlockHeight:latest.lastValidBlockHeight,payer:wallet,mint:c.publicStatus.mint,tokenProgram:c.program.toBase58(),rows:missing,feeLamports:fee,rentLamports:rent*missing.length,estimatedLamports:estimate,payerLamports:balance,canAfford:balance>=estimate};
}
async function initialize(){
 if(process.env.RIFT_REAL_FUNDS==='yes')fail('SETUP_BLOCKED_WHILE_REAL_FUNDS_ENABLED');
 const c=await inspect();if(!c.publicStatus.allReady)fail('ATA_SETUP_INCOMPLETE');
 if(!custodyEnabled)fail('CUSTODY_DISABLED');
 if(custodyReady())return {status:c.publicStatus};
 // Prevent parallel startup attempts and duplicate worker intervals.
 if(!initializing)initializing=initializeCustody(CONFIG.mint).finally(()=>{initializing=null;});
 await initializing;
 return {status:(await inspect()).publicStatus};
}
export async function handleVaultSetup(req,res){
 if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,{error:'ORIGIN_NOT_ALLOWED'});
 if(Date.now()-windowStart>60000){windowStart=Date.now();requests=0;}if(++requests>100)return send(res,429,{error:'RATE_LIMIT'});
 try{
  const path=new URL(req.url,'http://localhost').pathname.slice('/api/vault-setup/'.length);
  if(req.method==='POST'&&path==='challenge'){const d=await body(req);return send(res,200,auth.issue(d.wallet));}
  if(req.method==='POST'&&path==='login'){return send(res,200,{token:auth.login(await body(req))});}
  const token=String(req.headers.authorization||'').replace(/^Bearer /,''),wallet=auth.session(token);
  if(!wallet)return send(res,401,{error:'ADMIN_SESSION_REQUIRED'});
  if(req.method==='GET'&&path==='volume-reviews')return send(res,200,{reviews:await listVolumeReviews()});
  if(req.method==='POST'&&path==='volume-review')return send(res,200,await adminVolumeReview(wallet,await body(req)));
  if(req.method==='GET'&&path==='status')return send(res,200,(await inspect()).publicStatus);
  if(req.method==='POST'&&path==='prepare')return send(res,200,await prepare(wallet));
  if(req.method==='POST'&&path==='initialize')return send(res,200,await initialize());
  if(req.method==='POST'&&path==='logout'){auth.logout(token);return send(res,200,{ok:true});}
  return send(res,404,{error:'NOT_FOUND'});
 }catch(e){const code=e.safeCode||((e.message||'').includes('Administrator')?'ADMIN_WALLET_REQUIRED':(e.message||'').includes('administrator')?'ADMIN_AUTH_FAILED':'SETUP_CHECK_FAILED');console.warn('[RIFT SETUP]',code);return send(res,400,{error:code});}
}
