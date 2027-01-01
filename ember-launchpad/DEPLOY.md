# Ember - deploy to X Layer mainnet

Chain: 196. RPC: https://rpc.xlayer.tech. Gas at the time of writing: 0.02 gwei.
Deployer: 0x44c5048F2e0F548894Ae2c2360F00faA08f20867 (the dedicated deployment wallet).
Everything below was dry-run against a fork of X Layer mainnet, so it is proven against the deployed
Uniswap v4 PoolManager, not only against a local build. That run cost 7,909,240 gas = 0.000316 OKB at
0.02 gwei, which is the number the real deploy is held to.

> The three addresses in the dry-run section below are from a throwaway fork of mainnet. They are shape
> only: never copy them into the site, the docs or a message. The real ones come from the broadcast.

## What is being deployed

| Contract | Constructor arguments |
| --- | --- |
| `EmberLocker` | `IPoolManager poolManager` = `0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32` (Uniswap v4 PoolManager on X Layer, verified live) |
| `EmberLaunchpad` | `IPoolManager poolManager` = `0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32`, `EmberLocker locker` = the EmberLocker address from the step above |
| binding | `locker.setLaunchpad(<EmberLaunchpad address>)`, sent once from the deployer. The launchpad refuses to launch until this is done, and it can never be changed. |

Then one launch, which deploys the token and its pool:

```solidity
EmberLaunchpad.LaunchParams({
    name: "Ember",
    symbol: "EMBER",
    supply: 1_000_000_000e18,          // 1,000,000,000, 18 decimals
    contractURI: "https://www.vagro.xyz", // ERC-7572 metadata link
    fee: 30_000,                        // 3% pool fee, in hundredths of a bip
    tickSpacing: 200,
    seedTokens: 1_000_000_000e18,       // the whole supply seeds the pool
    openingFdv: 10e18,                  // opening FDV, 10 OKB
    taxBps: 0,                          // EMBER is untaxed
    taxRecipient: address(0),           // ignored when taxBps is 0
    feeRecipient: address(0)            // 0 means the creator (the deployer)
})
```

`launch` is gated: the deployer may always launch, anyone else only after `openForever()` is called,
and that switch cannot be undone. Do not open it until he says so.

## Commands

```bash
export PATH="$PATH:$HOME/.foundry/bin"
cd ember-launchpad
PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url https://rpc.xlayer.tech --broadcast
```

That one script does the whole sequence: deploy the locker, deploy the launchpad, bind them, launch EMBER,
and print the four addresses.

## Cost

Measured on the fork: 7,909,240 gas. At 0.02 gwei that is 0.000316 OKB for the whole deploy plus the EMBER
launch. The proof buy afterwards is capped at 0.0005 OKB including gas.

## Sourcify

Each contract is verified from its own standard JSON input:

```bash
forge verify-contract <address> src/EmberLocker.sol:EmberLocker \
  --chain 196 --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(address)" 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32)

forge verify-contract <launchpad> src/EmberLaunchpad.sol:EmberLaunchpad \
  --chain 196 --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(address,address)" 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32 <locker>)

forge verify-contract <token> src/EmberToken.sol:EmberToken \
  --chain 196 --verifier sourcify --verifier-url https://sourcify.dev/server \
  --constructor-args $(cast abi-encode "constructor(string,string,uint256,string,uint16,address,address,address)" \
    "Ember" "EMBER" 1000000000000000000000000000 "https://www.vagro.xyz" 0 \
    <creator> 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32 <locker>)
```

Compiler settings to match: solc 0.8.26, optimizer on, 200 runs, evm version cancun.

## Deployed - X Layer mainnet (chain 196), 1 Jan 2027

Deployed from `0x44c5048F2e0F548894Ae2c2360F00faA08f20867` at 0.03 gwei. Total 5,884,724 gas =
0.00017654172 OKB, which is the deployer wallet's balance change.

| what | address | tx | block | gas |
| --- | --- | --- | --- | --- |
| EmberLocker | `0x569e75cb9238dA74Ecc87A1152237C4730b132EF` | `0xf15556892298b36c903ab1c2a9a21795222c21642da025ce3f13ebca5d88308b` | 80,055,951 | 1,339,301 |
| EmberLaunchpad | `0x343B8C8930c7Bd955fA4B045C690D75e73236076` | `0x51a21953e139a7084aa08ed1fb5cf6c0304afca5f7eac22b05841dd7a95d19ba` | 80,055,951 | 3,107,339 |
| locker.setLaunchpad | - | `0xb512cbe9fac235dc6698e65c5eb7cc8b057866e17dd32599a0cf839f8a1b6927` | 80,055,952 | 45,230 |
| launch EMBER | token `0xa06A3b3015986B5a4acC0245d9298D6f10A2CD56` | `0x5b18601ea01fa7bd8304671eb3d8e55442b2bafe34bf829e38396e021997bc9c` | 80,055,952 | 1,392,854 |

EMBER poolId `0x404b7b96426d6bce74a0bc7688ea699d22a04f164b997fb011169cfc48508bed`. All three verified on
Sourcify (locker and launchpad exact on creation and runtime; the token exact on runtime - it is created
inside the launch transaction, so there is no creation bytecode to match).

Forge's broadcast file lists these transactions out of nonce order and attaches `contractAddress` to the
wrong hash; the rows above are mapped from each receipt, not from that file.

## After the deploy

1. One buy of at most 0.0005 OKB through the pool to prove trading and fee accrual, then `claim(poolId)`
   and confirm the creator's balance moved. Report the wallet balance change as the cost.
2. Nothing else. No announcement, no public launch, `open` stays false.
