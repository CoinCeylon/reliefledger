import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  describeVerdict,
  fetchPublicChainAnchors,
  verifyAnchor,
  type ChainAnchor,
  type VerifyResult,
} from '../../services/cardanoService';

interface CardanoVerificationPanelProps {
  campaignId: string;
}

interface RowState {
  loading: boolean;
  result?: VerifyResult;
  error?: string;
}

const TYPE_LABEL: Record<ChainAnchor['recordType'], string> = {
  donation: 'Donation',
  expense: 'Expense',
  distribution: 'Aid distribution',
};

/**
 * Public list of records whose fingerprint is stored on Cardano, with a Verify
 * button. Verify re-hashes the database record and reads the hash back from the
 * blockchain. No personal data is shown.
 */
export function CardanoVerificationPanel({ campaignId }: CardanoVerificationPanelProps) {
  const [anchors, setAnchors] = useState<ChainAnchor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPublicChainAnchors(campaignId).then((res) => {
      if (cancelled) return;
      setAnchors(res.data);
      setError(res.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  const handleVerify = useCallback(async (anchorId: string) => {
    setRows((prev) => ({ ...prev, [anchorId]: { loading: true } }));
    const res = await verifyAnchor(anchorId);
    setRows((prev) => ({
      ...prev,
      [anchorId]: res.data
        ? { loading: false, result: res.data }
        : { loading: false, error: res.error || 'Verification failed.' },
    }));
  }, []);

  if (loading) {
    return <p className="text-xs text-slate-500">Loading blockchain records…</p>;
  }
  if (error) {
    return <p className="text-xs text-red-600">Could not load blockchain records: {error}</p>;
  }
  if (anchors.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        No records from this campaign have been anchored on Cardano yet.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
      {anchors.map((anchor) => {
        const state = rows[anchor.id];
        const verdict = state?.result?.verdict;
        const ok = verdict === 'verified';
        const pending = verdict === 'pending_confirmation';

        return (
          <li key={anchor.id} className="space-y-2 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-[#0B1F3A]">{TYPE_LABEL[anchor.recordType]}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500" title={anchor.payloadHash}>
                  Fingerprint: {anchor.payloadHash.slice(0, 16)}…
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Anchored {new Date(anchor.anchoredAt).toLocaleString()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={anchor.explorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B3B2E] hover:underline"
                >
                  <span>View on Cardano</span>
                  <ExternalLink className="h-3 w-3" aria-hidden={true} />
                </a>
                <button
                  type="button"
                  onClick={() => handleVerify(anchor.id)}
                  disabled={state?.loading}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0B3B2E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#082C22] disabled:cursor-wait disabled:opacity-60"
                >
                  {state?.loading ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden={true} />
                  ) : (
                    <ShieldCheck className="h-3 w-3" aria-hidden={true} />
                  )}
                  <span>{state?.loading ? 'Checking…' : 'Verify'}</span>
                </button>
              </div>
            </div>

            {state?.error && (
              <p role="alert" className="text-[11px] text-red-600">
                {state.error}
              </p>
            )}

            {verdict && (
              <p
                role="status"
                className={`flex items-start gap-1.5 rounded-md px-2.5 py-2 text-[11px] font-medium ${
                  ok
                    ? 'bg-emerald-50 text-emerald-800'
                    : pending
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-red-50 text-red-700'
                }`}
              >
                {ok ? (
                  <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                ) : (
                  <ShieldAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                )}
                <span>{describeVerdict(verdict)}</span>
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
