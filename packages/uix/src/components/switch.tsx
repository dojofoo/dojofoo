import "../styles/switch.css";
import { useState, type ButtonHTMLAttributes } from "react";

export type SwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "defaultChecked"> & {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
};

/** A shared, round switch whose shape stays constant across themes. */
export function Switch({ checked, defaultChecked = false, onCheckedChange, className, onClick, children, ...props }: SwitchProps) {
  const [internal, setInternal] = useState(defaultChecked);
  const value = checked ?? internal;
  return <>
    <button {...props} type="button" role="switch" aria-checked={value} className={["ui-switch", className].filter(Boolean).join(" ")} onClick={event => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (checked === undefined) setInternal(!value);
      onCheckedChange?.(!value);
    }}>{children}</button>
  </>;
}
