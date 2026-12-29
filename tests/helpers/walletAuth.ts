import request from 'supertest';
import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

export function getCookie(
  res: { headers: { 'set-cookie'?: string[] } },
  name: string
): string | undefined {
  const cookies = res.headers['set-cookie'];
  if (!cookies) return undefined;
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  if (!cookie) return undefined;
  return cookie.split(';')[0].split('=')[1];
}

/** Signs a SEP-10 challenge transaction XDR with a Stellar keypair. */
export function signChallengeXdr(
  xdr: string,
  keypair: Keypair,
  networkPassphrase: string = TESTNET_PASSPHRASE
): string {
  const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase) as Transaction;
  tx.sign(keypair);
  return tx.toXDR();
}

export interface WalletAuthResult {
  keypair: Keypair;
  account: string;
  challengeRes: request.Response;
  verifyRes: request.Response;
  sessionCookie: string | undefined;
  csrfToken: string;
  signedXdr: string;
}

/**
 * Performs a real SEP-10 challenge/verify handshake against the Express app
 * using a freshly generated Stellar keypair, returning session cookies.
 */
export async function authWithWallet(
  app: Parameters<typeof request>[0],
  keypair: Keypair = Keypair.random(),
  networkPassphrase: string = TESTNET_PASSPHRASE
): Promise<WalletAuthResult> {
  const account = keypair.publicKey();
  const challengeRes = await request(app)
    .get('/api/auth/challenge')
    .query({ account });
  if (challengeRes.status !== 200) {
    throw new Error(
      `Challenge request failed (${challengeRes.status}): ${JSON.stringify(challengeRes.body)}`
    );
  }
  const signedXdr = signChallengeXdr(challengeRes.body.transaction, keypair, networkPassphrase);
  const verifyRes = await request(app).post('/api/auth/verify').send({ transaction: signedXdr });
  return {
    keypair,
    account,
    challengeRes,
    verifyRes,
    sessionCookie: getCookie(verifyRes, 'escrowai_session'),
    csrfToken: (verifyRes.body.csrfToken as string) || getCookie(verifyRes, 'escrowai_csrf') || '',
    signedXdr,
  };
}
