import {CONFIG,stakingConfigured} from './runtime-config.mjs';
import {handleVaultSetup} from './custody/setup-api.mjs';
import {handleVerifier} from './RIFT-X-callout-verifier/src/server.mjs';
import http from 'node:http';
import {custodyEnabled,custodyReady,custodyDiagnostic,initializeCustody,handleCustody} from './custody/service.mjs';
import {enabled as offchainEnabled,testMode,monitorOnly,offchainReady,initializeOffchain,handleOffchain} from './engines/service.mjs';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isAddress} from './public/logic.mjs';
const root=path.resolve(fileURLToPath(new URL('./public/',import.meta.url)));
const port=Number(process.env.PORT||3000);
const rpc=process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
const cache=new Map();
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function getJSON(url,options={}){const r=await fetch(url,{...options,signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Upstream unavailable');return r.json();}
const tokenConfigured=isAddress(CONFIG.mint);
if(!tokenConfigured)console.log('[RIFT X] PRE_LAUNCH: no project mint configured');
if(tokenConfigured&&offchainEnabled){try{await initializeOffchain(CONFIG.mint);}catch(e){console.error('Off-chain test mode not ready:',e.code||e.name);}}
if(tokenConfigured&&custodyEnabled){try{await initializeCustody(CONFIG.mint);}catch(e){console.error('Custody not ready:',e.code||e.name);}}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');
 if(req.url?.startsWith('/api/vault-setup/'))return handleVaultSetup(req,res);
 if(!tokenConfigured&&/^\/api\/(custody|offchain|callouts)(\/|$)/.test(req.url||''))return json(res,503,{error:'Awaiting official token launch',code:'PRE_LAUNCH'});
 if(req.url?.startsWith('/api/custody/'))return handleCustody(req,res);
 if(req.url?.startsWith('/api/offchain/'))return handleOffchain(req,res);
 if(['/api/callouts/verify','/api/callouts/challenge','/api/callouts/health'].includes(req.url)){
   if(req.url.endsWith('/health'))req.url='/api/health';
   return handleVerifier(req,res);
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
 try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/admin-vault'||u.pathname==='/admin-vault/'){
   const html=await readFile(new URL('./public/admin-vault/index.html',import.meta.url));
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});return res.end(req.method==='HEAD'?undefined:html);
 }
 if(u.pathname==='/config.js'){
   res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
   return res.end('export const CONFIG = Object.freeze('+JSON.stringify({...CONFIG,stakingConfigured:!custodyEnabled&&!offchainEnabled&&stakingConfigured(),custodyEnabled,custodyReady:custodyReady(),custodyDiagnostic:tokenConfigured?custodyDiagnostic():{code:'PRE_LAUNCH'},tokenConfigured,offchainTest:testMode,offchainMonitor:monitorOnly,offchainReady:offchainReady()})+');');
 }
 if(u.pathname==='/api/health')return json(res,200,{ok:true,stakingConfigured:!custodyEnabled&&!offchainEnabled&&stakingConfigured(),custodyEnabled,custodyReady:custodyReady(),custodyDiagnostic:tokenConfigured?custodyDiagnostic():{code:'PRE_LAUNCH'},tokenConfigured,offchainTest:testMode,offchainMonitor:monitorOnly,offchainReady:offchainReady(),calloutVerifierInstalled:true});
 if(u.pathname==='/api/staking'){
   if(offchainEnabled||custodyEnabled)return json(res,503,{error:'On-chain operations disabled in off-chain mode'});
   if(!CONFIG.stakingProgram||!CONFIG.stakingAdmin||!CONFIG.mint)return json(res,503,{error:'Rift Vault staking is awaiting activation'});
   if(!isAddress(u.searchParams.get('owner')))return json(res,400,{error:'Invalid wallet'});
   const {stakingRequest}=await import('./staking-api.mjs');
   return json(res,200,await stakingRequest(u.searchParams));
 }
 const modules={'/wallet-sdk.js':'./node_modules/@solana/web3.js/lib/index.iife.min.js','/callout-client.js':'./RIFT-X-callout-verifier/integration/browser.js'};
 if(Object.hasOwn(modules,u.pathname)){
   const bytes=await readFile(new URL(modules[u.pathname],import.meta.url));
   res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(bytes);
 }
 if(u.pathname==='/api/market'){
 const mint=u.searchParams.get('mint');if(!isAddress(mint))return json(res,400,{error:'Invalid mint'});
 const hit=cache.get(mint);if(hit&&Date.now()-hit.time<20000)return json(res,200,hit.data);
 const pairs=await getJSON('https://api.dexscreener.com/token-pairs/v1/solana/'+mint);
 const pair=(Array.isArray(pairs)?pairs:[]).filter(p=>p.baseToken?.address===mint&&Number(p.priceUsd)>0).sort((a,b)=>(b.liquidity?.usd||0)-(a.liquidity?.usd||0))[0];
 if(!pair)return json(res,404,{error:'No market found'});
 const data={price:Number(pair.priceUsd),marketCap:pair.marketCap??null,liquidity:pair.liquidity?.usd??null,url:pair.url,updatedAt:new Date().toISOString()};if(cache.size>200)cache.clear();cache.set(mint,{time:Date.now(),data});return json(res,200,data);
 }
 if(u.pathname==='/api/balance'){
 const owner=u.searchParams.get('owner'),mint=u.searchParams.get('mint');if(!isAddress(owner)||!isAddress(mint))return json(res,400,{error:'Invalid address'});
 const data=await getJSON(rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTokenAccountsByOwner',params:[owner,{mint},{encoding:'jsonParsed',commitment:'confirmed'}]})});
 if(data.error||!Array.isArray(data.result?.value))throw Error('RPC unavailable');
 const balance=data.result.value.reduce((sum,v)=>sum+Number(v.account.data.parsed.info.tokenAmount.uiAmountString),0);return json(res,200,{balance});
 }
 if(u.pathname.startsWith('/api/'))return json(res,404,{error:'Not found'});
 const p=path.resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)&&p!==root)return json(res,403,{error:'Forbidden'});
 if(!(await stat(p)).isFile())return json(res,404,{error:'Not found'});
 const body=await readFile(p);res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream','Cache-Control':p.includes('/assets/')?'public, max-age=86400':'no-cache'});res.end(req.method==='HEAD'?undefined:body);
 }catch(e){if(req.url.startsWith('/api/'))return json(res,502,{error:'Data temporarily unavailable'});return json(res,404,{error:'Not found'});}
});
server.listen(port,'0.0.0.0',()=>console.log(`RIFT X listening on http://localhost:${port}`));
