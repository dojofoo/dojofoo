/** Small browser controls for isolated course views. No dependency on Dojo's host framework. */
export function Button(label, onClick) {
  const button = document.createElement("button")
  button.type = "button"
  button.textContent = label
  button.className = "cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium text-(--text) hover:bg-(--hover) focus-visible:outline-(--brand) aria-pressed:bg-(--hover)"
  button.addEventListener("click", onClick)
  return button
}

export function Select(label, choices, value, onChange) {
  const select = document.createElement("select")
  select.setAttribute("aria-label", label)
  select.className = "cursor-pointer rounded-lg bg-transparent px-2 py-1.5 text-sm font-medium text-(--text) hover:bg-(--hover) focus-visible:outline-(--brand)"
  for (const choice of choices) select.add(new Option(choice, choice))
  select.value = value
  select.addEventListener("change", () => onChange(select.value))
  return select
}
