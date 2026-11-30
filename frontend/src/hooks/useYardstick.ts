import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPublicClient, http } from 'viem'
import {
  CURATOR_LEAGUE_ABI,
  EPOCH_SETTLER_ABI,
  ERC20_ABI,
  YARDSTICK_HOOK_ABI,
} from '../lib/abis'
import { SUPPORTED_CHAINS, type DeploymentConfig } from '../lib/chains'
import { wadToNumber } from '../lib/format'
import type { VaultView } from '../lib/demoData'

export interface LivePoolState {
  vaults: VaultView[]
  twapTick: number
  epochLength: number
  twapWindow: number
  minTrackRecord: number
  token0Symbol: string
  token1Symbol: string
  upkeepNeeded: boolean
  performData: `0x${string}`
  dueVaultIds: number[]
  lastUpdated: number
}

export function useLiveYardstick(
  config: DeploymentConfig | null,
  userAddress: `0x${string}` | null,
  enabled: boolean,
) {
  const [data, setData] = useState<LivePoolState | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const client = useMemo(() => {
    if (!config) return null
    const chainMeta = SUPPORTED_CHAINS[config.chainId]
    return createPublicClient({
      chain: chainMeta.chain,
      transport: http(config.rpcUrl || chainMeta.rpcUrl),
    })
  }, [config])

  const refresh = useCallback(async () => {
    if (!enabled || !config || !client) return
    setLoading(true)
    setError(null)
    try {
      const [
        standings,
        epochLength,
        twapWindow,
        minTrackRecord,
        token0Symbol,
        token1Symbol,
        upkeepRes,
        dueIds,
      ] = await Promise.all([
        client.readContract({
          address: config.league,
          abi: CURATOR_LEAGUE_ABI,
          functionName: 'leaderboard',
          args: [config.poolId],
        }),
        client.readContract({
          address: config.hook,
          abi: YARDSTICK_HOOK_ABI,
          functionName: 'epochLength',
        }),
        client.readContract({
          address: config.hook,
          abi: YARDSTICK_HOOK_ABI,
          functionName: 'twapWindow',
        }),
        client.readContract({
          address: config.league,
          abi: CURATOR_LEAGUE_ABI,
          functionName: 'minTrackRecord',
        }),
        client
          .readContract({
            address: config.token0,
            abi: ERC20_ABI,
            functionName: 'symbol',
          })
          .catch(() => config.token0Symbol || 'TKN0'),
        client
          .readContract({
            address: config.token1,
            abi: ERC20_ABI,
            functionName: 'symbol',
          })
          .catch(() => config.token1Symbol || 'TKN1'),
        client
          .readContract({
            address: config.settler,
            abi: EPOCH_SETTLER_ABI,
            functionName: 'checkUpkeep',
            args: [config.upkeepCheckData],
          })
          .catch(() => [false, '0x'] as const),
        client
          .readContract({
            address: config.settler,
            abi: EPOCH_SETTLER_ABI,
            functionName: 'dueVaults',
            args: [config.poolId],
          })
          .catch(() => [] as readonly bigint[]),
      ])

      const twapTick = await client
        .readContract({
          address: config.hook,
          abi: YARDSTICK_HOOK_ABI,
          functionName: 'twapTick',
          args: [config.poolId, twapWindow],
        })
        .catch(() => 0)

      const dueSet = new Set(dueIds.map((id) => Number(id)))

      const vaults: VaultView[] = await Promise.all(
        standings.map(async (s) => {
          const [vault, perf, totals, dust, userShares] = await Promise.all([
            client.readContract({
              address: config.hook,
              abi: YARDSTICK_HOOK_ABI,
              functionName: 'getVault',
              args: [s.vaultId],
            }),
            client.readContract({
              address: config.hook,
              abi: YARDSTICK_HOOK_ABI,
              functionName: 'performance',
              args: [s.vaultId],
            }),
            client.readContract({
              address: config.hook,
              abi: YARDSTICK_HOOK_ABI,
              functionName: 'vaultTotals',
              args: [s.vaultId],
            }),
            client
              .readContract({
                address: config.hook,
                abi: YARDSTICK_HOOK_ABI,
                functionName: 'dustLiquidity',
                args: [s.vaultId],
              })
              .catch(() => 0n),
            userAddress
              ? client
                  .readContract({
                    address: config.hook,
                    abi: YARDSTICK_HOOK_ABI,
                    functionName: 'balanceOf',
                    args: [userAddress, s.vaultId],
                  })
                  .catch(() => 0n)
              : Promise.resolve(0n),
          ])

          const idNum = Number(s.vaultId)
          return {
            vaultId: idNum,
            name: `Vault #${idNum}`,
            curator: s.curator,
            eligible: s.eligible,
            performanceFeeBps: Number(s.performanceFeeBps),
            tickLower: Number(vault.tickLower),
            tickUpper: Number(vault.tickUpper),
            benchLower: Number(vault.benchLower),
            benchUpper: Number(vault.benchUpper),
            alpha: s.alpha === 0n ? 1 : wadToNumber(s.alpha),
            vaultIndex: s.vaultIndex === 0n ? 1 : wadToNumber(s.vaultIndex),
            benchIndex: s.benchIndex === 0n ? 1 : wadToNumber(s.benchIndex),
            highWaterMark: perf.highWaterMark === 0n ? 1 : wadToNumber(perf.highWaterMark),
            navPerShare: wadToNumber(perf.navPerShare),
            total0: wadToNumber(totals[0]),
            total1: wadToNumber(totals[1]),
            totalSupply: wadToNumber(s.totalSupply),
            dustLiquidity: dust.toLocaleString('en-US'),
            feeSharesEarned: 0,
            lastSettled: Number(vault.lastSettled),
            lastRebalanced: Number(vault.lastRebalanced),
            createdAt: Number(vault.createdAt),
            isDue: dueSet.has(idNum),
            userShares: wadToNumber(userShares),
          }
        }),
      )

      setData({
        vaults,
        twapTick: Number(twapTick),
        epochLength: Number(epochLength),
        twapWindow: Number(twapWindow),
        minTrackRecord: Number(minTrackRecord),
        token0Symbol,
        token1Symbol,
        upkeepNeeded: Boolean(upkeepRes[0]),
        performData: upkeepRes[1] as `0x${string}`,
        dueVaultIds: dueIds.map((id) => Number(id)),
        lastUpdated: Date.now(),
      })
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Could not read contracts. Check chain, RPC URL, and deployment addresses.',
      )
    } finally {
      setLoading(false)
    }
  }, [enabled, config, client, userAddress])

  useEffect(() => {
    if (!enabled || !config) return
    refresh()
    const timer = setInterval(refresh, 15_000)
    return () => clearInterval(timer)
  }, [enabled, config, refresh])

  return { data, loading, error, refresh, client }
}
