import type { ContextInput } from "@/lib/types";
import { normalizeContext } from "@/lib/context";

type Props = { value: ContextInput; onChange: (value: ContextInput) => void };
type Overrides = NonNullable<ContextInput["overrides"]>;

export function ConstraintOverrides({ value, onChange }: Props) {
  const inferred = normalizeContext({ ...value, overrides: undefined }).constraints;
  function change(key: keyof Overrides, selected: string) {
    const overrides = { ...value.overrides };
    if (!selected) delete overrides[key];
    else if (key === "targetFormality") overrides[key] = Number(selected);
    else overrides[key] = selected === "true";
    onChange({ ...value, overrides });
  }
  return (
    <details className="constraint-edits">
      <summary>Edit outfit requirements</summary>
      <label>Event formality
        <select value={value.overrides?.targetFormality ?? ""} onChange={e => change("targetFormality", e.target.value)}>
          <option value="">From plans ({inferred.targetFormality}/5)</option>
          {["Very casual", "Casual", "Smart casual", "Professional", "Formal"].map((name, i) => (
            <option key={name} value={i + 1}>{i + 1} · {name}</option>
          ))}
        </select>
      </label>
      {([["walkingComfort", "Walking comfort"], ["indoorLayer", "Indoor layer"], ["requiresTrousers", "Trousers required"]] as const).map(([key, label]) => (
        <label key={key}>{label}
          <select value={String(value.overrides?.[key] ?? "")} onChange={e => change(key, e.target.value)}>
            <option value="">From plans ({inferred[key] ? "yes" : "no"})</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
      ))}
    </details>
  );
}
