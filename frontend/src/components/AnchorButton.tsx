import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Link2, Loader2 } from 'lucide-react';
import {
  anchorRecord,
  fetchRecordAnchors,
  type AnchorRecordType,
  type ChainAnchor,
} from '../services/cardanoService';

/**
 * Remembers which records are already anchored on Cardano.
 * Use once per table:  const { anchors, addAnchor } = useRecordAnchors('expense', rows.map(r => r.id));
 */
export function useRecordAnchors(recordType: AnchorRecordType, ids: string[]) {
  const [anchors, setAnchors] = useState<Record<string, ChainAnchor>>({});
  const idsKey = ids.join(',');

  useEffect(() => {
    let cancelled = false;
    if (ids.length === 0) {
      setAnchors({});
      return undefined;
    }
    fetchRecordAnchors(recordType, ids).then(({ data }) => {
      if (!cancelled) {
        setAnchors(Object.fromEntries(data.map((a) => [a.recordId, a])));
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordType, idsKey]);

  const addAnchor = useCallback((anchor: ChainAnchor) => {
    setAnchors((prev) => ({ ...prev, [anchor.recordId]: anchor }));
  }, []);

  return { anchors, addAnchor };
}

interface AnchorCellProps {
  recordType: AnchorRecordType;
  recordId: string;
  anchor?: ChainAnchor;
  onAnchored: (anchor: ChainAnchor) => void;
}

/** Table cell: "Anchor on Cardano" button, or a link to the transaction once anchored. */
export function AnchorCell({ recordType, recordId, anchor, onAnchored }: AnchorCellProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAnchor() {
    setBusy(true);
    setError(null);
    const result = await anchorRecord(recordType, recordId);
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error || 'Anchoring failed.');
      return;
    }
    onAnchored(result.data);
  }

  if (anchor) {
    return (
      <div className="flex flex-col items-start gap-0.5">
        <a
          href={anchor.explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-900/10 hover:bg-emerald-100"
          title="Open this transaction on the Cardano explorer"
        >
          <span>On Cardano</span>
          <ExternalLink className="h-3 w-3" aria-hidden={true} />
        </a>
        <span className="font-mono text-[10px] text-slate-400" title={anchor.cardanoTxHash}>
          {anchor.cardanoTxHash.slice(0, 10)}…
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleAnchor}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden={true} />
        ) : (
          <Link2 className="h-3 w-3" aria-hidden={true} />
        )}
        <span>{busy ? 'Anchoring…' : 'Anchor on Cardano'}</span>
      </button>
      {error && (
        <span role="alert" className="max-w-[220px] text-[10px] leading-snug text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
