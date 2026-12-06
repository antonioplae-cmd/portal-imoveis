/**
 * Ilustração da home: um pedaço de bairro visto de cima, com quadras, lotes,
 * uma praça e o imóvel marcado. Desenhada à mão em SVG, sem fotos de banco de imagem.
 */
type Block = {
  x: number;
  y: number;
  w: number;
  h: number;
  lots: number;
  dir?: "h" | "v";
  kind?: "park" | "home";
};

const BLOCKS: Block[] = [
  { x: 16, y: 16, w: 118, h: 78, lots: 4 },
  { x: 150, y: 16, w: 132, h: 78, lots: 5 },
  { x: 298, y: 16, w: 166, h: 78, lots: 6 },
  { x: 16, y: 110, w: 118, h: 112, lots: 3, dir: "v" },
  { x: 150, y: 110, w: 132, h: 112, lots: 0, kind: "park" },
  { x: 298, y: 110, w: 76, h: 112, lots: 3, dir: "v" },
  { x: 390, y: 110, w: 74, h: 112, lots: 3, dir: "v" },
  { x: 16, y: 238, w: 118, h: 146, lots: 4, dir: "v" },
  { x: 150, y: 238, w: 132, h: 66, lots: 4 },
  { x: 150, y: 320, w: 132, h: 64, lots: 4 },
  { x: 298, y: 238, w: 166, h: 146, lots: 5, kind: "home" },
];

const TREES = [
  [178, 140, 13],
  [206, 132, 9],
  [252, 146, 15],
  [172, 192, 10],
  [228, 196, 12],
  [262, 186, 8],
  [200, 168, 7],
];

function Lots({ b }: { b: Block }) {
  if (!b.lots) return null;
  const lines = [];
  for (let i = 1; i < b.lots; i++) {
    if (b.dir === "v") {
      const y = b.y + (b.h / b.lots) * i;
      lines.push(<line key={i} x1={b.x} x2={b.x + b.w} y1={y} y2={y} />);
    } else {
      const x = b.x + (b.w / b.lots) * i;
      lines.push(<line key={i} x1={x} x2={x} y1={b.y} y2={b.y + b.h} />);
    }
  }
  return (
    <g stroke="var(--color-line)" strokeWidth="1.5">
      {lines}
    </g>
  );
}

export function BlocksIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 480 400"
      className={className}
      role="img"
      aria-label="Mapa ilustrado de um bairro, com um imóvel marcado em uma das quadras"
    >
      <defs>
        <clipPath id="quadra-map-clip">
          <rect width="480" height="400" rx="8" />
        </clipPath>
      </defs>
      <g clipPath="url(#quadra-map-clip)">
        <rect width="480" height="400" fill="var(--color-surface)" />
        {BLOCKS.map((b, i) => (
          <g key={i}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx="3"
              fill={
                b.kind === "park"
                  ? "var(--color-brand-100)"
                  : b.kind === "home"
                    ? "var(--color-accent-50)"
                    : "#fff"
              }
              stroke={
                b.kind === "home"
                  ? "var(--color-accent-300)"
                  : "var(--color-line)"
              }
              strokeWidth="1.5"
            />
            <Lots b={b} />
          </g>
        ))}
        {TREES.map(([cx, cy, r], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={r}
            fill="var(--color-brand-300)"
            opacity={0.85}
          />
        ))}
        <path
          d="M150 212c30-14 70 6 132-8"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.8"
        />

        {/* Avenida em diagonal, para o mapa não ficar quadriculado demais */}
        <path
          d="M-10 330 L200 -10"
          stroke="var(--color-paper)"
          strokeWidth="18"
        />
        <path
          d="M-10 330 L200 -10"
          stroke="var(--color-line)"
          strokeWidth="1.5"
          strokeDasharray="8 8"
        />

        {/* O lote em destaque, já com a casa */}
        <rect
          x="398.4"
          y="239"
          width="31.6"
          height="144"
          fill="var(--color-accent-100)"
        />
        <path
          d="M402.5 318 414.2 306 426 318v16h-23.5z"
          fill="var(--color-accent-400)"
        />
      </g>

      {/* Alfinete e etiqueta */}
      <g transform="translate(414.2 262)">
        <path
          d="M0 0c-12 0-21 9-21 21 0 15 21 33 21 33s21-18 21-33C21 9 12 0 0 0z"
          fill="var(--color-brand-900)"
          transform="translate(0 -50)"
        />
        <circle cx="0" cy="-29" r="7" fill="var(--color-paper)" />
      </g>
      <g transform="translate(312 150)">
        <rect
          width="150"
          height="54"
          rx="6"
          fill="#fff"
          stroke="var(--color-line)"
          strokeWidth="1.5"
        />
        <text
          x="14"
          y="22"
          fontSize="12"
          fill="var(--color-muted)"
          style={{ fontFamily: "var(--font-sans)" }}
        >
          Casa · 3 quartos
        </text>
        <text
          x="14"
          y="42"
          fontSize="17"
          fontWeight="600"
          fill="var(--color-ink)"
          style={{ fontFamily: "var(--font-sans)" }}
        >
          R$ 890 mil
        </text>
      </g>
    </svg>
  );
}
