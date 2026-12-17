import type { WalletNetwork, WalletScanResult } from '../../../core/domain/entities';
import type { ClockPort, OnChainWalletPort } from '../../../core/ports/outbound';
import { fetchWithTimeout } from '../http/fetchWithTimeout';

type EvmNetwork = Exclude<WalletNetwork, 'bitcoin'>;

interface EvmNetworkConfig {
  rpcUrl: string;
  aaveV3Pool: string;
  btcTokens: { symbol: string; address: string; decimals: number }[];
}

// Allowlisted canonical RPC endpoints and Aave v3 / BTC token contracts (prevents SSRF)
const EVM_NETWORKS: Record<EvmNetwork, EvmNetworkConfig> = {
  ethereum: {
    rpcUrl: 'https://ethereum-rpc.publicnode.com',
    aaveV3Pool: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2',
    btcTokens: [
      { symbol: 'WBTC', address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', decimals: 8 },
      { symbol: 'aEthWBTC', address: '0x5Ee5bf7ae06D1Be5997A1A72006FE6C607eC6DE8', decimals: 8 },
      { symbol: 'cbBTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', decimals: 8 },
    ],
  },
  arbitrum: {
    rpcUrl: 'https://arbitrum-one-rpc.publicnode.com',
    aaveV3Pool: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
    btcTokens: [
      { symbol: 'WBTC', address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', decimals: 8 },
      { symbol: 'aArbWBTC', address: '0x078f358208685046a11C85e8ad32895DED33A249', decimals: 8 },
    ],
  },
  base: {
    rpcUrl: 'https://base-rpc.publicnode.com',
    aaveV3Pool: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5',
    btcTokens: [
      { symbol: 'cbBTC', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', decimals: 8 },
      { symbol: 'aBasCbBTC', address: '0xBdb9300b7CDE636d9cD4AFF00f6F009fFBBc8EE6', decimals: 8 },
    ],
  },
  polygon: {
    rpcUrl: 'https://polygon-bor-rpc.publicnode.com',
    aaveV3Pool: '0x794a61358D6845594F94dc1DB02A252b5b4814aD',
    btcTokens: [
      { symbol: 'WBTC', address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', decimals: 8 },
    ],
  },
};

function padAddress32(addr: string): string {
  return addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

function readUint256Word(hexData: string, wordIndex: number): bigint {
  const clean = hexData.startsWith('0x') ? hexData.slice(2) : hexData;
  const start = wordIndex * 64;
  const slice = clean.slice(start, start + 64);
  if (!slice || slice.length < 64) return 0n;
  return BigInt(`0x${slice}`);
}

async function ethCall(rpcUrl: string, to: string, data: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      rpcUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_call',
          params: [{ to, data }, 'latest'],
        }),
      },
      4500
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string; error?: unknown };
    if (!json.result || json.error || json.result === '0x') return null;
    return json.result;
  } catch {
    return null;
  }
}

export class PublicRpcWalletAdapter implements OnChainWalletPort {
  constructor(private readonly clock: ClockPort) {}

  async inspectWallet(
    address: string,
    network: WalletNetwork,
    btcPriceUsd: number
  ): Promise<WalletScanResult> {
    if (network === 'bitcoin') {
      return this.inspectBitcoinAddress(address, btcPriceUsd);
    }
    return this.inspectEvmAddress(address, network, btcPriceUsd);
  }

  private async inspectBitcoinAddress(
    address: string,
    btcPriceUsd: number
  ): Promise<WalletScanResult> {
    try {
      const encoded = encodeURIComponent(address);
      const apiRes = await fetchWithTimeout(
        `https://mempool.space/api/address/${encoded}`,
        { headers: { Accept: 'application/json' } },
        4500
      );
      if (apiRes.ok) {
        const info = (await apiRes.json()) as {
          chain_stats?: { funded_txo_sum?: number; spent_txo_sum?: number; tx_count?: number };
          mempool_stats?: { funded_txo_sum?: number; spent_txo_sum?: number };
        };
        const confirmedSats =
          (info.chain_stats?.funded_txo_sum ?? 0) - (info.chain_stats?.spent_txo_sum ?? 0);
        const mempoolSats =
          (info.mempool_stats?.funded_txo_sum ?? 0) - (info.mempool_stats?.spent_txo_sum ?? 0);
        const balanceBtc = Math.max(0, (confirmedSats + mempoolSats) / 1e8);

        return {
          address,
          network: 'bitcoin',
          collateralBtc: Number(balanceBtc.toFixed(6)),
          collateralUsd: Number((balanceBtc * btcPriceUsd).toFixed(2)),
          debtUsd: 0,
          liquidationLtvPct: 80,
          healthFactor: 0,
          txCount: info.chain_stats?.tx_count ?? 0,
          tokenBreakdown: [{ symbol: 'BTC', balanceBtc: Number(balanceBtc.toFixed(6)) }],
          dataSource: 'mempool_api',
          syncedAt: this.clock.nowIso(),
        };
      }
    } catch {
      // Fall through to safe fallback
    }

    return {
      address,
      network: 'bitcoin',
      collateralBtc: 0,
      collateralUsd: 0,
      debtUsd: 0,
      liquidationLtvPct: 80,
      healthFactor: 0,
      txCount: 0,
      tokenBreakdown: [{ symbol: 'BTC', balanceBtc: 0 }],
      dataSource: 'simulated_fallback',
      syncedAt: this.clock.nowIso(),
      note: 'Public Bitcoin mempool API unreachable; balance defaulted to 0 BTC until next sync.',
    };
  }

  private async inspectEvmAddress(
    address: string,
    network: EvmNetwork,
    btcPriceUsd: number
  ): Promise<WalletScanResult> {
    const netCfg = EVM_NETWORKS[network];
    const padded = padAddress32(address);

    // Aave v3 Pool getUserAccountData(address) selector = 0xbf92857c
    const aaveDataHex = await ethCall(netCfg.rpcUrl, netCfg.aaveV3Pool, `0xbf92857c${padded}`);

    // ERC-20 balanceOf(address) selector = 0x70a08231
    const tokenResults = await Promise.all(
      netCfg.btcTokens.map(async (tok) => {
        const hex = await ethCall(netCfg.rpcUrl, tok.address, `0x70a08231${padded}`);
        if (!hex) return { symbol: tok.symbol, balanceBtc: 0, ok: false };
        const raw = readUint256Word(hex, 0);
        const val = Number(raw) / Math.pow(10, tok.decimals);
        return { symbol: tok.symbol, balanceBtc: Number(val.toFixed(6)), ok: true };
      })
    );

    const anyRpcSucceeded = Boolean(aaveDataHex) || tokenResults.some((t) => t.ok);
    let totalCollateralUsd = 0;
    let totalDebtUsd = 0;
    let liquidationLtvPct = 78;
    let healthFactor = 0;

    if (aaveDataHex && aaveDataHex.length >= 2 + 64 * 6) {
      totalCollateralUsd = Number(readUint256Word(aaveDataHex, 0)) / 1e8;
      totalDebtUsd = Number(readUint256Word(aaveDataHex, 1)) / 1e8;
      const rawLiqThresholdBps = Number(readUint256Word(aaveDataHex, 3));
      if (rawLiqThresholdBps > 0 && rawLiqThresholdBps <= 10000) {
        liquidationLtvPct = Number((rawLiqThresholdBps / 100).toFixed(2));
      }
      const rawHf = readUint256Word(aaveDataHex, 5);
      if (totalDebtUsd > 0 && rawHf < 10n ** 24n) {
        healthFactor = Number(rawHf) / 1e18;
      }
    }

    const tokenSumBtc = tokenResults.reduce((acc, t) => acc + t.balanceBtc, 0);
    const derivedBtcFromAave = btcPriceUsd > 0 ? totalCollateralUsd / btcPriceUsd : 0;
    const collateralBtc = Number(
      (derivedBtcFromAave > 0 ? derivedBtcFromAave : tokenSumBtc).toFixed(6)
    );

    return {
      address,
      network,
      collateralBtc,
      collateralUsd: Number(
        (totalCollateralUsd > 0 ? totalCollateralUsd : collateralBtc * btcPriceUsd).toFixed(2)
      ),
      debtUsd: Number(totalDebtUsd.toFixed(2)),
      liquidationLtvPct,
      healthFactor: Number(healthFactor.toFixed(3)),
      tokenBreakdown: tokenResults
        .filter((t) => t.balanceBtc > 0)
        .map(({ symbol, balanceBtc }) => ({ symbol, balanceBtc })),
      dataSource: anyRpcSucceeded ? 'live_rpc' : 'simulated_fallback',
      syncedAt: this.clock.nowIso(),
      note: anyRpcSucceeded
        ? undefined
        : 'Public EVM RPC unreachable; returning empty snapshot until next sync.',
    };
  }
}
