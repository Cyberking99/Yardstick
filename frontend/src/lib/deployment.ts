import type { DeploymentConfig } from './chains'

/** Live demo deployment on Unichain Sepolia (copied from deployments/1301.json). */
export const DEFAULT_DEPLOYMENT: DeploymentConfig = {
  chainId: 1301,
  hook: '0xF372E71ACE1BaB6f6251934289035137B8ff1080',
  league: '0x713dE6CCBc9620F19593541A6d59817bdBb3DcA6',
  settler: '0x62F3C7E91E19ed31945d3831a806Ce0114a2f905',
  upkeepCheckData: '0xdfa17825a185e7f147e11709d2f9f8c30d490929f26f1893e21f57c9777abe76',
  token0: '0x1Bdc8003359D7D6A9EFf0BCA14047c74C95693a3',
  token1: '0xFF562ACa245AA48662842EEF647e06Ce059f5BD4',
  poolId: '0xdfa17825a185e7f147e11709d2f9f8c30d490929f26f1893e21f57c9777abe76',
  token0Symbol: 'YDB',
  token1Symbol: 'YDA',
}
