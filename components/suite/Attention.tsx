import Link from "next/link";
import type { AlertGroup } from "@/lib/alerts";
import FitList from "./FitList";

/** "Piden atención": lo más urgente, con liga directa a su alerta. */
export default function Attention({ alerts, total, scope }: { alerts: AlertGroup[]; total: number; scope?: string }) {
  const href = scope ? `/alertas?plataforma=${scope}` : "/alertas";
  return (
    <section className="ms-card ms-col">
      <div className="ms-ct">
        <h2>Piden atención</h2>
        {total > 0 && (
          <div className="ms-ct-x">
            <Link className="ms-link" href={href}>
              {total > alerts.length ? `Ver las ${total}` : "Ver todas"}
            </Link>
          </div>
        )}
      </div>
      {alerts.length === 0 ? (
        <p className="ms-note ms-mut">Nada pendiente. Se revisa en cada sincronización.</p>
      ) : (
        <FitList>
          {alerts.map((a) => (
            <div className="ms-li" key={a.key}>
              <span className={`ms-tag ${a.kind}`}>{a.tag}</span>
              <div className="ms-li-t">
                <b title={a.name}>{a.name}</b>
                <p title={a.detail}>{a.detail}</p>
              </div>
              <Link className="ms-btn s" href={`/alertas?ver=${encodeURIComponent(a.key)}`} aria-label={`Ver la alerta de ${a.name}`}>
                Ver
              </Link>
            </div>
          ))}
        </FitList>
      )}
    </section>
  );
}
