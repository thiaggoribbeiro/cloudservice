import { useEffect, useId, useState, type CSSProperties } from "react";
import { CloudTones } from "./AvestaCloudLogo";
import { LOGO_SHADOW, LOGO_STRIPES, LOGO_VIEWBOX } from "./logoGeometry";
import { useAuth } from "../../auth/useAuth";

// Opening animation, following docs/splash-animado.md.

/** Minimum time on screen: intro ~1.9s, then the finished mark is held before the app. */
const MIN_MS = 3200;
const EXIT_MS = 420;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
/** draw timing for a stroke: starts at `at` ms, lasts `dur` ms */
const stroke = (at: number, dur: number) => ({ "--at": `${at}ms`, "--dur": `${dur}ms` }) as CSSProperties;

// Stripe 0 (the cloud's crown) drops in and bounces; 1-4 are brushed in
// staggered; 5 (bottom, darkest orange) is the closing stroke.
const DRAW: Record<number, [number, number]> = { 1: [0, 560], 2: [110, 560], 3: [220, 560], 4: [330, 520], 5: [950, 520] };

// Squash/bounce pivots on the bottom-centre of the crown stripe (user units).
const crown = LOGO_STRIPES[0];
const dropOrigin: CSSProperties = {
  transformOrigin: `${(crown.x1 + crown.x2) / 2}px ${(crown.y1 + crown.y2) / 2 + 10}px`,
};

const NAME = [
  ...Array.from("Avesta", (ch) => ({ ch, weight: 300 })),
  ...Array.from("Cloud", (ch) => ({ ch, weight: 600 })),
];

export function Splash({
  ready,
  tagline = "Seus arquivos, pastas e compartilhamentos num só lugar.",
}: {
  /** true when the app (session + profile) is ready to show */
  ready: boolean;
  tagline?: string;
}) {
  const id = useId();
  const [minDone, setMinDone] = useState(reducedMotion);
  const [phase, setPhase] = useState<"show" | "exit" | "gone">("show");

  useEffect(() => {
    if (minDone) return;
    const t = window.setTimeout(() => setMinDone(true), MIN_MS);
    return () => window.clearTimeout(t);
  }, [minDone]);

  useEffect(() => {
    if (ready && minDone && phase === "show") setPhase("exit");
  }, [ready, minDone, phase]);

  // separate effect: the exit timer must not be cancelled by the phase change itself
  useEffect(() => {
    if (phase !== "exit") return;
    const t = window.setTimeout(() => setPhase("gone"), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Carregando o AvestaCloud"
      className={`splash ${phase === "exit" ? "splash-exit" : ""}`}
    >
      <div className="splash-mark">
        <div className="splash-halo" aria-hidden="true" />
        <svg viewBox={LOGO_VIEWBOX} className="splash-svg" aria-hidden="true">
          <defs>
            <filter id={`${id}blur`} x="-50%" y="-300%" width="200%" height="700%">
              <feGaussianBlur stdDeviation="3" />
            </filter>
            {LOGO_STRIPES.map((stripe, i) => (
              <clipPath key={i} id={`${id}c${i}`}>
                <path d={stripe.d} />
              </clipPath>
            ))}
            {LOGO_STRIPES.map((stripe, i) =>
              DRAW[i] ? (
                <mask key={i} id={`${id}m${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width="302" height="287">
                  <path
                    d={`M ${stripe.x1} ${stripe.y1} L ${stripe.x2} ${stripe.y2}`}
                    stroke="#fff"
                    strokeWidth={34}
                    strokeLinecap="round"
                    fill="none"
                    pathLength={1}
                    className="splash-stroke"
                    style={stroke(...DRAW[i])}
                  />
                </mask>
              ) : null,
            )}
          </defs>

          <ellipse
            {...LOGO_SHADOW}
            fill="#8b8b8b"
            opacity={0.35}
            filter={`url(#${id}blur)`}
            className="splash-shadow"
          />

          {LOGO_STRIPES.map((_, i) =>
            DRAW[i] ? (
              <g key={i} clipPath={`url(#${id}c${i})`} mask={`url(#${id}m${i})`}>
                <CloudTones />
              </g>
            ) : (
              <g key={i} className="splash-drop" style={dropOrigin}>
                <g clipPath={`url(#${id}c${i})`}>
                  <CloudTones />
                </g>
              </g>
            ),
          )}
        </svg>
      </div>

      <div>
        <h1 className="splash-name font-brand" aria-label="AvestaCloud">
          {NAME.map(({ ch, weight }, i) => (
            <span
              key={i}
              aria-hidden="true"
              style={{
                fontWeight: weight,
                animation: `splash-letter 520ms cubic-bezier(0.2, 0, 0, 1) ${1150 + i * 70}ms both`,
              }}
            >
              {ch}
            </span>
          ))}
        </h1>
        <p className="splash-tagline">{tagline}</p>
      </div>

      <div className="splash-progress" aria-hidden="true">
        <div />
      </div>
    </div>
  );
}

/** App-level splash: covers the session check, replays after a login. */
export function AppSplash() {
  const { session, loading } = useAuth();
  return <Splash key={session?.user.id ?? "anon"} ready={!loading} />;
}
