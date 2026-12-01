import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { resolveCampaignImageUrl } from '../../utils/formatters';

interface CampaignImageProps {
  src?: string | null;
  alt: string;
  campaignName?: string;
  className?: string;
}

export function CampaignImage({
  src,
  alt,
  campaignName,
  className = '',
}: CampaignImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src, campaignName]);

  const resolvedSrc = !failed ? resolveCampaignImageUrl(src, campaignName) : null;

  if (!resolvedSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-500 ${className}`}
        role="img"
        aria-label={alt}
      >
        <ShieldCheck className="h-8 w-8 text-slate-400" aria-hidden={true} />
        <span className="mt-2 text-xs font-medium text-slate-500 px-4 text-center">
          DisasterFund Relief Operation
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
