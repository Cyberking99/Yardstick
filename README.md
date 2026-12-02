# Yardstick

**Curators get paid only for beating the passive benchmark, and they have to prove it onchain.**

Yardstick is a Uniswap v4 hook for curated liquidity, built for the Atrium Academy Uniswap Hook Incubator
(UHI11, theme: *Active Management & Curation*).

## The problem

LP vault managers are usually paid a cut of trading fees whether or not their active management added value.
A curator who rebalances poorly and locks in impermanent loss still gets paid, and depositors cannot tell skill from luck.

## How Yardstick works

- **Curator vaults.** Each vault is a concentrated-liquidity position held by the hook and managed by a curator.
  Depositors receive ERC-6909 shares.
- **Benchmarked performance fees.** At creation, the hook fixes a passive reference position: the same range,
  held without changes. A permanent dust position keeps that range's fee accounting accurate. Curators earn a
  performance fee only on share-price returns above this benchmark (with a high-water mark, settled once per
  period at time-averaged prices).
- **Curator League.** Several curator vaults compete on the same pool. Each curator's measured performance against
  the benchmark is their reputation, and new deposits are routed toward the curators who beat it.

## Live on Unichain Sepolia

**App:** https://yardstick-lime.vercel.app (opens in demo mode; switch to Live to read these contracts). Mirror: https://cyberking99.github.io/Yardstick/

All contracts verified on Uniscan.

| Contract | Address |
| --- | --- |
| YardstickHook | [`0xF372E71ACE1BaB6f6251934289035137B8ff1080`](https://sepolia.uniscan.xyz/address/0xF372E71ACE1BaB6f6251934289035137B8ff1080#code) |
| CuratorLeague | [`0x713dE6CCBc9620F19593541A6d59817bdBb3DcA6`](https://sepolia.uniscan.xyz/address/0x713dE6CCBc9620F19593541A6d59817bdBb3DcA6#code) |
| EpochSettler | [`0x62F3C7E91E19ed31945d3831a806Ce0114a2f905`](https://sepolia.uniscan.xyz/address/0x62F3C7E91E19ed31945d3831a806Ce0114a2f905#code) |
| YDB (token0) | [`0x1Bdc8003359D7D6A9EFf0BCA14047c74C95693a3`](https://sepolia.uniscan.xyz/address/0x1Bdc8003359D7D6A9EFf0BCA14047c74C95693a3#code) |
| YDA (token1) | [`0xFF562ACa245AA48662842EEF647e06Ce059f5BD4`](https://sepolia.uniscan.xyz/address/0xFF562ACa245AA48662842EEF647e06Ce059f5BD4#code) |

Pool id `0xdfa17825a185e7f147e11709d2f9f8c30d490929f26f1893e21f57c9777abe76` (0.3% fee, tick spacing 60). Vault 1 charges a 20% performance fee and vault 2 charges 10%, both on a ±600-tick benchmark. Epoch 1 hour, TWAP window 5 minutes, minimum track record 1 hour.

### Live track record

`script/04_DemoActivity.s.sol` gave the deployment real history. Vault 1's curator narrowed its range to ±120 ticks ([rebalance tx](https://sepolia.uniscan.xyz/tx/0x4643abe9e7c532ecb0f5cc9036be45cc14dfab34c3a245a198d0c400ddef8384)), 200 swaps generated fees, and `EpochSettler.performUpkeep` settled the epoch ([settle tx](https://sepolia.uniscan.xyz/tx/0x773a1602ecf532ad1b64d995e13cec00552053e5b383cda88ce08bd59c60aeb2)), the same call Chainlink Automation makes.

| Vault | Range | Vault return | Benchmark return | Alpha (after fee) |
| --- | --- | --- | --- | --- |
| 1 (20% fee) | ±120 | +1.80% | +0.43% | 1.0136, league leader |
| 2 (10% fee) | ±600 (same as benchmark) | +0.43% | +0.43% | 1.0000 |

The narrow range earned more fees per unit of value than the passive benchmark, so only vault 1's curator was paid a performance fee.

```shell
forge script script/04_DemoActivity.s.sol --rpc-url https://sepolia.unichain.org --broadcast
# env: ROUND_TRIPS (20), SWAP_AMOUNT (3e18), REBALANCE (true), SETTLE (true), NARROW_TICKS (120)
```

## Status

Work in progress for the UHI11 hookathon (Nov 16 to Dec 3, 2026).

| Feature | Status |
|---|---|
| Curator vaults, shares, hook-owned liquidity, dust benchmark position | done |
| Time-averaged price oracle | done |
| Benchmark valuation and high-water-mark performance fee | done |
| Curator rebalancing with price bounds and cooldown | done |
| Curator League deposit router and leaderboard | done |
| Chainlink Automation upkeep for epoch settlement | done |

## Contracts

| Contract | Role |
|---|---|
| `src/YardstickHook.sol` | The hook. Curator vaults (ERC-6909 shares), hook-owned liquidity, dust benchmark positions, benchmark valuation, performance-fee settlement and curator rebalancing |
| `src/base/TwapOracle.sol` | Per-pool time-weighted tick accumulator, written in `beforeSwap` |
| `src/CuratorLeague.sol` | Leaderboard by alpha, and a router that sends new deposits to the leading eligible vault |
| `src/EpochSettler.sol` | Chainlink Automation upkeep: settles every due vault on a pool when its epoch ends |
| `src/libraries/PositionMath.sol` | Position amounts and fees earned |

Key guarantees, each covered by tests:

- Vault and benchmark are valued at the TWAP price, so a same-block price push changes neither.
- The benchmark range is fixed at creation and must be centered on the TWAP tick. Its dust position can never be withdrawn.
- Deposits are proportional to vault holdings and balances are tracked internally, so donations and price moves cannot dilute depositors. The first deposit locks `MIN_SHARES`.
- Curator rebalances are refused when spot is more than about 2% from the TWAP, and their swaps are price-limited to that band.
- Performance fees are paid only on alpha above the high-water mark, at most once per epoch.
- The settlement upkeep re-checks every vault before settling, so stale or crafted `performData` settles nothing early.

## Development

Requires [Foundry](https://book.getfoundry.sh/).

```bash
forge build
forge test
```

The first build takes a few minutes (via-IR is enabled).

## Deploy

```bash
# Local: start anvil, then
forge script script/00_DeployYardstick.s.sol --rpc-url http://127.0.0.1:8545 --broadcast --private-key <key>

# Testnet demo with short periods
EPOCH_LENGTH=3600 TWAP_WINDOW=300 MIN_TRACK_RECORD=3600 \
  forge script script/00_DeployYardstick.s.sol --rpc-url <rpc> --broadcast --account <keystore>
```

One-shot testnet demo (hook, league, settler, two test tokens, a pool with liquidity, two vaults):

```bash
# PRIVATE_KEY in .env
forge script script/01_SetupDemo.s.sol --rpc-url <rpc> --broadcast
```

Addresses are written to `deployments/<chainId>.json`.

### Verification

Add a verifier to the broadcast and every contract (hook, league, settler, test tokens) is verified as it deploys:

```bash
# Blockscout, no API key
forge script script/01_SetupDemo.s.sol --rpc-url https://sepolia.unichain.org --broadcast \
  --verify --verifier blockscout --verifier-url https://unichain-sepolia.blockscout.com/api/

# Uniscan, with ETHERSCAN_API_KEY in .env
forge script script/01_SetupDemo.s.sol --rpc-url https://sepolia.unichain.org --broadcast \
  --verify --etherscan-api-key $ETHERSCAN_API_KEY
```

If verification fails after the deploy succeeds, rerun the same command with `--resume` in place of `--broadcast`.

## Chainlink Automation

`settle` is permissionless, but someone has to call it when each epoch ends. `EpochSettler` makes that automatic:

- `checkUpkeep(abi.encode(poolId))` returns the pool's vaults that have deposits and a finished epoch, up to 10.
- `performUpkeep` settles them. Each vault is checked again first, and one failing vault does not block the others.

To register, open [automation.chain.link](https://automation.chain.link) and create a **Custom logic** upkeep:

| Field | Value |
| --- | --- |
| Target contract | `settler` from `deployments/<chainId>.json` |
| Check data | `upkeepCheckData` from the same file (the encoded pool id) |
| Gas limit | 1,500,000 (settling 10 vaults uses about 915k) |
| Funding | LINK, or native gas where the network supports it |

Automation is not listed for Unichain Sepolia. Deploy the demo to Base Sepolia, Arbitrum Sepolia or Ethereum Sepolia, where both Uniswap v4 and Automation run.

## Frontend

The Curator League leaderboard UI lives in `frontend/` (Vite + React + TypeScript + Tailwind CSS + `viem`):

```bash
cd frontend
bun install   # or npm install
bun run dev   # http://localhost:5173
```

- **Demo Replay mode (default):** steps through the full Good Curator vs. Narrow Gambler vs. Passive Benchmark scenario, including rebalancing and Chainlink Automation settlement.
- **Live Onchain mode:** click the settings icon in the header and paste `deployments/84532.json` (or `1301.json` / `31337.json`) to read live standings from `CuratorLeague`, `YardstickHook`, and `EpochSettler`, route deposits, withdraw shares, rebalance, or trigger `performUpkeep`.

Built on the [Uniswap v4 template](https://github.com/uniswapfoundation/v4-template).
