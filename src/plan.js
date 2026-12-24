// The savings maths. No DOM or 3D in here, so it can be tested on its own.

export const LINES = [
  { id: 'rainy', name: 'Rainy day', color: '#ffae66', max: 1000, pot: 'rainy' },
  { id: 'rent', name: 'Rent', color: '#ff5a68', max: 3000 },
  { id: 'bills', name: 'Bills', color: '#74b6ff', max: 1200 },
  { id: 'everyday', name: 'Everyday', color: '#d98aff' }, // whatever is left
  { id: 'trip', name: 'Trip', color: '#fff0c4', max: 1000, pot: 'trip' },
  { id: 'home', name: 'Home', color: '#6fe9df', max: 1500, pot: 'home' },
]

// Overflow runs through the pots in this order.
export const POTS = [
  { id: 'rainy', name: 'Rainy day', start: 2400, goal: 3000 },
  { id: 'car', name: 'Car', start: 900, goal: 4000 },
  { id: 'trip', name: 'Trip', start: 600, goal: 1800 },
  { id: 'home', name: 'Home', start: 6200, goal: 20000 },
]

export const DEFAULTS = {
  pay: 3200,
  overflow: true,
  want: { rainy: 200, rent: 1250, bills: 340, trip: 150, home: 460 },
}

// Who gets paid first. When pay is short, the end of this list gives way first.
export const PRIORITY = ['rent', 'bills', 'rainy', 'home', 'trip']

export function split(pay, want) {
  let left = pay
  const out = {}
  for (const id of PRIORITY) {
    out[id] = Math.min(want[id], left)
    left -= out[id]
  }
  out.everyday = left
  return out
}

export const saved = (s) => s.rainy + s.trip + s.home

// Balances for months 0..months, plus the month each pot fills. No interest.
export function project(amounts, overflow, months) {
  const bal = Object.fromEntries(POTS.map((p) => [p.id, p.start]))
  const rows = [{ ...bal }]
  const full = {}
  for (const p of POTS) if (p.start >= p.goal) full[p.id] = 0
  for (let m = 1; m <= months; m++) {
    POTS.forEach((p, i) => {
      let money = amounts[p.id] || 0
      if (!overflow) { bal[p.id] += money; return }
      // Fill this pot, then walk down the chain. Leftover stays in the last pot.
      for (let j = i; j < POTS.length && money > 0; j++) {
        const q = POTS[j]
        const put = j === POTS.length - 1 ? money : Math.min(money, Math.max(0, q.goal - bal[q.id]))
        bal[q.id] += put
        money -= put
      }
    })
    for (const p of POTS) if (full[p.id] === undefined && bal[p.id] >= p.goal) full[p.id] = m
    rows.push({ ...bal })
  }
  return { rows, full }
}
