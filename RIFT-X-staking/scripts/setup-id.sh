#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p target/deploy
KEY=target/deploy/rift_staking-keypair.json
if [[ ! -f "$KEY" ]]; then solana-keygen new --no-bip39-passphrase --silent -o "$KEY"; fi
NEW=$(solana-keygen pubkey "$KEY")
python3 - "$NEW" <<'PY'
import sys,re,pathlib
new=sys.argv[1]
p=pathlib.Path('programs/rift_staking/src/lib.rs'); p.write_text(re.sub(r'declare_id!\("[^"]+"\)',f'declare_id!("{new}")',p.read_text()))
p=pathlib.Path('Anchor.toml'); p.write_text(re.sub(r'rift_staking = "[^"]+"',f'rift_staking = "{new}"',p.read_text()))
print('Program ID:',new)
PY
