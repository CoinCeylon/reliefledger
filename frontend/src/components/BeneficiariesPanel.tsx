import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, KeyRound, Loader2, UserPlus } from 'lucide-react';
import {
  fetchBeneficiaryCommitments,
  registerBeneficiary,
  type BeneficiaryCommitment,
  type RegisteredBeneficiary,
} from '../services/midnightService';

interface BeneficiariesPanelProps {
  /** Campaigns of the signed-in organisation, for the dropdown. */
  campaigns: { id: string; label: string }[];
}

const STATUS_STYLE: Record<BeneficiaryCommitment['status'], string> = {
  registered: 'bg-emerald-50 text-emerald-800',
  pending: 'bg-amber-50 text-amber-800',
  failed: 'bg-red-50 text-red-700',
};

/**
 * NGO staff: register an anonymous beneficiary on Midnight and hand them a claim code.
 * The claim code is shown ONCE. Only its anonymous commitment is stored.
 */
export function BeneficiariesPanel({ campaigns }: BeneficiariesPanelProps) {
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? '');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<RegisteredBeneficiary | null>(null);
  const [copied, setCopied] = useState(false);
  const [rows, setRows] = useState<BeneficiaryCommitment[]>([]);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    if (!campaignId && campaigns[0]) setCampaignId(campaigns[0].id);
  }, [campaigns, campaignId]);

  const loadRows = useCallback(async () => {
    const res = await fetchBeneficiaryCommitments();
    setRows(res.data);
    setListError(res.error);
  }, []);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  async function handleRegister() {
    if (!campaignId) {
      setError('Choose a campaign first.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await registerBeneficiary(campaignId, label);
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error || 'Registration failed.');
      return;
    }
    setIssued(res.data);
    setCopied(false);
    setLabel('');
    loadRows();
  }

  async function handleCopy() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.claimCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const campaignName = (id: string | null) => campaigns.find((c) => c.id === id)?.label ?? '—';

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
          <UserPlus className="h-4 w-4" aria-hidden={true} />
          Register a beneficiary (private)
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Creates a secret claim code. Only an anonymous fingerprint of the code goes on the Midnight
          blockchain, never a name.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-700">
            Campaign
            <select
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs"
            >
              {campaigns.length === 0 && <option value="">No campaigns</option>}
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Private note (optional)
            <input
              value={label}
              maxLength={80}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Household 12 — avoid real names"
              className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-2 text-xs"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={handleRegister}
          disabled={busy || !!issued}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#0B3B2E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#082C22] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
          ) : (
            <KeyRound className="h-3.5 w-3.5" aria-hidden={true} />
          )}
          <span>{busy ? 'Registering on Midnight… (up to a minute)' : 'Register beneficiary'}</span>
        </button>

        {error && (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        )}

        {issued && (
          <div role="status" className="mt-4 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
            <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-900">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden={true} />
              <span>
                Copy this claim code now. It is shown only once and cannot be recovered. Give it to the
                beneficiary privately.
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 ring-1 ring-amber-200">
                {issued.claimCode}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                {copied ? (
                  <Check className="h-3 w-3" aria-hidden={true} />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden={true} />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIssued(null)}
              className="text-[11px] font-semibold text-amber-900 underline"
            >
              I have saved the code — hide it
            </button>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-[#0B1F3A]">Registered commitments</h3>
        {listError && <p className="text-xs text-red-600">Could not load the list: {listError}</p>}
        {!listError && rows.length === 0 && (
          <p className="text-xs text-slate-500">No beneficiaries registered yet.</p>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-slate-600" title={r.commitment}>
                    {r.commitment.slice(0, 16)}…
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {campaignName(r.campaignId)} · {new Date(r.createdAt).toLocaleString()}
                    {r.label ? ` · ${r.label}` : ''}
                  </p>
                </div>
                <span className={`rounded-md px-2 py-1 text-[11px] font-semibold ${STATUS_STYLE[r.status]}`}>
                  {r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
