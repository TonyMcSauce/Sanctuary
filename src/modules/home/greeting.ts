export function greetingFor(date: Date): string {
  const h = date.getHours()
  if (h < 5) return 'Still up'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(date)
}

/** A friendly first name from a display name, falling back to the email prefix. */
export function firstNameFor(user: { displayName: string | null; email: string | null }): string {
  const fromName = user.displayName?.trim().split(/\s+/)[0]
  if (fromName) return fromName
  const prefix = user.email?.split('@')[0]?.split(/[._+-]/)[0]
  if (!prefix) return ''
  return prefix.charAt(0).toUpperCase() + prefix.slice(1)
}
