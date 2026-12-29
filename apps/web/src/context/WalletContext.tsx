import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const LEGACY_STORAGE_KEY = 'escrowai.wallet';
export const TESTNET_NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';

export interface WalletState {
  installed: boolean;
  connected: boolean;
  address: string | null;
  network: string | null;
  networkPassphrase: string | null;
  loading: boolean;
  error: string | null;
}

interface WalletContextValue extends WalletState {
  connect: () => Promise<{
    ok: boolean;
    error?: string;
    address?: string;
    networkPassphrase?: string | null;
  }>;
  disconnect: () => void;
  refresh: () => Promise<void>;
  signTransaction: (
    transactionXdr: string,
    networkPassphrase: string
  ) => Promise<{ ok: boolean; signedTxXdr?: string; error?: string }>;
  isTestnet: boolean;
}

const WalletContext = createContext<WalletContextValue | null>(null);

type FreighterError = { message?: string } | undefined;

function errorMessage(err: FreighterError, fallback: string): string {
  return err && err.message ? err.message : fallback;
}

function clearLegacyStorage() {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // storage unavailable
  }
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [installed, setInstalled] = useState(false);
  const [connected, setConnected] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [network, setNetwork] = useState<string | null>(null);
  const [networkPassphrase, setNetworkPassphrase] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const clearWalletState = useCallback(() => {
    setConnected(false);
    setAddress(null);
    setNetwork(null);
    setNetworkPassphrase(null);
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const freighter = await import('@stellar/freighter-api');
      const conn = await freighter.isConnected();
      if (conn.error || !conn.isConnected) {
        setInstalled(false);
        clearWalletState();
        return;
      }
      setInstalled(true);
      const allowed = await freighter.isAllowed();
      if (allowed.error || !allowed.isAllowed) {
        clearWalletState();
        return;
      }
      const addrRes = await freighter.getAddress();
      if (addrRes.error || !addrRes.address) {
        clearWalletState();
        return;
      }
      const net = await freighter.getNetwork();
      setAddress(addrRes.address);
      setNetwork(net.error ? null : net.network ?? null);
      setNetworkPassphrase(net.error ? null : net.networkPassphrase ?? null);
      setConnected(true);
    } catch (e) {
      setInstalled(false);
      clearWalletState();
      setError(e instanceof Error ? e.message : 'Wallet check failed');
    } finally {
      setLoading(false);
    }
  }, [clearWalletState]);

  useEffect(() => {
    clearLegacyStorage();
    refresh();
  }, [refresh]);

  const connect = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    address?: string;
    networkPassphrase?: string | null;
  }> => {
    setLoading(true);
    setError(null);
    try {
      const freighter = await import('@stellar/freighter-api');
      const conn = await freighter.isConnected();
      if (conn.error || !conn.isConnected) {
        setInstalled(false);
        throw new Error(
          'Freighter wallet extension is not installed or unavailable. Install it from freighter.app and refresh this page.'
        );
      }
      setInstalled(true);

      const access = await freighter.requestAccess();
      if (access.error || !access.address) {
        throw new Error(errorMessage(access.error, 'Wallet access was rejected or cancelled.'));
      }

      const net = await freighter.getNetwork();
      if (net.error) {
        throw new Error(errorMessage(net.error, 'Could not read the wallet network.'));
      }

      setAddress(access.address);
      setNetwork(net.network ?? null);
      setNetworkPassphrase(net.networkPassphrase ?? null);
      setConnected(true);
      return {
        ok: true,
        address: access.address,
        networkPassphrase: net.networkPassphrase ?? null,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to connect wallet';
      clearWalletState();
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setLoading(false);
    }
  }, [clearWalletState]);

  const disconnect = useCallback(() => {
    clearLegacyStorage();
    clearWalletState();
    setError(null);
  }, [clearWalletState]);

  const signTransaction = useCallback(
    async (
      transactionXdr: string,
      expectedNetworkPassphrase: string
    ): Promise<{ ok: boolean; signedTxXdr?: string; error?: string }> => {
      setError(null);
      try {
        const freighter = await import('@stellar/freighter-api');
        const res = await freighter.signTransaction(transactionXdr, {
          networkPassphrase: expectedNetworkPassphrase,
          address: address ?? undefined,
        });
        if (res.error || !res.signedTxXdr) {
          throw new Error(
            errorMessage(res.error, 'Transaction signing was rejected in Freighter.')
          );
        }
        if (address && res.signerAddress && res.signerAddress !== address) {
          throw new Error('Freighter signed with a different account than the connected wallet.');
        }
        return { ok: true, signedTxXdr: res.signedTxXdr };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to sign the authentication challenge';
        setError(msg);
        return { ok: false, error: msg };
      }
    },
    [address]
  );

  const isTestnet = networkPassphrase === TESTNET_NETWORK_PASSPHRASE;

  return (
    <WalletContext.Provider
      value={{
        installed,
        connected,
        address,
        network,
        networkPassphrase,
        loading,
        error,
        connect,
        disconnect,
        refresh,
        signTransaction,
        isTestnet,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used inside WalletProvider');
  return ctx;
}
