import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  CampaignValidationErrors,
  NewCampaignInput,
} from '../types/disasterFund';
import { validateCampaignInput } from '../utils/formatters';

interface CreateCampaignModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateCampaign: (payload: {
    name: string;
    location: string;
    fundingTarget: number;
    description: string;
  }) => Promise<void> | void;
}

const EMPTY_FORM: NewCampaignInput = {
  name: '',
  location: '',
  fundingTarget: '',
  description: '',
};

export function CreateCampaignModal({
  isOpen,
  onClose,
  onCreateCampaign,
}: CreateCampaignModalProps) {
  const [formValues, setFormValues] = useState<NewCampaignInput>(EMPTY_FORM);
  const [errors, setErrors] = useState<CampaignValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setFormValues(EMPTY_FORM);
    setErrors({});
    setSubmitting(false);
    setSubmitError(null);

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleFieldChange = (field: keyof NewCampaignInput, value: string) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const validationErrors = validateCampaignInput(formValues);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const parsedTarget = Math.round(
      Number(formValues.fundingTarget.replace(/,/g, '').trim()),
    );

    setSubmitting(true);
    try {
      await onCreateCampaign({
        name: formValues.name.trim(),
        location: formValues.location.trim(),
        fundingTarget: parsedTarget,
        description: formValues.description.trim(),
      });
      setSubmitting(false);
    } catch (err) {
      setSubmitting(false);
      setSubmitError((err as Error).message || 'Failed to save campaign.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-campaign-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal panel */}
      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.18)]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="create-campaign-title"
              className="font-display text-lg font-bold text-slate-950"
            >
              Create Relief Campaign
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Adds a new demonstration campaign to local dashboard state (no blockchain transaction yet).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create campaign dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <X className="h-5 w-5" aria-hidden={true} />
          </button>
        </div>

        {submitError && (
          <div className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="px-6 py-4 space-y-3.5">
          {/* Campaign Name */}
          <div>
            <label
              htmlFor="campaign-name-input"
              className="block text-sm font-medium text-slate-800"
            >
              Campaign name <span className="text-red-600">*</span>
            </label>
            <input
              ref={nameInputRef}
              id="campaign-name-input"
              type="text"
              value={formValues.name}
              onChange={(event) => handleFieldChange('name', event.target.value)}
              placeholder="e.g. Coastal Shelter Kits – Southern Province"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'campaign-name-error' : undefined}
              className={`mt-1.5 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                errors.name
                  ? 'border-red-500 bg-red-50/30 focus:border-red-600'
                  : 'border-slate-300 bg-white focus:border-emerald-700'
              }`}
            />
            {errors.name && (
              <p
                id="campaign-name-error"
                role="alert"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {errors.name}
              </p>
            )}
          </div>

          {/* Location */}
          <div>
            <label
              htmlFor="campaign-location-input"
              className="block text-sm font-medium text-slate-800"
            >
              Location <span className="text-red-600">*</span>
            </label>
            <input
              id="campaign-location-input"
              type="text"
              value={formValues.location}
              onChange={(event) => handleFieldChange('location', event.target.value)}
              placeholder="e.g. Southern Province, Sri Lanka"
              aria-invalid={Boolean(errors.location)}
              aria-describedby={errors.location ? 'campaign-location-error' : undefined}
              className={`mt-1.5 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                errors.location
                  ? 'border-red-500 bg-red-50/30 focus:border-red-600'
                  : 'border-slate-300 bg-white focus:border-emerald-700'
              }`}
            />
            {errors.location && (
              <p
                id="campaign-location-error"
                role="alert"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {errors.location}
              </p>
            )}
          </div>

          {/* Funding Target */}
          <div>
            <label
              htmlFor="campaign-target-input"
              className="block text-sm font-medium text-slate-800"
            >
              Funding target (LKR) <span className="text-red-600">*</span>
            </label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-medium text-slate-500">
                LKR
              </span>
              <input
                id="campaign-target-input"
                type="number"
                min={10000}
                step={5000}
                inputMode="numeric"
                value={formValues.fundingTarget}
                onChange={(event) =>
                  handleFieldChange('fundingTarget', event.target.value)
                }
                placeholder="500000"
                aria-invalid={Boolean(errors.fundingTarget)}
                aria-describedby={
                  errors.fundingTarget
                    ? 'campaign-target-error'
                    : 'campaign-target-hint'
                }
                className={`block w-full rounded-md border py-2 pl-12 pr-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none ${
                  errors.fundingTarget
                    ? 'border-red-500 bg-red-50/30 focus:border-red-600'
                    : 'border-slate-300 bg-white focus:border-emerald-700'
                }`}
              />
            </div>
            {errors.fundingTarget ? (
              <p
                id="campaign-target-error"
                role="alert"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {errors.fundingTarget}
              </p>
            ) : (
              <p id="campaign-target-hint" className="mt-1 text-xs text-slate-500">
                Enter target amount in Sri Lankan Rupees (minimum LKR 10,000).
              </p>
            )}
          </div>

          {/* Campaign Description */}
          <div>
            <label
              htmlFor="campaign-description-input"
              className="block text-sm font-medium text-slate-800"
            >
              Campaign description <span className="text-red-600">*</span>
            </label>
            <textarea
              id="campaign-description-input"
              rows={3}
              value={formValues.description}
              onChange={(event) =>
                handleFieldChange('description', event.target.value)
              }
              placeholder="Outline the relief supplies, affected region, and intended aid delivery scope. Do not include personal beneficiary information."
              aria-invalid={Boolean(errors.description)}
              aria-describedby={
                errors.description ? 'campaign-description-error' : undefined
              }
              className={`mt-1.5 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                errors.description
                  ? 'border-red-500 bg-red-50/30 focus:border-red-600'
                  : 'border-slate-300 bg-white focus:border-emerald-700'
              }`}
            />
            {errors.description && (
              <p
                id="campaign-description-error"
                role="alert"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {errors.description}
              </p>
            )}
          </div>

          {/* Privacy reminder */}
          <p className="rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed ring-1 ring-inset ring-slate-900/[0.05]">
            Privacy rule: Campaign descriptions are intended for public donor reporting. Never enter beneficiary names, phone numbers, or addresses here.
          </p>

          {/* Footer buttons */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200/90 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#0B3B2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#082C22] disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              {submitting ? 'Saving...' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
