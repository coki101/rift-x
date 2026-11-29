use anchor_lang::prelude::*;
use anchor_spl::token_interface::{self, Mint, TokenAccount, TokenInterface, TransferChecked};
use anchor_spl::token_2022::spl_token_2022::{self, extension::{BaseStateWithExtensions, ExtensionType, StateWithExtensions}};
mod math;
use math::*;
declare_id!("3FWfdkp8XXv2SXRmygMRMkd23pW9CV7GMFVayRU4cwrW");

#[program]
pub mod rift_staking {
    use super::*;
    pub fn initialize(ctx: Context<Initialize>, oracle: Pubkey, verifier: Pubkey, treasury: Pubkey, max_multiplier: u16) -> Result<()> {
        require!(Clock::get()?.unix_timestamp < END, RiftError::Closed);
        require!((1..=100).contains(&max_multiplier), RiftError::InvalidConfig);
        require!(oracle != Pubkey::default() && verifier != Pubkey::default() && treasury != Pubkey::default(), RiftError::InvalidConfig);
        validate_mint(&ctx.accounts.mint)?;
        let p=&mut ctx.accounts.pool;
        p.admin=ctx.accounts.admin.key(); p.mint=ctx.accounts.mint.key(); p.token_program=ctx.accounts.token_program.key();
        p.oracle=oracle; p.verifier=verifier; p.treasury=treasury; p.max_multiplier=max_multiplier;
        p.principal_vault=ctx.accounts.principal_vault.key(); p.reward_vault=ctx.accounts.reward_vault.key(); p.fee_vault=ctx.accounts.fee_vault.key(); p.bump=ctx.bumps.pool;
        Ok(())
    }
    // Trusted price attestation, USDT per whole token scaled by 10^12. No price is accepted from a depositor.
    pub fn update_price(ctx: Context<OracleAction>, price: u64, observed_at: i64) -> Result<()> {
        let now=Clock::get()?.unix_timestamp;
        require!(price>0 && observed_at<=now && observed_at>=now.saturating_sub(120) && observed_at>ctx.accounts.pool.price_at, RiftError::StalePrice);
        ctx.accounts.pool.price=price; ctx.accounts.pool.price_at=observed_at; Ok(())
    }
    pub fn pause_deposits(ctx: Context<AdminAction>, paused: bool) -> Result<()> {ctx.accounts.pool.paused=paused; Ok(())}
    pub fn open_position(ctx: Context<OpenPosition>) -> Result<()> {
        require!(Clock::get()?.unix_timestamp<END,RiftError::Closed);
        let q=&mut ctx.accounts.position; q.pool=ctx.accounts.pool.key(); q.user=ctx.accounts.user.key(); q.last_at=Clock::get()?.unix_timestamp; q.multiplier=1; q.bump=ctx.bumps.position; Ok(())
    }
    // Absolute cumulative verified earnings (USD cents); idempotent and monotonic.
    // External verifier must deduplicate real Pump.fun reward events by mint and user.
    pub fn update_boost(ctx: Context<BoostAction>, cumulative_cents: u64) -> Result<()> {
        let now=Clock::get()?.unix_timestamp; require!(now<END,RiftError::Closed);
        let q=&mut ctx.accounts.position;
        require!(cumulative_cents>=q.earnings_cents,RiftError::InvalidEarnings);
        settle(q,now)?; q.earnings_cents=cumulative_cents;
        q.multiplier=multiplier(cumulative_cents,ctx.accounts.pool.max_multiplier);
        emit!(BoostUpdated{user:q.user,earnings_cents:cumulative_cents,multiplier:q.multiplier}); Ok(())
    }
    pub fn fund_rewards(ctx: Context<Fund>, amount: u64) -> Result<()> {
        require!(amount>0,RiftError::InvalidAmount);
        transfer(&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.source,&ctx.accounts.reward_vault,ctx.accounts.funder.to_account_info(),amount,&[])
    }
    // expected_net protects the user's transaction preview against unexpected amount changes.
    pub fn stake(ctx: Context<UserAction>, amount:u64, expected_net:u64) -> Result<()> {
        let now=Clock::get()?.unix_timestamp;
        let p=&mut ctx.accounts.pool; let q=&mut ctx.accounts.position;
        require!(!p.paused && now<END,RiftError::Closed);
        require!(p.price>0 && p.price_at<=now && p.price_at>=now.saturating_sub(120),RiftError::StalePrice);
        require!(amount>0 && minimum(amount,p.price,ctx.accounts.mint.decimals),RiftError::Minimum);
        let f=fee(amount); let net=sub(amount,f)?; require!(net==expected_net && net>0,RiftError::InvalidAmount);
        settle(q,now)?;
        let extra=reserve(net,p.max_multiplier,(END-now) as u64)?;
        let reserved=add(p.reserved,extra)?;
        require!(ctx.accounts.reward_vault.amount>=reserved,RiftError::InsufficientReserve);
        p.reserved=reserved; q.reserved=add(q.reserved,extra)?; p.total_staked=add(p.total_staked,net)?; q.principal=add(q.principal,net)?;
        let user=ctx.accounts.user.to_account_info();
        transfer(&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.user_tokens,&ctx.accounts.principal_vault,user.clone(),net,&[])?;
        transfer(&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.user_tokens,&ctx.accounts.fee_vault,user,f,&[])?;
        emit!(Operation{user:q.user,kind:0,gross:amount,fee:f,net}); Ok(())
    }
    // Claims are independent of principal. amount=0 means claim all; min_net protects confirmation.
    pub fn claim(ctx: Context<UserAction>, amount:u64, min_net:u64) -> Result<()> {
        let p=&mut ctx.accounts.pool; let q=&mut ctx.accounts.position;
        settle(q,Clock::get()?.unix_timestamp)?;
        let gross=if amount==0 {q.accrued}else{amount};
        require!(gross>0 && gross<=q.accrued,RiftError::InvalidAmount);
        let f=fee(gross); let net=sub(gross,f)?; require!(net>=min_net,RiftError::InvalidAmount);
        q.accrued=sub(q.accrued,gross)?; q.reserved=sub(q.reserved,gross)?; p.reserved=sub(p.reserved,gross)?;
        q.claimed=add(q.claimed,gross)?;
        payout(p,&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.reward_vault,&ctx.accounts.user_tokens,&ctx.accounts.fee_vault,net,f)?;
        emit!(Operation{user:q.user,kind:1,gross,fee:f,net}); Ok(())
    }
    // Partial or full principal withdrawal, only after the fixed on-chain deadline.
    pub fn unstake(ctx: Context<UserAction>, amount:u64, min_net:u64) -> Result<()> {
        let now=Clock::get()?.unix_timestamp; require!(now>=END,RiftError::Locked);
        let p=&mut ctx.accounts.pool; let q=&mut ctx.accounts.position; settle(q,now)?;
        let gross=if amount==0 {q.principal}else{amount}; require!(gross>0 && gross<=q.principal,RiftError::InvalidAmount);
        let f=fee(gross); let net=sub(gross,f)?; require!(net>=min_net,RiftError::InvalidAmount);
        q.principal=sub(q.principal,gross)?; p.total_staked=sub(p.total_staked,gross)?;
        // Accrual ends at END. All remaining actual accrued rewards stay reserved.
        let excess=sub(q.reserved,q.accrued)?; q.reserved=q.accrued; p.reserved=sub(p.reserved,excess)?;
        payout(p,&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.principal_vault,&ctx.accounts.user_tokens,&ctx.accounts.fee_vault,net,f)?;
        emit!(Operation{user:q.user,kind:2,gross,fee:f,net}); Ok(())
    }
    // Treasury can collect fees only; it has no path to the principal vault.
    pub fn sweep_fees(ctx: Context<TreasuryAction>, amount:u64)->Result<()> {
        require!(amount>0,RiftError::InvalidAmount);
        let p=&ctx.accounts.pool; let bump=[p.bump]; let seeds:&[&[u8]]=&[b"pool",p.mint.as_ref(),p.admin.as_ref(),&bump];
        transfer(&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.fee_vault,&ctx.accounts.destination,p.to_account_info(),amount,&[seeds])
    }
    // After END, only unreserved rewards can be recovered; accrued obligations cannot be swept.
    pub fn recover_surplus(ctx: Context<TreasuryAction>, amount:u64)->Result<()> {
        require!(Clock::get()?.unix_timestamp>=END,RiftError::Locked);
        let p=&ctx.accounts.pool; require!(amount>0 && amount<=sub(ctx.accounts.reward_vault.amount,p.reserved)?,RiftError::InsufficientReserve);
        let bump=[p.bump]; let seeds:&[&[u8]]=&[b"pool",p.mint.as_ref(),p.admin.as_ref(),&bump];
        transfer(&ctx.accounts.token_program,&ctx.accounts.mint,&ctx.accounts.reward_vault,&ctx.accounts.destination,p.to_account_info(),amount,&[seeds])
    }
}

fn validate_mint(mint:&InterfaceAccount<Mint>)->Result<()> {
    require!(mint.decimals<=18 && mint.freeze_authority.is_none() && mint.mint_authority.is_none(),RiftError::UnsupportedMint);
    let info=mint.to_account_info();
    if *info.owner==spl_token_2022::ID {
        let data=info.try_borrow_data()?;
        let state=StateWithExtensions::<spl_token_2022::state::Mint>::unpack(&data).map_err(|_|error!(RiftError::UnsupportedMint))?;
        for extension in state.get_extension_types().map_err(|_|error!(RiftError::UnsupportedMint))? {
            require!(matches!(extension,ExtensionType::MetadataPointer|ExtensionType::TokenMetadata),RiftError::UnsupportedMint);
        }
    }
    Ok(())
}
fn settle(q:&mut Position, now:i64)->Result<()> {
    let t=now.min(END); if t<=q.last_at{return Ok(())}
    let n=reward_numerator(q.principal,q.multiplier,(t-q.last_at) as u64)?.checked_add(q.remainder).ok_or_else(||error!(RiftError::Math))?;
    q.accrued=add(q.accrued,to_u64(n/DENOM)?)?; q.remainder=n%DENOM; q.last_at=t;
    require!(q.accrued<=q.reserved,RiftError::InsufficientReserve); Ok(())
}
fn transfer<'info>(program:&Interface<'info,TokenInterface>,mint:&InterfaceAccount<'info,Mint>,source:&InterfaceAccount<'info,TokenAccount>,dest:&InterfaceAccount<'info,TokenAccount>,authority:AccountInfo<'info>,amount:u64,seeds:&[&[&[u8]]])->Result<()> {
    if amount==0{return Ok(())}
    require!(source.key()!=dest.key(),RiftError::InvalidConfig);
    token_interface::transfer_checked(CpiContext::new_with_signer(program.to_account_info(),TransferChecked{from:source.to_account_info(),mint:mint.to_account_info(),to:dest.to_account_info(),authority},seeds),amount,mint.decimals)
}
fn payout<'info>(p:&Account<'info,Pool>,program:&Interface<'info,TokenInterface>,mint:&InterfaceAccount<'info,Mint>,source:&InterfaceAccount<'info,TokenAccount>,dest:&InterfaceAccount<'info,TokenAccount>,fees:&InterfaceAccount<'info,TokenAccount>,net:u64,f:u64)->Result<()> {
    let bump=[p.bump]; let seeds:&[&[u8]]=&[b"pool",p.mint.as_ref(),p.admin.as_ref(),&bump];
    transfer(program,mint,source,dest,p.to_account_info(),net,&[seeds])?;
    transfer(program,mint,source,fees,p.to_account_info(),f,&[seeds])
}

#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub admin:Pubkey,pub mint:Pubkey,pub token_program:Pubkey,pub oracle:Pubkey,pub verifier:Pubkey,pub treasury:Pubkey,
    pub principal_vault:Pubkey,pub reward_vault:Pubkey,pub fee_vault:Pubkey,
    pub max_multiplier:u16,pub bump:u8,pub paused:bool,pub price:u64,pub price_at:i64,pub total_staked:u64,pub reserved:u64,
}
#[account]
#[derive(InitSpace)]
pub struct Position {pub pool:Pubkey,pub user:Pubkey,pub principal:u64,pub accrued:u64,pub reserved:u64,pub claimed:u64,pub earnings_cents:u64,pub last_at:i64,pub remainder:u128,pub multiplier:u16,pub bump:u8}
#[event]
pub struct Operation {pub user:Pubkey,pub kind:u8,pub gross:u64,pub fee:u64,pub net:u64}
#[event]
pub struct BoostUpdated {pub user:Pubkey,pub earnings_cents:u64,pub multiplier:u16}

#[derive(Accounts)]
pub struct Initialize<'info>{
    #[account(mut)] pub admin:Signer<'info>,
    #[account(mint::token_program=token_program)] pub mint:InterfaceAccount<'info,Mint>,
    #[account(init,payer=admin,space=8+Pool::INIT_SPACE,seeds=[b"pool",mint.key().as_ref(),admin.key().as_ref()],bump)] pub pool:Account<'info,Pool>,
    #[account(init,payer=admin,seeds=[b"principal",pool.key().as_ref()],bump,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub principal_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(init,payer=admin,seeds=[b"rewards",pool.key().as_ref()],bump,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub reward_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(init,payer=admin,seeds=[b"fees",pool.key().as_ref()],bump,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub fee_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    pub token_program:Interface<'info,TokenInterface>, pub system_program:Program<'info,System>,
}
#[derive(Accounts)]
pub struct OracleAction<'info>{pub oracle:Signer<'info>,#[account(mut,has_one=oracle)] pub pool:Account<'info,Pool>}
#[derive(Accounts)]
pub struct AdminAction<'info>{pub admin:Signer<'info>,#[account(mut,has_one=admin)] pub pool:Account<'info,Pool>}
#[derive(Accounts)]
pub struct OpenPosition<'info>{
    #[account(mut)] pub user:Signer<'info>,pub pool:Account<'info,Pool>,
    #[account(init,payer=user,space=8+Position::INIT_SPACE,seeds=[b"position",pool.key().as_ref(),user.key().as_ref()],bump)] pub position:Account<'info,Position>,
    pub system_program:Program<'info,System>,
}
#[derive(Accounts)]
pub struct BoostAction<'info>{pub verifier:Signer<'info>,#[account(has_one=verifier)] pub pool:Account<'info,Pool>,
    #[account(mut,has_one=pool,seeds=[b"position",pool.key().as_ref(),position.user.as_ref()],bump=position.bump)] pub position:Account<'info,Position>}
#[derive(Accounts)]
pub struct Fund<'info>{pub funder:Signer<'info>,#[account(has_one=mint,has_one=token_program,has_one=reward_vault)] pub pool:Account<'info,Pool>,
    #[account(mint::token_program=token_program)] pub mint:InterfaceAccount<'info,Mint>,
    #[account(mut,token::mint=mint,token::authority=funder,token::token_program=token_program)] pub source:InterfaceAccount<'info,TokenAccount>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub reward_vault:Box<InterfaceAccount<'info,TokenAccount>>,pub token_program:Interface<'info,TokenInterface>}
#[derive(Accounts)]
pub struct UserAction<'info>{
    pub user:Signer<'info>,
    #[account(mut,has_one=mint,has_one=token_program,has_one=principal_vault,has_one=reward_vault,has_one=fee_vault,seeds=[b"pool",pool.mint.as_ref(),pool.admin.as_ref()],bump=pool.bump)] pub pool:Account<'info,Pool>,
    #[account(mut,has_one=pool,has_one=user,seeds=[b"position",pool.key().as_ref(),user.key().as_ref()],bump=position.bump)] pub position:Account<'info,Position>,
    #[account(mint::token_program=token_program)] pub mint:InterfaceAccount<'info,Mint>,
    #[account(mut,token::mint=mint,token::authority=user,token::token_program=token_program)] pub user_tokens:InterfaceAccount<'info,TokenAccount>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub principal_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub reward_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub fee_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    pub token_program:Interface<'info,TokenInterface>,
}
#[derive(Accounts)]
pub struct TreasuryAction<'info>{
    pub treasury:Signer<'info>,
    #[account(has_one=treasury,has_one=mint,has_one=token_program,has_one=reward_vault,has_one=fee_vault,seeds=[b"pool",pool.mint.as_ref(),pool.admin.as_ref()],bump=pool.bump)] pub pool:Account<'info,Pool>,
    #[account(mint::token_program=token_program)] pub mint:InterfaceAccount<'info,Mint>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub reward_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(mut,token::mint=mint,token::authority=pool,token::token_program=token_program)] pub fee_vault:Box<InterfaceAccount<'info,TokenAccount>>,
    #[account(mut,token::mint=mint,token::authority=treasury,token::token_program=token_program)] pub destination:InterfaceAccount<'info,TokenAccount>,pub token_program:Interface<'info,TokenInterface>,
}
#[error_code]
pub enum RiftError{
    #[msg("Arithmetic overflow or underflow")] Math,
    #[msg("Deposits or boosts closed")] Closed,
    #[msg("Invalid pool configuration")] InvalidConfig,
    #[msg("Unsupported mint authorities or extensions")] UnsupportedMint,
    #[msg("Price missing, stale or invalid")] StalePrice,
    #[msg("Minimum gross deposit is 20 USDT")] Minimum,
    #[msg("Reward reserve cannot cover obligations")] InsufficientReserve,
    #[msg("Invalid amount or minimum output")] InvalidAmount,
    #[msg("Capital is locked until December 5, 2026 19:00 UTC")] Locked,
    #[msg("Cumulative earnings cannot decrease")] InvalidEarnings,
}
