# Abertura animada (splash) com a logo que "se desenha"

Receita reutilizável da tela de carregamento criada no **Aptus**. A logo é recriada em SVG e cada peça
é animada separadamente; depois o nome sobe letra por letra e a tela se dissolve revelando o app.

> **Como usar em outro app:** entregue este arquivo ao assistente junto com a logo (PNG/SVG), o nome do app
> e a frase de apoio, e diga: *"Implemente a abertura animada descrita em `splash-animado.md` com esta logo."*
> A seção [Prompt pronto](#prompt-pronto) tem um texto para copiar.

---

## 1. O que a animação faz

| Tempo | Efeito |
|---|---|
| 0 – 0,7 s | O traço principal da logo se desenha (como caneta) |
| 0,4 – 0,8 s | Traços secundários completam a forma |
| 0,65 – 1,3 s | Elementos "soltos" (ex.: um ponto) **caem e quicam** no lugar |
| 0,95 – 1,5 s | O traço de destaque (cor da marca) é desenhado por último — o "fecho" |
| 1,1 s | Halo suave na cor da marca acende atrás da logo |
| 1,15 – 1,8 s | Letras do nome sobem uma a uma, saindo de um leve desfoque |
| 1,55 s | Frase de apoio aparece |
| 1,8 s em diante | Se ainda carregando: ponto pulsa + barra fina varre a base |
| ao terminar | Fade + leve zoom (420 ms) revelando o app |

Regras de comportamento:

- **Tempo mínimo** (`MIN_MS`, padrão 3200 ms): a animação sempre toca inteira e a marca pronta fica um instante
  na tela. Se os dados demorarem mais, ela continua até `ready`.
- **Re-toca após login** (o componente é "rekeyed" pelo id do usuário).
- **`prefers-reduced-motion`**: mostra a marca pronta, sem animação e sem tempo mínimo.
- Fundo acompanha o tema (claro/escuro) via variável CSS.

---

## 2. Passo crítico: transformar a logo em SVG animável

A animação depende de **traços** (`stroke`) — não dá para "desenhar" um PNG. Recrie a logo com formas simples:

| Forma na logo | Elemento SVG | Animação |
|---|---|---|
| Traço/arco grosso com ponta redonda | `<path>` com `stroke`, `stroke-linecap="round"` | desenho (`splash-stroke`) |
| Check, seta, linha quebrada | `<path d="M … L … L …">` com `stroke-linejoin="round"` | desenho |
| Círculo/ponto cheio | `<circle>` com `fill` | queda + quique (`splash-dot`) |
| Letra/forma complexa | `<path>` com `fill` | fade/scale (use `splash-fade-up`) |

**Como medir** (ex.: logo 2000×2000 px): com Pillow, classifique os pixels por cor, pegue a *bounding box* de cada
peça e estime centro/raio dos arcos. Depois **sobreponha a reconstrução à imagem original** (desenhe as formas
semitransparentes por cima com Pillow) e ajuste até coincidir — só então anime.

Dicas:

- Arcos do mesmo círculo: comando `A r r 0 large sweep x y`. Em SVG (y para baixo), `sweep=1` = horário.
- Espessura do traço = espessura da peça; `stroke-linecap="round"` reproduz pontas arredondadas.
- Use `pathLength={1}` em cada traço: assim o mesmo CSS desenha qualquer path (dashoffset 1 → 0).
- `viewBox` = bbox do desenho com ~20 px de margem.

Exemplo (logo do Aptus, espaço 2000×2000):

```text
anel cinza   : M 536 666 A 480 480 0 0 0 1144 1397   stroke #6C6C6C, largura 215
arco superior: M 775 524 A 480 480 0 0 1 1132 576    stroke #8D8D8D, largura 205
ponto        : circle cx 1323 cy 790 r 106           fill   #ABABAB
check        : M 952 1056 L 1227 1316 L 1768 790     stroke #C1531C, largura 208
viewBox      : 280 380 1610 1220
```

---

## 3. CSS (cole no CSS global)

Portátil: não depende de Tailwind. Ajuste as variáveis `--splash-*` ao tema do app.

```css
:root {
  --splash-bg: #F8FAFC;          /* fundo da página */
  --splash-text: #0F172A;        /* nome do app */
  --splash-muted: #475569;       /* frase de apoio */
  --splash-track: #E2E8F0;       /* trilho da barra */
  --splash-accent: #A33D00;      /* cor da marca (halo + barra) */
}
:root[data-theme='dark'] {
  --splash-bg: #0E0E0F;
  --splash-text: #E7E7EA;
  --splash-muted: #A1A1AA;
  --splash-track: #313136;
  --splash-accent: #F2894F;
}

/* strokes use pathLength=1: offset 1 -> 0 draws the line; opacity hides the round-cap dot before it starts */
@keyframes splash-draw {
  0% { stroke-dashoffset: 1; opacity: 0; }
  1% { opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes splash-drop {
  0% { transform: translateY(-320px) scale(0.6); opacity: 0; }
  55% { transform: translateY(0) scale(1.12, 0.88); opacity: 1; }
  75% { transform: translateY(-40px) scale(0.96, 1.04); }
  100% { transform: translateY(0) scale(1); opacity: 1; }
}
@keyframes splash-pulse { from { transform: scale(1); } to { transform: scale(1.18); } }
@keyframes splash-letter {
  from { transform: translateY(0.55em) rotate(4deg); opacity: 0; filter: blur(6px); }
  to { transform: none; opacity: 1; filter: none; }
}
@keyframes splash-fade-up { from { transform: translateY(8px); opacity: 0; } }
@keyframes splash-bar { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@keyframes splash-glow { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: scale(1); } }

.splash {
  position: fixed; inset: 0; z-index: 100;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px;
  background: var(--splash-bg);
}
.splash-exit {
  opacity: 0; transform: scale(1.06); pointer-events: none;
  transition: opacity 420ms ease-in, transform 420ms ease-in;
}
.splash-mark { position: relative; }
.splash-halo {
  position: absolute; inset: -30%; border-radius: 9999px; filter: blur(40px);
  background: color-mix(in srgb, var(--splash-accent) 10%, transparent);
  animation: splash-glow 900ms ease-out 1100ms both;
}
.splash-svg { position: relative; width: 176px; height: auto; overflow: visible; }
.splash-stroke {
  stroke-dasharray: 1;
  animation: splash-draw var(--dur) cubic-bezier(0.65, 0, 0.35, 1) var(--at) both;
}
.splash-dot {
  transform-box: fill-box; transform-origin: center;
  animation:
    splash-drop 620ms cubic-bezier(0.3, 0.7, 0.4, 1) 650ms both,
    splash-pulse 900ms ease-in-out 1900ms infinite alternate;
}
.splash-name {
  display: flex; margin: 0; line-height: 1; letter-spacing: -0.01em;
  font-size: 48px; color: var(--splash-text);
  font-family: var(--splash-font, inherit); font-weight: 700;
}
.splash-name span { display: inline-block; }
.splash-tagline { margin: 8px 0 0; font-size: 14px; color: var(--splash-muted); text-align: center; }
.splash-progress {
  width: 112px; height: 3px; border-radius: 9999px; overflow: hidden; background: var(--splash-track);
  animation: splash-fade-up 400ms ease-out 1800ms both;
}
.splash-progress > div {
  width: 40%; height: 100%; border-radius: 9999px; background: var(--splash-accent);
  animation: splash-bar 1100ms cubic-bezier(0.65, 0, 0.35, 1) 1800ms infinite;
}

@media (prefers-reduced-motion: reduce) {
  .splash *, .splash { animation-duration: 0.01ms !important; animation-delay: 0s !important;
    animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}
```

---

## 4. Componente React (`Splash.tsx`)

Troque apenas o bloco **MARCA** pelas formas da sua logo (seção 2) e os textos.

```tsx
import { CSSProperties, useEffect, useState } from 'react';

/** Minimum time on screen: intro ~1.9s, then the finished mark is held before the app. */
const MIN_MS = 3200;
const EXIT_MS = 420;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
/** draw timing for a stroke: starts at `at` ms, lasts `dur` ms */
const stroke = (at: number, dur: number) => ({ '--at': `${at}ms`, '--dur': `${dur}ms` }) as CSSProperties;

export function Splash({
  ready,
  name = 'Aptus',
  tagline = 'Gestão de Licenças da Avesta',
}: {
  /** true when the app (session + data) is ready to show */
  ready: boolean;
  name?: string;
  tagline?: string;
}) {
  const [minDone, setMinDone] = useState(reducedMotion);
  const [phase, setPhase] = useState<'show' | 'exit' | 'gone'>('show');

  useEffect(() => {
    if (minDone) return;
    const t = window.setTimeout(() => setMinDone(true), MIN_MS);
    return () => window.clearTimeout(t);
  }, [minDone]);

  useEffect(() => {
    if (ready && minDone && phase === 'show') setPhase('exit');
  }, [ready, minDone, phase]);

  // separate effect: the exit timer must not be cancelled by the phase change itself
  useEffect(() => {
    if (phase !== 'exit') return;
    const t = window.setTimeout(() => setPhase('gone'), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === 'gone') return null;

  return (
    <div role="status" aria-live="polite" aria-label={`Carregando o ${name}`} className={`splash ${phase === 'exit' ? 'splash-exit' : ''}`}>
      <div className="splash-mark">
        <div className="splash-halo" aria-hidden="true" />
        <svg viewBox="280 380 1610 1220" className="splash-svg" aria-hidden="true">
          {/* ===== MARCA: troque pelas formas da sua logo ===== */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 536 666 A 480 480 0 0 0 1144 1397" stroke="#6C6C6C" strokeWidth={215}
              pathLength={1} className="splash-stroke" style={stroke(0, 700)} />
            <path d="M 775 524 A 480 480 0 0 1 1132 576" stroke="#8D8D8D" strokeWidth={205}
              pathLength={1} className="splash-stroke" style={stroke(380, 420)} />
          </g>
          <circle cx={1323} cy={790} r={106} fill="#ABABAB" className="splash-dot" />
          <path d="M 952 1056 L 1227 1316 L 1768 790" fill="none" stroke="#C1531C" strokeWidth={208}
            strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="splash-stroke" style={stroke(950, 520)} />
          {/* ===== fim da MARCA ===== */}
        </svg>
      </div>

      <div>
        <h1 className="splash-name" aria-label={name}>
          {name.split('').map((ch, i) => (
            <span key={i} aria-hidden="true"
              style={{ animation: `splash-letter 520ms cubic-bezier(0.2, 0, 0, 1) ${1150 + i * 70}ms both` }}>
              {ch === ' ' ? ' ' : ch}
            </span>
          ))}
        </h1>
        <p className="splash-tagline" style={{ animation: 'splash-fade-up 500ms ease-out 1550ms both' }}>
          {tagline}
        </p>
      </div>

      <div className="splash-progress" aria-hidden="true"><div /></div>
    </div>
  );
}
```

---

## 5. Integração no app

O splash cobre **as duas esperas** (verificação da sessão e carga dos dados) e fica por cima do app:

```tsx
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined = checking
  const [dataReady, setDataReady] = useState(false);
  const ready = session === null || (session !== undefined && dataReady);

  return (
    <>
      {/* re-keyed per user: plays again after login */}
      <Splash key={session?.user.id ?? 'anon'} ready={ready} />
      {session === null && <LoginView />}
      {session && <Dashboard key={session.user.id} onReady={setDataReady} />}
    </>
  );
}

// inside Dashboard: report when data (or an error) is in; render nothing while loading
useEffect(() => { onReady(Boolean(dataLoaded || loadError)); }, [dataLoaded, loadError, onReady]);
if (!dataLoaded) return null;
```

Para evitar "flash" de tema errado, aplique o tema no `<html data-theme>` com um script inline no `<head>`
antes do primeiro paint.

---

## 6. Ajustes rápidos

| O quê | Onde |
|---|---|
| Tempo mínimo na tela | `MIN_MS` (ms) |
| Ordem/ritmo do desenho | `stroke(at, dur)` em cada traço |
| Início das letras / intervalo entre elas | `1150 + i * 70` |
| Altura da queda do ponto / quique | keyframes `splash-drop` |
| Velocidade da saída | `EXIT_MS` + `transition` de `.splash-exit` |
| Tamanho da logo | `.splash-svg { width }` |
| Fonte do nome | `--splash-font` (ex.: a fonte da marca via `@font-face`) |

---

## Prompt pronto

> Implemente a abertura animada descrita no arquivo `splash-animado.md` (anexo) neste app.
> Logo: `<caminho da logo>`. Nome do app: `<Nome>`. Frase: `<frase de apoio>`. Fonte do nome: `<fonte ou "a atual">`.
> Siga o passo 2: recrie a logo em SVG com formas simples (traços animáveis), **sobreponha à imagem original
> para conferir antes de animar**, e mantenha a sequência de tempos, o tempo mínimo de 3,2 s, o re-toque após login,
> o suporte a modo escuro e a `prefers-reduced-motion`. Use a cor da marca no halo, na barra e no último traço.
