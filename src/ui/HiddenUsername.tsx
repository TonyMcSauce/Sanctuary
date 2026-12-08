/**
 * Password managers and browsers expect a username beside every password field. Where the secret is
 * not the account password (the vault passphrase), a fixed name keeps it from being filed under, or
 * overwriting, the account login.
 */
export function HiddenUsername({ value }: { value: string }) {
  return <input type="text" name="username" autoComplete="username" value={value} readOnly hidden aria-hidden tabIndex={-1} />
}
