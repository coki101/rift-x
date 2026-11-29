import {AnchorProvider,BN,Program,setProvider} from '@coral-xyz/anchor';
import {PublicKey,SystemProgram} from '@solana/web3.js';
import {getAssociatedTokenAddressSync,getMint} from '@solana/spl-token';
import {readFileSync} from 'node:fs';
import {addresses,parseUnits} from '../client';
function env(k:string){const v=process.env[k];if(!v)throw new Error(`Missing ${k}`);return v;}
const pk=(k:string)=>new PublicKey(env(k));
async function main(){
 const provider=AnchorProvider.env();setProvider(provider);
 // No implicit production writes. Use an explicit RPC and wallet path.
 if(!process.env.ANCHOR_PROVIDER_URL || !process.env.ANCHOR_WALLET)throw new Error('Set Anchor RPC and wallet explicitly');
 if(!/localhost|127\.0\.0\.1|devnet/.test(process.env.ANCHOR_PROVIDER_URL)&&process.env.ALLOW_MAINNET!=='YES')throw new Error('Mainnet disabled by default');
 const idl=JSON.parse(readFileSync('target/idl/rift_staking.json','utf8'));const program=new Program<any>(idl,provider);
 const mint=pk('RIFT_MINT'),admin=pk('RIFT_ADMIN'),tokenProgram=pk('RIFT_TOKEN_PROGRAM');
 const user=provider.wallet.publicKey;const a=addresses(program.programId,mint,admin,user);const command=process.argv[2];
 const {pool,principalVault,rewardVault,feeVault}=a;
 const base={pool,mint,tokenProgram};const m=await getMint(provider.connection,mint,'confirmed',tokenProgram);
 let signature:string;
 if(command==='init'){
   if(!user.equals(admin))throw new Error('Admin signer required');const cap=Number(env('RIFT_MAX_MULTIPLIER'));if(!Number.isInteger(cap)||cap<1||cap>100)throw new Error('Invalid cap');
   signature=await program.methods.initialize(pk('RIFT_ORACLE'),pk('RIFT_VERIFIER'),pk('RIFT_TREASURY'),cap).accountsStrict({...base,admin,principalVault,rewardVault,feeVault,systemProgram:SystemProgram.programId}).rpc();
 }else if(command==='fund'){
   signature=await program.methods.fundRewards(new BN(parseUnits(env('RIFT_FUND_TOKENS'),m.decimals).toString())).accountsStrict({...base,rewardVault,funder:user,source:getAssociatedTokenAddressSync(mint,user,false,tokenProgram)}).rpc();
 }else if(command==='price'){
   // Operational adapter must first obtain a reliable USDT price; manual test publication is not a production oracle.
   const price=parseUnits(env('RIFT_PRICE_USDT'),12);const t=Number(env('RIFT_PRICE_OBSERVED_AT'));if(!Number.isSafeInteger(t))throw new Error('Invalid timestamp');
   signature=await program.methods.updatePrice(new BN(price.toString()),new BN(t)).accountsStrict({pool,oracle:user}).rpc();
 }else if(command==='boost'){
   // Manual test attestation only. Never accept this number directly from a public API request.
   const position=addresses(program.programId,mint,admin,pk('RIFT_USER')).position!;const cents=parseUnits(env('RIFT_VERIFIED_USD'),2);
   signature=await program.methods.updateBoost(new BN(cents.toString())).accountsStrict({pool,position,verifier:user}).rpc();
 }else if(command==='pause'||command==='resume'){
   signature=await program.methods.pauseDeposits(command==='pause').accountsStrict({pool,admin:user}).rpc();
 }else if(command==='fees'||command==='surplus'){
   const amount=new BN(parseUnits(env('RIFT_WITHDRAW_TOKENS'),m.decimals).toString());
   signature=await program.methods[command==='fees'?'sweepFees':'recoverSurplus'](amount).accountsStrict({...base,rewardVault,feeVault,treasury:user,destination:getAssociatedTokenAddressSync(mint,user,false,tokenProgram)}).rpc();
 }else throw new Error('Commands: init, fund, price, boost, pause, resume, fees, surplus');
 console.log({program:program.programId.toBase58(),pool:pool.toBase58(),signature});
}
main().catch(e=>{console.error(e);process.exitCode=1;});
