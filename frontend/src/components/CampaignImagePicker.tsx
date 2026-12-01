import { ImageIcon, Sparkles } from 'lucide-react';
import {
  CAMPAIGN_IMAGE_PRESETS,
  isValidCampaignImageUrl,
} from '../utils/formatters';
import { CampaignImage } from './portal/CampaignImage';

interface CampaignImagePickerProps {
  value: string | null;
  campaignName?: string;
  onChange: (nextUrl: string | null) => void;
  error?: string | null;
}

export function CampaignImagePicker({
  value,
  campaignName,
  onChange,
  error,
}: CampaignImagePickerProps) {
  const currentUrl = value?.trim() || '';
  const isPreset = CAMPAIGN_IMAGE_PRESETS.some((p) => p.url === currentUrl);
  const urlInvalid = Boolean(currentUrl) && !isValidCampaignImageUrl(currentUrl);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-[#0B3B2E]" aria-hidden={true} />
          <span>Campaign Cover Image (shown on Dashboard &amp; Public Portal)</span>
        </span>
        {currentUrl && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-900"
          >
            Reset to Auto
          </button>
        )}
      </div>

      {/* Live Preview */}
      <div className="relative h-32 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        <CampaignImage
          src={urlInvalid ? null : value}
          campaignName={campaignName}
          alt={campaignName ? `${campaignName} preview` : 'Campaign cover preview'}
          className="h-full w-full"
        />
        <span className="absolute bottom-2 left-2 rounded bg-slate-950/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
          {!currentUrl
            ? 'Auto-selected by campaign title'
            : isPreset
              ? CAMPAIGN_IMAGE_PRESETS.find((p) => p.url === currentUrl)?.label || 'Preset image'
              : 'Custom image URL'}
        </span>
      </div>

      {/* Preset Thumbnails */}
      <div className="grid grid-cols-5 gap-2">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`flex flex-col items-center justify-center rounded-lg border p-1.5 text-center transition-all ${
            !currentUrl
              ? 'border-[#0B3B2E] bg-emerald-50/70 ring-1 ring-[#0B3B2E]'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <Sparkles className="h-4 w-4 text-[#0B3B2E]" aria-hidden={true} />
          <span className="mt-1 text-[10px] font-semibold text-slate-700 leading-tight">
            Auto
          </span>
        </button>

        {CAMPAIGN_IMAGE_PRESETS.map((preset) => {
          const selected = currentUrl === preset.url;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.url)}
              className={`group overflow-hidden rounded-lg border text-left transition-all ${
                selected
                  ? 'border-[#0B3B2E] ring-2 ring-[#0B3B2E]/80'
                  : 'border-slate-200 hover:border-slate-400'
              }`}
              title={preset.label}
            >
              <img
                src={preset.url}
                alt={preset.label}
                className="h-9 w-full object-cover"
              />
              <span className="block truncate px-1 py-0.5 text-[10px] font-medium text-slate-700 bg-white">
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Optional Custom HTTPS URL */}
      <div>
        <label
          htmlFor="campaign-image-url-input"
          className="block text-[11px] font-medium text-slate-500"
        >
          Or paste a custom image URL (https://...)
        </label>
        <input
          id="campaign-image-url-input"
          type="url"
          value={currentUrl}
          onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
          placeholder="/images/campaign-flood.jpg or https://example.org/relief.jpg"
          className={`mt-1 block w-full rounded-md border px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none ${
            urlInvalid || error
              ? 'border-red-500 bg-red-50/30 focus:border-red-600'
              : 'border-slate-300 bg-white focus:border-emerald-700'
          }`}
        />
        {(urlInvalid || error) && (
          <p className="mt-1 text-[11px] font-medium text-red-700">
            {error || 'Enter a valid https:// URL or /images/... path.'}
          </p>
        )}
      </div>
    </div>
  );
}
