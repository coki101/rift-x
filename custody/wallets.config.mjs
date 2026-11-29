// RIFT X - Backend custody wallet configuration.
// Enter ONLY public Solana addresses. Never put seed phrases or private keys here.
// This file is versioned in a PUBLIC GitHub repository.
// Fill all three addresses, or leave all empty to use environment variables.
export const WALLET_CONFIG = Object.freeze({
  principal: '8r7wUxCCRkRn1wrZbbGzA7fcErrzi7d7tFyRQpKhJ3mz', // Deposits and principal repayments
  rewards: '8WwoGTEEFJpZm2XzFWtgXU8fG7vzkYDabh1N2ZTGmhFZ',   // Prefunded reward reserve
  treasury: 'AnUR2SHSUEoCsVthsXaLMzSG7zrPuysaTqzojfsscSwy'   // Protocol fees (1%, native SOL)
});
