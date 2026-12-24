// Where sign-ups are sent, as a POST with { "email": "..." }.
// Until this is set, the form tells people sign-ups aren't open. It never fakes a success.
export const ENDPOINT = ''

export const clean = (s) => s.trim().toLowerCase()
export const valid = (s) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(s)

export async function join(email, endpoint = ENDPOINT, send = fetch) {
  if (!endpoint) return { ok: false, message: 'Sign-ups aren’t open yet. Please check back soon.' }
  try {
    const res = await send(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (res.ok) return { ok: true, message: 'You’re on the list.' }
  } catch { /* offline or blocked: same message as a server error */ }
  return { ok: false, message: 'That didn’t go through. Please try again.' }
}
