import { Networks, StrKey } from '@stellar/stellar-sdk';
import type { StellarNetwork } from '@escrow-ai/project-spec';

export interface StellarNetworkConfig {
  network: StellarNetwork;
  name: string;
  networkPassphrase: string;
  horizonUrl: string;
  sorobanRpcUrl: string;
  friendbotUrl?: string;
}

export const STELLAR_NETWORKS: Record<StellarNetwork, StellarNetworkConfig> = {
  testnet: {
    network: 'testnet',
    name: 'Stellar Testnet',
    networkPassphrase: Networks.TESTNET,
    horizonUrl: 'https://horizon-testnet.stellar.org',
    sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    friendbotUrl: 'https://friendbot.stellar.org',
  },
  futurenet: {
    network: 'futurenet',
    name: 'Stellar Futurenet',
    networkPassphrase: Networks.FUTURENET,
    horizonUrl: 'https://horizon-futurenet.stellar.org',
    sorobanRpcUrl: 'https://rpc-futurenet.stellar.org',
    friendbotUrl: 'https://friendbot-futurenet.stellar.org',
  },
  local: {
    network: 'local',
    name: 'Local Quickstart',
    networkPassphrase: 'Standalone Network ; February 2017',
    horizonUrl: 'http://localhost:8000',
    sorobanRpcUrl: 'http://localhost:8000/soroban/rpc',
    friendbotUrl: 'http://localhost:8000/friendbot',
  },
};

export function getNetworkConfig(network: StellarNetwork = 'testnet'): StellarNetworkConfig {
  return STELLAR_NETWORKS[network];
}

export function isValidStellarPublicKey(address: string): boolean {
  if (!address || typeof address !== 'string') return false;
  return StrKey.isValidEd25519PublicKey(address.trim());
}

export function isValidContractId(contractId: string): boolean {
  if (!contractId || typeof contractId !== 'string') return false;
  return StrKey.isValidContract(contractId.trim());
}

const STROOPS_PER_XLM = 10_000_000n;

export function xlmToStroops(xlm: string | number): bigint {
  const str = typeof xlm === 'number' ? xlm.toFixed(7) : xlm.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(str)) {
    throw new Error(`Invalid XLM amount format: ${xlm}`);
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = frac.padEnd(7, '0');
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(paddedFrac);
}

export function stroopsToXlm(stroops: bigint | string | number): string {
  const value = BigInt(stroops);
  if (value < 0n) {
    throw new Error('Stroops amount cannot be negative');
  }
  const whole = value / STROOPS_PER_XLM;
  const frac = (value % STROOPS_PER_XLM).toString().padStart(7, '0').replace(/0+$/, '');
  return frac.length > 0 ? `${whole}.${frac}` : `${whole}`;
}

export function sanitizeRustCrateName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned || /^[0-9]/.test(cleaned)) {
    return `soroban_${cleaned || 'contract'}`;
  }
  return cleaned;
}

export function sanitizeNpmPackageName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'stellar-plugin';
}
