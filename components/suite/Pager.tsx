export default function Pager({
  page,
  pages,
  from,
  to,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  from: number;
  to: number;
  total: number;
  onPage: (page: number) => void;
}) {
  // Con muchas páginas: la primera, la última y las vecinas.
  const shown = Array.from({ length: pages }, (_, i) => i).filter(
    (i) => pages <= 7 || i === 0 || i === pages - 1 || Math.abs(i - page) <= 1
  );
  return (
    <div className="ms-pager">
      <span className="ms-num">{total ? `${from + 1}–${to} de ${total}` : "0"}</span>
      {pages > 1 && (
        <div>
          <button type="button" aria-label="Página anterior" disabled={page === 0} onClick={() => onPage(page - 1)}>
            ‹
          </button>
          {shown.map((i, k) => (
            <span key={i}>
              {k > 0 && shown[k - 1] !== i - 1 && "… "}
              <button type="button" className={i === page ? "on" : ""} aria-current={i === page ? "page" : undefined} onClick={() => onPage(i)}>
                {i + 1}
              </button>
            </span>
          ))}
          <button type="button" aria-label="Página siguiente" disabled={page === pages - 1} onClick={() => onPage(page + 1)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}
