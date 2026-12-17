import { useEffect, useState } from "react";

/**
 * Campo de data com rascunho local: não perde a escolha enquanto o valor ainda está incompleto
 * e só avisa o pai (`onCommit`) quando a data está completa (AAAA-MM-DD).
 */
export function DateField({
  id,
  value,
  disabled,
  required,
  onCommit,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  required?: boolean;
  onCommit: (iso: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <input
      id={id}
      className="input"
      type="date"
      value={draft}
      disabled={disabled}
      required={required}
      aria-invalid={!value}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (/^\d{4}-\d{2}-\d{2}$/.test(v)) onCommit(v);
      }}
    />
  );
}
