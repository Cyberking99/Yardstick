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

## Status

Work in progress for the UHI11 hookathon (Nov 16 to Dec 3, 2026).

| Feature | Status |
|---|---|
| Curator vaults, shares, hook-owned liquidity, dust benchmark position | done |
| Time-averaged price oracle | done |
| Benchmark valuation and high-water-mark performance fee | done |
| Curator rebalancing with price bounds and cooldown | done |
| Curator League deposit router and leaderboard | done |

## Contracts

| Contract | Role |
|---|---|
| `src/YardstickHook.sol` | The hook. Curator vaults (ERC-6909 shares), hook-owned liquidity, dust benchmark positions, benchmark valuation, performance-fee settlement and curator rebalancing |
| `src/base/TwapOracle.sol` | Per-pool time-weighted tick accumulator, written in `beforeSwap` |
| `src/CuratorLeague.sol` | Leaderboard by alpha, and a router that sends new deposits to the leading eligible vault |
| `src/libraries/PositionMath.sol` | Position amounts and fees earned |

Key guarantees, each covered by tests:

- Vault and benchmark are valued at the TWAP price, so a same-block price push changes neither.
- The benchmark range is fixed at creation and must be centered on the TWAP tick. Its dust position can never be withdrawn.
- Deposits are proportional to vault holdings and balances are tracked internally, so donations and price moves cannot dilute depositors. The first deposit locks `MIN_SHARES`.
- Curator rebalances are refused when spot is more than about 2% from the TWAP, and their swaps are price-limited to that band.
- Performance fees are paid only on alpha above the high-water mark, at most once per epoch.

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

Built on the [Uniswap v4 template](https://github.com/uniswapfoundation/v4-template).
