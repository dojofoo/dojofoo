/** Small browser controls for isolated course views. No dependency on Dojo's host framework. */
export function Button(label: string, onClick: (event: MouseEvent) => void) {
  const button = document.createElement("button")
  button.type = "button"
  button.textContent = label
  button.className = "cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-(--text) hover:bg-(--hover) focus-visible:outline-(--brand) aria-pressed:bg-(--hover)"
  button.addEventListener("click", onClick)
  return button
}

export function Select(label: string, choices: readonly string[], value: string, onChange: (value: string) => void) {
  const select = document.createElement("select")
  select.setAttribute("aria-label", label)
  select.className = "cursor-pointer rounded-lg bg-transparent px-2 py-1.5 text-sm font-medium text-(--text) hover:bg-(--hover) focus-visible:outline-(--brand)"
  for (const choice of choices) select.add(new Option(choice, choice))
  select.value = value
  select.addEventListener("change", () => onChange(select.value))
  return select
}

export function Keycap(keys: string) {
  const key = document.createElement("kbd")
  key.className = "rounded bg-(--hover) px-1.5 py-0.5 font-mono text-(--text)"
  key.textContent = keys
  return key
}

/** A clickable shortcut hint. The activity owns the key binding. */
export function Shortcut(label: string, keys: string, onClick: () => void) {
  const button = Button("", onClick)
  button.classList.add("inline-flex", "items-center", "gap-1")
  button.append(Keycap(keys), label)
  return button
}

export function Metric(label: string, value: string | number) {
  const cell = document.createElement("div")
  cell.className = "flex flex-col items-center text-xs text-(--muted)"
  const number = document.createElement("strong")
  number.className = "text-xl font-medium text-(--text)"
  number.textContent = String(value)
  cell.append(number, label)
  return cell
}

export function Results(...metrics: HTMLElement[]) {
  const result = document.createElement("div")
  result.setAttribute("role", "status")
  result.className = "flex flex-wrap justify-center gap-4 font-mono tabular-nums"
  result.append(...metrics)
  return result
}
