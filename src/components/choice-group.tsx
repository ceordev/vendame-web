"use client";
export function ChoiceGroup({
  name,
  label,
  options,
  value,
  defaultValue,
  onChange,
  required = false,
}: {
  name: string;
  label: string;
  options: [string, string][];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
}) {
  const initial = defaultValue ?? options[0]?.[0];
  return (
    <fieldset className="choice-group">
      <legend>{label}</legend>
      <div className="choice-options">
        {options
          .filter(([option]) => option !== "")
          .map(([option, text]) => (
            <label key={option} className="choice-option">
              <input
                type="radio"
                name={name}
                value={option}
                required={required}
                checked={value === undefined ? undefined : value === option}
                defaultChecked={
                  value === undefined ? initial === option : undefined
                }
                onChange={(event) => onChange?.(event.target.value)}
              />
              <span>{text}</span>
            </label>
          ))}
      </div>
    </fieldset>
  );
}
