import {CONFIG as site} from '../../runtime-config.mjs';
import http from 'node:http';
import {config,createChallenges,pumpClient,inspectCallout,settle,address} from './core.mjs';
const c=config({...process.env,RIFT_MINT:site.mint}), challenges=createChallenges(c.origin), pump=pumpClient(c);
let active=0, windowStart=Date.now(), requests=0;
function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('JSON required');let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>4096)throw Error('Body too large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export async function handleVerifier(req,res){
 const origin=req.headers.origin;
 if(origin&&origin!==c.origin)return send(res,403,{error:'Origin not allowed'});
 if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');}
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 if(Date.now()-windowStart>=60000){windowStart=Date.now();requests=0;}
 if(++requests>120)return send(res,429,{error:'Rate limit'});
 if(req.method==='GET'&&req.url==='/api/health')return send(res,200,{ok:true,projectConfigured:address(c.mint),pumpConfigured:!!(c.approved&&c.key),settlementConfigured:!!(c.settlementApproved&&c.keyFile&&c.sources.length&&c.cap),automaticPublishing:false});
 if(req.method!=='POST'||!['/api/callouts/challenge','/api/callouts/verify'].includes(req.url))return send(res,404,{error:'Not found'});
 try{
 if(!address(c.mint))return send(res,503,{error:'Awaiting official token launch',code:'PRE_LAUNCH'});
 const data=await body(req);
 if(req.url.endsWith('/challenge'))return send(res,200,challenges.issue(data.wallet));
 if(!challenges.consume(data))return send(res,401,{error:'Wallet signature invalid or expired'});
 if(active>=2)return send(res,429,{error:'Verifier busy; retry with a new challenge'});
 active++;
 try{
 let calloutStatus='UNAVAILABLE';
 try{calloutStatus=(await inspectCallout(c,data.wallet,pump)).status;}catch{/* no inference of zero rewards */}
 let result;
 try{result=await settle(c,data.wallet);}catch{result={status:'ATTRIBUTION_UNAVAILABLE',verifiedCents:null,verifiedUSDC:null,multiplier:null,apr:null};}
 return send(res,200,{...result,calloutStatus,source:'pump.fun (callout presence); independent signed settlement + Solana (amount)',published:false});
 }finally{active--;}
 }catch{return send(res,400,{error:'Invalid request or verification unavailable'});}
}
export function startVerifier(){
const server=http.createServer(handleVerifier);
server.requestTimeout=15000;server.headersTimeout=10000;
server.listen(Number(process.env.PORT||3001),process.env.HOST||'127.0.0.1',()=>console.log('RIFT X verifier ready'));
}
