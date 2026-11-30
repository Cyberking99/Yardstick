import { defineChain } from 'viem'
import { baseSepolia, foundry } from 'viem/chains'

export const unichainSepolia = defineChain({
  id: 1301,
  name: 'Unichain Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://sepolia.unichain.org'] },
  },
  blockExplorers: {
    default: { name: 'Uniscan', url: 'https://sepolia.uniscan.xyz' },
  },
  testnet: true,
})

export const SUPPORTED_CHAINS = {
  84532: {
    chain: baseSepolia,
    label: 'Base Sepolia',
    rpcUrl: 'https://sepolia.base.org',
    explorerUrl: 'https://sepolia.basescan.org',
    chainlinkSupported: true,
  },
  1301: {
    chain: unichainSepolia,
    label: 'Unichain Sepolia',
    rpcUrl: 'https://sepolia.unichain.org',
    explorerUrl: 'https://sepolia.uniscan.xyz',
    chainlinkSupported: false,
  },
  31337: {
    chain: foundry,
    label: 'Anvil Local',
    rpcUrl: 'http://127.0.0.1:8545',
    explorerUrl: '',
    chainlinkSupported: false,
  },
} as const

export type SupportedChainId = keyof typeof SUPPORTED_CHAINS

export interface DeploymentConfig {
  chainId: SupportedChainId
  rpcUrl?: string
  hook: `0x${string}`
  league: `0x${string}`
  settler: `0x${string}`
  upkeepCheckData: `0x${string}`
  token0: `0x${string}`
  token1: `0x${string}`
  poolId: `0x${string}`
  token0Symbol?: string
  token1Symbol?: string
}
