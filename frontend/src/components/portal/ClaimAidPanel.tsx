import { useState } from 'react';
import { CheckCircle2, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { claimAid } from '../../services/midnightService';

interface ClaimAidPanelProps {
  /** If given (campaign page), the beneficiary only enters the claim code. */
  campaignId?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Public, no login. The beneficiary enters the claim code given by the NGO.
 * Midnight checks "registered and not yet claimed" with a zero-knowledge proof,
 * so the public chain never learns who claimed.
 */
export function ClaimAidPanel({ campaignId }: ClaimAidPanelProps) {
  const [campaign, setCampaign] = useState(campaignId ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; txId?: string } | null>(null);

  async function handleClaim() {
    const id = (campaignId ?? campaign).trim();
    if (!UUID_RE.test(id)) {
      setResult({ ok: false, text: 'Enter a valid campaign ID.' });
      return;
    }
    if (code.replace(/[^0-9a-fA-F]/g, '').length !== 64) {
      setResult({ ok: false, text: 'The claim code looks incomplete. It has 64 letters and numbers.' });
      return;
    }
    setBusy(true);
    setResult(null);
    const res = await claimAid(id, code);
    setBusy(false);
    setResult(
      res.data
        ? { ok: true, text: res.data.message, txId: res.data.txId }
        : { ok: false, text: res.error || 'Claim failed.' },
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
        <ShieldCheck className="h-4 w-4" aria-hidden={true} />
        Claim aid privately
      </h3>
      <p className="text-xs text-slate-500">
        Enter the claim code you received. Midnight proves you are eligible without publishing who you
        are, and blocks a second claim for the same campaign.
      </p>

      {!campaignId && (
        <label className="block text-xs font-medium text-slate-700">
          Campaign ID
          <input
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-2 font-mono text-xs"
          />
        </label>
      )}

      <label className="block text-xs font-medium text-slate-700">
        Claim code
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-…"
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-2 font-mono text-xs"
        />
      </label>

      <button
        type="button"
        onClick={handleClaim}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-md bg-[#0B3B2E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#082C22] disabled:cursor-wait disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
        ) : (
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden={true} />
        )}
        <span>{busy ? 'Generating proof… (up to a minute)' : 'Claim aid'}</span>
      </button>

      {result && (
        <p
          role={result.ok ? 'status' : 'alert'}
          className={`flex items-start gap-1.5 rounded-md px-2.5 py-2 text-[11px] font-medium ${
            result.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden={true} />
          ) : (
            <ShieldAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden={true} />
          )}
          <span>{result.text}</span>
        </p>
      )}
    </div>
  );
}
