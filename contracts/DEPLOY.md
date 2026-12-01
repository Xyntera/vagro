# X Layer ExplorerPassport deployment

Chain: X Layer (Kinetiq L2 on Arbitrum, settling to HyperEVM) - chain id 99901, gas in OKB.
Facts: https://docs.elysiumswap.finance/network.html
RPC: https://rpc.elysium.kinetiq.xyz (keyless) - game server proxies it same-origin at /ely-rpc
Explorer: https://www.okx.com/web3/explorer/xlayer

## Status - DEPLOYED 2026-12-01 ~22:08 IST
- Contract: 0x7Ea1B6Ff078F16956Ac5968411Fd173bD87C7752 (X Layer mainnet, chain 99901)
- Deploy tx: 0x6cf5d2df3ec2b79c95726349d49241bc1e65e93bf5c321bf1f265ce64ef32d41
- Deployer: 0x44c5048F2e0F548894Ae2c2360F00faA08f20867 (dedicated deployment wallet)
- Gas used 236,000 @ 0.50115 gwei = 0.0001183186 OKB (user funded 0.01 OKB + approved deploy)
- Verified post-deploy: code live (845 bytes), hasPassport(deployer)=false, stampsOf(deployer)=0
- Compiled with solc 0.8.24 (optimizer 200 runs); semantics tested on a local EVM earlier
  (mint, stamp, bitmap, double-stamp / invalid-city / no-passport reverts, per-address isolation).
- Passport panel now personalizes per player: wallet players see "<name>'s X Layer passport",
  guests see a Guest explorer label (name only counts with a wallet); plain-language explainer in-game.

## Deploy steps (once approved)
1. Read the deployment wallet private key from the vault entry
   "X Layer dedicated deployment wallet private key" into an env var (never print it).
2. From a node env with ethers@6:
   ContractFactory(abi, bytecode, new Wallet(PKEY, new JsonRpcProvider(RPC, 99901))).deploy()
   Bytecode/abi: compile contracts/ExplorerPassport.sol with solc 0.8.24 (hardhat or solc-js).
3. Verify on https://www.okx.com/web3/explorer/xlayer (address page shows the contract, PassportMinted works via a test mint from the deployment wallet is NOT required - read-only checks suffice).
4. Set PASSPORT_ADDRESS in public/elysium.js to the deployed address, commit, push, deploy.

## After deploy
- Client reads go through /ely-rpc (same-origin proxy, fixed upstream, server holds no keys).
- Writes (mint/stamp) are signed by each player's own wallet (window.ethereum); gas is paid
  by the player in OKB (~0.0000225 OKB per mint, ~0.000024 OKB per stamp at 0.5 gwei).
- City ids are the frozen 37-city map (0-36). Never renumber existing entries; append new cities only.
