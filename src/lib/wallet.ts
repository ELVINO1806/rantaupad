// Wallet layer — the user's wallet is the only signer. RantauPad never holds keys.
import { createWalletClient, custom, formatEther, type Address, type Hex } from 'viem';
import { giwaSepolia, CHAIN_ID, publicClient } from './ammora';

declare global {
  interface Window { ethereum?: unknown }
}

export interface WalletState {
  address: Address;
  chainId: number;
  balance: bigint; // native ETH, wei bigint
}

export function hasWallet(): boolean {
  return typeof window !== 'undefined' && !!window.ethereum;
}

function walletClient() {
  if (!window.ethereum) throw new Error('No browser wallet found. Install MetaMask or open this page in a wallet browser.');
  return createWalletClient({ chain: giwaSepolia, transport: custom(window.ethereum as never) });
}

export async function connectWallet(): Promise<WalletState> {
  const client = walletClient();
  const [address] = await client.requestAddresses();
  let chainId = await client.getChainId();
  if (chainId !== CHAIN_ID) {
    try {
      await client.switchChain({ id: CHAIN_ID });
    } catch {
      await (window.ethereum as { request: (a: unknown) => Promise<unknown> }).request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: `0x${CHAIN_ID.toString(16)}`,
          chainName: 'GIWA Sepolia',
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: ['https://sepolia-rpc.giwa.io'],
          blockExplorerUrls: ['https://sepolia-explorer.giwa.io'],
        }],
      });
      await client.switchChain({ id: CHAIN_ID });
    }
    chainId = await client.getChainId();
  }
  const balance = await publicClient.getBalance({ address });
  return { address, chainId, balance };
}

export async function refreshWallet(address: Address): Promise<WalletState> {
  const client = walletClient();
  const chainId = await client.getChainId();
  const balance = await publicClient.getBalance({ address });
  return { address, chainId, balance };
}

/** Send one prepared transaction through the user's wallet. Returns the tx hash. */
export async function sendWalletTx(tx: { to: Address; data: Hex; value?: bigint }, account: Address): Promise<Hex> {
  const client = walletClient();
  return client.sendTransaction({ account, to: tx.to, data: tx.data, value: tx.value ?? 0n, chain: giwaSepolia });
}

export async function waitReceipt(hash: Hex) {
  return publicClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
}

export function fmtEth(wei: bigint): string {
  const s = formatEther(wei);
  const [i, f] = s.split('.');
  return f ? `${i}.${f.slice(0, 6).replace(/0+$/, '') || '0'}` : i;
}
