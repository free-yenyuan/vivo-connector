export function StatusPill({
  label,
  tone = "connected",
}: {
  label: string;
  tone?: "connected" | "idle" | "warning" | "danger";
}) {
  return (
    <span className={`status-pill ${tone}`}>
      <span className="status-dot" />
      {label}
    </span>
  );
}
