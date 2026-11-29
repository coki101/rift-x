import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tsImport} from 'tsx/esm/api';
import {CONFIG,idlPath} from './runtime-config.mjs';

const require=createRequire(import.meta.url);
const {AnchorProvider}=require('@coral-xyz/anchor');
const {PublicKey,Connection}=require('@solana/web3.js');
const {getMint}=require('@solana/spl-token');
const module=await tsImport('./RIFT-X-staking/client/index.ts',import.meta.url);
const {RiftClient,parseUnits,estimateClaim,fee}=module.default??module;
const connection=new Connection(process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com','confirmed');

function format(units,decimals){
  const digits=String(units).padStart(decimals+1,'0');
  return decimals ? (digits.slice(0,-decimals)+'.'+digits.slice(-decimals)).replace(/0+$/,'').replace(/\.$/,'') : digits;
}

export async function stakingRequest(params){
  const mint=new PublicKey(CONFIG.mint), user=new PublicKey(params.get('owner'));
  const program=new PublicKey(CONFIG.stakingProgram),admin=new PublicKey(CONFIG.stakingAdmin);
  const idl=JSON.parse(await readFile(idlPath,'utf8'));
  const mintAccount=await connection.getAccountInfo(mint);
  if(!mintAccount)throw Error('Mint unavailable');
  const token=mintAccount.owner;
  const {decimals}=await getMint(connection,mint,'confirmed',token);
  // The server prepares unsigned instructions. Only the connected wallet can authorize them.
  const client=new RiftClient(new AnchorProvider(connection,{publicKey:user},{}),idl,program,mint,admin,token);
  const {pool,position}=await client.state();
  const principal=BigInt(position?.principal.toString()??0);
  const claim=position?estimateClaim(position,Math.floor(Date.now()/1000)):0n;
  const kind=params.get('action');
  if(!kind)return {total:format(pool.totalStaked,decimals),staked:format(principal,decimals),claim:format(claim,decimals),maxMultiplier:Number(pool.maxMultiplier), publishedEarnings:Number(position?.earningsCents?.toString()??0)/100,multiplier:position?.multiplier??1};
  const gross=parseUnits(params.get('amount')||'',decimals);
  if((kind==='claim'&&gross>claim)||(kind==='unstake'&&gross>principal))throw Error('Amount exceeds position');
  const builders={stake:'buildStake',claim:'buildClaim',unstake:'buildUnstake'};
  if(!Object.hasOwn(builders,kind))throw Error('Unknown operation');
  const tx=await client[builders[kind]](gross);
  tx.feePayer=user;
  tx.recentBlockhash=(await connection.getLatestBlockhash()).blockhash;
  return {wire:tx.serialize({requireAllSignatures:false}).toString('base64'),gross:format(gross,decimals),fee:format(fee(gross),decimals),net:format(gross-fee(gross),decimals)};
}
