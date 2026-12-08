import { Check } from "lucide-react";

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="toast" role="status" aria-live="polite" key={message}>
      <span className="toast-icon">
        <Check size={13} />
      </span>
      {message}
    </div>
  );
}
