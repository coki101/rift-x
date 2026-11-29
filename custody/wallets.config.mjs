// RIFT X - Backend custody wallet configuration.
// Enter ONLY public Solana addresses. Never put seed phrases or private keys here.
// This file is versioned in a PUBLIC GitHub repository.
// Fill all three addresses, or leave all empty to use environment variables.
export const WALLET_CONFIG = Object.freeze({
  principal: '', // Deposits and principal repayments
  rewards: '',   // Prefunded reward reserve
  treasury: ''   // Protocol fees (1%)
});
