import type { ServiceId } from "@/lib/services";

type R = Record<string, unknown>;

export default function ResultView({ serviceId, result }: { serviceId: ServiceId; result: R }) {
  return (
    <div className="output" data-testid="output">
      <h3>Result</h3>
      {serviceId === "summarize" && (
        <>
          <p data-testid="output-main">{String(result.summary)}</p>
          <p className="muted">
            {String(result.originalSentences)} sentences → {(result.sentences as string[]).length} · {Math.round(Number(result.compression) * 100)}% of original length
          </p>
        </>
      )}
      {serviceId === "translate" && (
        <>
          <p data-testid="output-main">{String(result.translation)}</p>
          <p className="muted">
            Engine: {result.engine === "mymemory" ? "MyMemory free API" : `on-device glossary (coverage ${Math.round(Number(result.coverage ?? 0) * 100)}%)`}
          </p>
        </>
      )}
      {serviceId === "sentiment" && (
        <>
          <p data-testid="output-main">
            <span className={`pill ${String(result.label)}`}>{String(result.label)}</span> score {String(result.score)}
          </p>
          <p className="muted">
            + {(result.positive as string[]).join(", ") || "—"} · − {(result.negative as string[]).join(", ") || "—"}
          </p>
        </>
      )}
      {serviceId === "keywords" && (
        <div className="chips" data-testid="output-main">
          {(result.keywords as { phrase: string; score: number }[]).map((k) => (
            <span key={k.phrase} className="chip">
              {k.phrase} <small>{k.score}</small>
            </span>
          ))}
        </div>
      )}
      {serviceId === "caption" && (
        <>
          <p data-testid="output-main">{String(result.caption)}</p>
          <div className="chips">
            {(result.palette as { name: string; share: number; hex: string }[]).map((p) => (
              <span key={p.name} className="chip">
                <i style={{ background: p.hex }} /> {p.name} {Math.round(p.share * 100)}%
              </span>
            ))}
            {(result.tags as string[]).map((t) => (
              <span key={t} className="chip tag">{t}</span>
            ))}
          </div>
        </>
      )}
      <details>
        <summary>Raw JSON</summary>
        <pre>{JSON.stringify(result, null, 2)}</pre>
      </details>
    </div>
  );
}
