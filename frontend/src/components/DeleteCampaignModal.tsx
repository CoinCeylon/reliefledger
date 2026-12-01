import { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';

interface DeleteCampaignModalProps {
  campaign: Campaign | null;
  onClose: () => void;
  onConfirmDelete: (campaign: Campaign) => Promise<void>;
}

export function DeleteCampaignModal({
  campaign,
  onClose,
  onConfirmDelete,
}: DeleteCampaignModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!campaign) return null;

  const handleConfirm = async () => {
    setErrorMessage(null);
    setDeleting(true);
    try {
      await onConfirmDelete(campaign);
      setDeleting(false);
      onClose();
    } catch (err) {
      setDeleting(false);
      setErrorMessage((err as Error).message || 'Failed to delete campaign.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-campaign-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
        onClick={deleting ? undefined : onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 ring-1 ring-red-200">
              <AlertTriangle className="h-5 w-5" aria-hidden={true} />
            </div>
            <div>
              <h2 id="delete-campaign-title" className="font-display text-lg font-bold text-slate-950">
                Delete Campaign?
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                This action cannot be undone.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close delete dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        <p className="mt-4 text-sm text-slate-600 leading-relaxed">
          Are you sure you want to delete{' '}
          <strong className="font-semibold text-slate-950">{campaign.name}</strong>? All associated donation, expense, distribution, and evidence records for this campaign will also be removed.
        </p>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            {errorMessage}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 transition-colors"
          >
            <Trash2 className="h-4 w-4" aria-hidden={true} />
            <span>{deleting ? 'Deleting...' : 'Delete Campaign'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
