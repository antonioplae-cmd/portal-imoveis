"use client";

/** Último recurso, quando até o layout principal falha. Sem estilos globais: tudo inline. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, display: "grid", placeItems: "center", minHeight: "100vh", color: "#0f172a" }}>
        <title>Erro</title>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24 }}>O site está com um problema</h1>
          <p style={{ color: "#475569" }}>Tente de novo em alguns segundos.</p>
          <button type="button" onClick={() => retry()} style={{ marginTop: 16, padding: "12px 20px", borderRadius: 8, border: 0, background: "#0f2e2a", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            Tentar de novo
          </button>
        </div>
      </body>
    </html>
  );
}
