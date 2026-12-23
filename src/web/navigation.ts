import type { KeyboardEvent } from 'react'

// A group is a single Tab stop. Arrow keys move through it in source order,
// including when the items wrap onto a second line.
export function moveInGroup(event: KeyboardEvent<HTMLElement>, activate = true) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
  ]
  const index = buttons.findIndex((b) => b === event.target)
  if (index < 0) return
  let next: number
  switch (event.key) {
    case 'ArrowLeft':
      next = index - 1
      break
    case 'ArrowRight':
      next = index + 1
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = buttons.length - 1
      break
    default:
      return
  }
  event.preventDefault()
  const button = buttons[next]
  if (!button) return
  button.focus()
  if (activate) button.click()
}
