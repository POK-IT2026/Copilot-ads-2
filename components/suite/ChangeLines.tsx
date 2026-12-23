import Icon from "./Icon";

export interface Line {
  label: string;
  from: string;
  to: string;
}

/** Lo que va a cambiar: de qué a qué, antes de tocar la cuenta real. */
export default function ChangeLines({ lines }: { lines: Line[] }) {
  return (
    <div className="ms-box ms-num">
      {lines.map((l) => (
        <div key={l.label} style={{ gridTemplateColumns: "122px minmax(0,1fr) 13px minmax(0,1fr)", gap: 10, padding: "11px 14px" }}>
          <span className="ms-mut">{l.label}</span>
          <span className="ms-mut" style={{ textDecoration: "line-through", whiteSpace: "normal", textAlign: "right", overflowWrap: "anywhere" }}>{l.from}</span>
          <Icon name="right" size={13} />
          <b style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{l.to}</b>
        </div>
      ))}
    </div>
  );
}
