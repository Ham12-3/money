// The savings maths. No DOM in here, so it can be tested on its own.

// One order for everything: pots are paid, and passed on to, from the top down.
export const POTS = [
  { id: 'rainy', name: 'Rainy day', start: 2415, goal: 3000, max: 600 },
  { id: 'car', name: 'Car', start: 865, goal: 4000, max: 600 },
  { id: 'trip', name: 'Lisbon', start: 590, goal: 1800, max: 600 },
  { id: 'home', name: 'Home', start: 7130, goal: 20000, max: 1500 },
]

export const DEFAULTS = {
  pay: 3185,
  overflow: true,
  want: { rent: 1240, bills: 338, everyday: 700, rainy: 200, car: 100, trip: 150, home: 300 },
}

// Rent, bills and everyday money are covered before any pot gets a cent.
export const FIRST = ['rent', 'bills', 'everyday']

export function split(pay, want) {
  let left = pay
  const out = {}
  for (const id of [...FIRST, ...POTS.map((p) => p.id)]) {
    out[id] = Math.min(want[id], left)
    left -= out[id]
  }
  out.everyday += left // anything unassigned is yours to spend
  return out
}

export const saved = (s) => POTS.reduce((a, p) => a + s[p.id], 0)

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
      // Fill this pot, then walk down the list. Leftover stays in the last pot.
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
