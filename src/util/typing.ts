/**
 * Whether a key press is going into something the user is typing in. Shortcuts such as hold-space-to-pan, Enter to
 * finish a path or the tool letters must leave these alone, or a space or a letter never reaches the field.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable === true
  )
}
