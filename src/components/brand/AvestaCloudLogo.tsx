import { useId } from "react";
import { LOGO_BASE_FILL, LOGO_STRIPES, LOGO_TONES, LOGO_VIEWBOX } from "./logoGeometry";

/** The faceted cloud tones, to be clipped by the stripes. */
export function CloudTones() {
  return (
    <>
      <rect x="0" y="0" width="302" height="287" fill={LOGO_BASE_FILL} />
      {LOGO_TONES.map((tone) => (
        <path key={tone.fill} d={tone.d} fill={tone.fill} stroke={tone.fill} strokeWidth={0.6} />
      ))}
    </>
  );
}

/** Static AvestaCloud cloud mark. */
export function CloudMark({ className }: { className?: string }) {
  const clipId = useId();
  return (
    <svg viewBox={LOGO_VIEWBOX} className={className} aria-hidden="true">
      <clipPath id={clipId}>
        {LOGO_STRIPES.map((stripe, i) => (
          <path key={i} d={stripe.d} />
        ))}
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <CloudTones />
      </g>
    </svg>
  );
}

/** "AvestaCloud" set in Montserrat: Avesta 300, Cloud 600. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-brand leading-none text-light-on-surface ${className}`} aria-label="AvestaCloud">
      <span className="font-light" aria-hidden="true">Avesta</span>
      <span className="font-semibold" aria-hidden="true">Cloud</span>
    </span>
  );
}

/** Mark + name, side by side (header/sidebar) or stacked (login). */
export function AvestaCloudLogo({ stacked = false, className = "" }: { stacked?: boolean; className?: string }) {
  return stacked ? (
    <span className={`flex flex-col items-center gap-3 ${className}`}>
      <CloudMark className="h-20 w-auto" />
      <Wordmark className="text-[30px]" />
    </span>
  ) : (
    <span className={`flex items-center gap-2 ${className}`}>
      <CloudMark className="h-[1.6em] w-auto" />
      <Wordmark />
    </span>
  );
}
