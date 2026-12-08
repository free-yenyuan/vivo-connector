import type { ReactNode } from "react";

export function PageBar({
  title,
  meta,
  status,
  actions,
}: {
  title: string;
  meta?: string;
  status?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-bar">
      <div className="page-bar-copy">
        <div className="page-bar-title">
          <h1>{title}</h1>
          {status}
        </div>
        {meta ? <p>{meta}</p> : null}
      </div>
      {actions ? <div className="page-bar-actions">{actions}</div> : null}
    </header>
  );
}
