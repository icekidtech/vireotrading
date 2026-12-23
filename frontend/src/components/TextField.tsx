import { useId } from "react";

interface Props {
  name: string;
  label: string;
  type?: "text" | "email";
  autoComplete?: string;
  defaultValue?: string;
  error?: string;
}

export function TextField({ name, label, type = "text", autoComplete, defaultValue, error }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        className="input"
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        maxLength={254}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <p id={`${id}-error`} className="fieldError" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
