import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Campaign } from '../types/disasterFund';
import { isValidCampaignImageUrl } from '../utils/formatters';
import { CampaignImagePicker } from './CampaignImagePicker';

interface EditCampaignImageModalProps {
  campaign: Campaign | null;
  onClose: () => void;
  onSaveImage: (campaignId: string, imageUrl: string | null) => Promise<void>;
}

export function EditCampaignImageModal({
  campaign,
  onClose,
  onSaveImage,
}: EditCampaignImageModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastCampaignIdRef = useRef<string | null>(null);

  const isDirty = Boolean(campaign && (imageUrl ?? null) !== (campaign.imageUrl ?? null));
  const requestCloseRef = useRef<() => void>(() => {});
  requestCloseRef.current = () => {
    if (saving) return;
    if (isDirty && typeof window !== 'undefined') {
      if (!window.confirm('You have unsaved cover image changes. Discard changes?')) return;
    }
    onClose();
  };

  useEffect(() => {
    if (!campaign) {
      lastCampaignIdRef.current = null;
      return;
    }
    if (lastCampaignIdRef.current !== campaign.id) {
      lastCampaignIdRef.current = campaign.id;
      setImageUrl(campaign.imageUrl ?? null);
      setSaving(false);
      setError(null);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [campaign]);

  if (!campaign) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleaned = imageUrl?.trim() || null;
    if (cleaned && !isValidCampaignImageUrl(cleaned)) {
      setError('Please provide a valid https:// image URL or choose a preset.');
      return;
    }

    setSaving(true);
    try {
      await onSaveImage(campaign.id, cleaned);
      setSaving(false);
      onClose();
    } catch (err) {
      setSaving(false);
      setError((err as Error).message || 'Could not save campaign image.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-campaign-image-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
        onClick={() => requestCloseRef.current()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="edit-campaign-image-title"
              className="font-display text-lg font-bold text-slate-950"
            >
              Update Campaign Cover Image
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {campaign.name} · Syncs immediately to both Dashboard and Public Portal cards
            </p>
          </div>
          <button
            type="button"
            onClick={() => requestCloseRef.current()}
            aria-label="Close image editor"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          <CampaignImagePicker
            value={imageUrl}
            campaignName={campaign.name}
            onChange={setImageUrl}
            error={error}
          />

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => requestCloseRef.current()}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Image'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
