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
| Curator vaults, shares, hook-owned liquidity, dust benchmark position | in progress |
| Time-averaged price oracle | planned |
| Benchmark valuation and high-water-mark performance fee | planned |
| Curator rebalancing with price bounds and cooldown | planned |
| Curator League deposit router and leaderboard | planned |

## Development

Requires [Foundry](https://book.getfoundry.sh/).

```bash
forge build
forge test
```

Built on the [Uniswap v4 template](https://github.com/uniswapfoundation/v4-template).
