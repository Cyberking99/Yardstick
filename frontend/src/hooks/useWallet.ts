import { useCallback, useEffect, useState } from 'react'
import { createWalletClient, custom, type WalletClient } from 'viem'
import { SUPPORTED_CHAINS, type SupportedChainId } from '../lib/chains'

interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
  on?: (event: string, cb: (...args: unknown[]) => void) => void
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void
}

declare global {
  interface Window {
    ethereum?: EthereumProvider
  }
}

export function useWallet(targetChainId: SupportedChainId) {
  const [address, setAddress] = useState<`0x${string}` | null>(null)
  const [chainId, setChainId] = useState<number | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const hasProvider = typeof window !== 'undefined' && Boolean(window.ethereum)

  useEffect(() => {
    const eth = window.ethereum
    if (!eth) return

    eth
      .request({ method: 'eth_accounts' })
      .then((accounts) => {
        const list = accounts as string[]
        if (list?.[0]) setAddress(list[0] as `0x${string}`)
      })
      .catch(() => {})

    eth
      .request({ method: 'eth_chainId' })
      .then((hex) => setChainId(Number(hex as string)))
      .catch(() => {})

    const onAccounts = (accounts: unknown) => {
      const list = accounts as string[]
      setAddress(list?.[0] ? (list[0] as `0x${string}`) : null)
    }
    const onChain = (hex: unknown) => {
      setChainId(Number(hex as string))
    }

    eth.on?.('accountsChanged', onAccounts)
    eth.on?.('chainChanged', onChain)
    return () => {
      eth.removeListener?.('accountsChanged', onAccounts)
      eth.removeListener?.('chainChanged', onChain)
    }
  }, [])

  const connect = useCallback(async () => {
    if (!window.ethereum) {
      setError('No browser wallet detected. Install MetaMask or Rabby to send transactions.')
      return
    }
    setConnecting(true)
    setError(null)
    try {
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts',
      })) as string[]
      if (accounts?.[0]) setAddress(accounts[0] as `0x${string}`)
      const hex = (await window.ethereum.request({ method: 'eth_chainId' })) as string
      setChainId(Number(hex))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wallet connection rejected')
    } finally {
      setConnecting(false)
    }
  }, [])

  const switchChain = useCallback(async (nextChainId: SupportedChainId) => {
    if (!window.ethereum) return
    const hexId = `0x${nextChainId.toString(16)}`
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: hexId }],
      })
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code
      if (code === 4902) {
        const cfg = SUPPORTED_CHAINS[nextChainId]
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: hexId,
              chainName: cfg.label,
              nativeCurrency: cfg.chain.nativeCurrency,
              rpcUrls: [cfg.rpcUrl],
              blockExplorerUrls: cfg.explorerUrl ? [cfg.explorerUrl] : undefined,
            },
          ],
        })
      } else {
        throw err
      }
    }
  }, [])

  const getWalletClient = useCallback((): WalletClient | null => {
    if (!window.ethereum || !address) return null
    return createWalletClient({
      account: address,
      chain: SUPPORTED_CHAINS[targetChainId].chain,
      transport: custom(window.ethereum),
    })
  }, [address, targetChainId])

  return {
    address,
    chainId,
    hasProvider,
    connecting,
    error,
    isWrongChain: chainId !== null && chainId !== targetChainId,
    connect,
    switchChain,
    getWalletClient,
  }
}
