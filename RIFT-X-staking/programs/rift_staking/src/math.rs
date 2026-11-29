use anchor_lang::prelude::*;
use crate::RiftError;
pub const END: i64 = 1796497200; // 2026-12-05 19:00 UTC
pub const YEAR: u128 = 365 * 86400;
pub const DENOM: u128 = YEAR * 10_000;
pub const BASE_BPS: u128 = 3000;
pub const PRICE_SCALE: u128 = 1_000_000_000_000;
pub const MIN_USDT: u128 = 20 * PRICE_SCALE;
pub fn add(a:u64,b:u64)->Result<u64>{a.checked_add(b).ok_or_else(||error!(RiftError::Math))}
pub fn sub(a:u64,b:u64)->Result<u64>{a.checked_sub(b).ok_or_else(||error!(RiftError::Math))}
pub fn to_u64(a:u128)->Result<u64>{u64::try_from(a).map_err(|_|error!(RiftError::Math))}
pub fn fee(a:u64)->u64{a/100}
pub fn multiplier(cents:u64,cap:u16)->u16{(cents/1000).max(1).min(cap as u64) as u16}
pub fn minimum(amount:u64,price:u64,decimals:u8)->bool{
    (amount as u128)*(price as u128) >= MIN_USDT*10u128.pow(decimals as u32)
}
pub fn reward_numerator(amount:u64, mult:u16, seconds:u64)->Result<u128>{
    (amount as u128).checked_mul(BASE_BPS).and_then(|v|v.checked_mul(mult as u128)).and_then(|v|v.checked_mul(seconds as u128)).ok_or_else(||error!(RiftError::Math))
}
pub fn reserve(amount:u64,cap:u16,seconds:u64)->Result<u64>{
    let n=reward_numerator(amount,cap,seconds)?;
    to_u64(n/DENOM + u128::from(n%DENOM != 0))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn tiers(){assert_eq!(multiplier(1999,10),1);assert_eq!(multiplier(2000,10),2);assert_eq!(multiplier(3000,10),3);assert_eq!(multiplier(u64::MAX,10),10);}
    #[test] fn minimum_and_fee(){assert!(minimum(100_000_000_000,200_000_000,6));assert!(!minimum(99_999_999_999,200_000_000,6));assert_eq!(fee(100),1);}
    #[test] fn funded_bound(){assert_eq!(reserve(1_000_000,10,YEAR as u64).unwrap(),3_000_000);assert_eq!(reserve(1,1,1).unwrap(),1);}
}
