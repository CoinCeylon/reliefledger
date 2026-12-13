import { useEffect, useState } from 'react';
import { Copy, ExternalLink, EyeOff, Loader2 } from 'lucide-react';
import { fetchMidnightStats, MIDNIGHT_EXPLORER_URL, type MidnightStats } from '../../services/midnightService';

/**
 * Public portal: how many private claims have happened, read live from the Midnight contract.
 * The chain shows counts and the contract, never who registered or who claimed.
 */
export function MidnightPrivacyPanel() {
  const [stats, setStats] = useState<MidnightStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMidnightStats().then((res) => {
      if (cancelled) return;
      setStats(res.data);
      setError(res.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function copyAddress() {
    if (!stats) return;
    try {
      await navigator.clipboard.writeText(stats.contractAddress);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (loading) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden={true} />
        Reading the Midnight blockchain…
      </p>
    );
  }
  if (error || !stats) {
    return <p className="text-xs text-red-600">Could not load private-claim data: {error}</p>;
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
        <EyeOff className="h-4 w-4" aria-hidden={true} />
        Private aid claims (Midnight)
      </h3>

      <div className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-md bg-slate-50 p-3">
          <p className="text-2xl font-bold text-[#0B3B2E]">{stats.claims}</p>
          <p className="text-[11px] text-slate-500">Private claims</p>
        </div>
        <div className="rounded-md bg-slate-50 p-3">
          <p className="text-2xl font-bold text-[#0B3B2E]">{stats.registered}</p>
          <p className="text-[11px] text-slate-500">Registered (anonymous)</p>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        Each claim is checked with a zero-knowledge proof. The public blockchain shows that a valid,
        first-time claim happened, but not who made it.
      </p>

      <div className="space-y-1 text-[11px]">
        <p className="font-semibold text-slate-700">Contract on Midnight {stats.network}</p>
        <p className="break-all font-mono text-slate-500">{stats.contractAddress}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={copyAddress}
            className="inline-flex items-center gap-1 font-semibold text-[#0B3B2E] hover:underline"
          >
            <Copy className="h-3 w-3" aria-hidden={true} />
            <span>{copied ? 'Copied' : 'Copy address'}</span>
          </button>
          <a
            href={MIDNIGHT_EXPLORER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0B3B2E] hover:underline"
          >
            <span>Open Midnight explorer</span>
            <ExternalLink className="h-3 w-3" aria-hidden={true} />
          </a>
        </div>
        <p className="text-slate-400">Paste the address into the explorer's search box.</p>
      </div>
    </div>
  );
}
