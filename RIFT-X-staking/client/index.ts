import {AnchorProvider, BN, Idl, Program} from '@coral-xyz/anchor';
import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import {getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction} from '@solana/spl-token';
export const UNLOCK_AT = 1796497200;
export const DENOM = 31536000n*10000n;
export const FEE_BPS = 100n;
export const fee = (n:bigint)=>n/100n;
const bn = (n:bigint)=>new BN(n.toString());
export function addresses(program:PublicKey,mint:PublicKey,admin:PublicKey,user?:PublicKey){
  const pda=(seed: string,...keys:PublicKey[])=>PublicKey.findProgramAddressSync([Buffer.from(seed),...keys.map(k=>k.toBuffer())],program)[0];
  const pool=pda('pool',mint,admin);
  return {pool,principalVault:pda('principal',pool),rewardVault:pda('rewards',pool),feeVault:pda('fees',pool),position:user?pda('position',pool,user):undefined};
}
export function parseUnits(value:string,decimals:number):bigint {
  if(!Number.isInteger(decimals)||decimals<0||decimals>18||!/^\d+(\.\d+)?$/.test(value))throw new Error('Invalid amount');
  const [whole,fraction='']=value.split('.'); if(fraction.length>decimals)throw new Error('Too many decimal places');
  const n=BigInt(whole)*10n**BigInt(decimals)+BigInt(fraction.padEnd(decimals,'0')||'0');
  if(n>18446744073709551615n)throw new Error('Amount exceeds u64'); return n;
}
export function estimateClaim(position:{principal:any;accrued:any;lastAt:any;remainder:any;multiplier:number},now:number):bigint{
  const elapsed=BigInt(Math.max(0,Math.min(now,UNLOCK_AT)-Number(position.lastAt.toString())));
  return BigInt(position.accrued.toString())+(BigInt(position.principal.toString())*3000n*BigInt(position.multiplier)*elapsed+BigInt(position.remainder.toString()))/DENOM;
}
// Caller supplies a trusted, generated IDL and pins the audited program, admin and mint.
// Works with AnchorProvider wrapping a Phantom-compatible wallet; never signs server-side.
export class RiftClient {
  readonly program:Program<any>; readonly keys:ReturnType<typeof addresses>;
  constructor(readonly provider:AnchorProvider,idl:Idl,readonly programId:PublicKey,readonly mint:PublicKey,readonly admin:PublicKey,readonly tokenProgram:PublicKey){
    if(idl.address!==programId.toBase58())throw new Error('IDL program mismatch');
    this.program=new Program(idl,provider); this.keys=addresses(programId,mint,admin,provider.wallet.publicKey);
  }
  async state(){return {pool:await (this.program.account as any).pool.fetch(this.keys.pool),position:await (this.program.account as any).position.fetchNullable(this.keys.position!) };}
  private accounts(){const user=this.provider.wallet.publicKey;return {user,pool:this.keys.pool,position:this.keys.position!,mint:this.mint,userTokens:getAssociatedTokenAddressSync(this.mint,user,false,this.tokenProgram),principalVault:this.keys.principalVault,rewardVault:this.keys.rewardVault,feeVault:this.keys.feeVault,tokenProgram:this.tokenProgram};}
  // Build only: the UI MUST show gross/fee/net and request explicit Phantom confirmation.
  async buildStake(gross:bigint){
    if(gross<=0n)throw new Error('Invalid amount'); const a=this.accounts(),tx=new Transaction();
    if(!(await (this.program.account as any).position.fetchNullable(a.position)))tx.add(await this.program.methods.openPosition().accountsStrict({user:a.user,pool:a.pool,position:a.position,systemProgram:SystemProgram.programId}).instruction());
    tx.add(await this.program.methods.stake(bn(gross),bn(gross-fee(gross))).accountsStrict(a).instruction());return tx;
  }
  async buildClaim(gross:bigint){return this.buildPayout('claim',gross);}
  async buildUnstake(gross:bigint){return this.buildPayout('unstake',gross);}
  private async buildPayout(kind:'claim'|'unstake',gross:bigint){
    if(gross<=0n)throw new Error('Specify exact amount to confirm fees'); const a=this.accounts();
    return new Transaction().add(createAssociatedTokenAccountIdempotentInstruction(a.user,a.userTokens,a.user,this.mint,this.tokenProgram),await this.program.methods[kind](bn(gross),bn(gross-fee(gross))).accountsStrict(a).instruction());
  }
}
