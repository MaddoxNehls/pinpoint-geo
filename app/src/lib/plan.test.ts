import { describe, expect, it } from 'vitest'
import { planPins } from './plan'
import { cluster, fakeMarket, seeded } from './testing'

describe('planPins', () => {
  it('returns an empty plan when there are no venues', () => {
    const plan = planPins(fakeMarket(10, []), { pinRadiusMi: 1, maxPins: 5, objective: 'reach' })
    expect(plan.pins).toEqual([])
    expect(plan.coverage).toBe(0)
  })

  it('puts one pin on each separated cluster, biggest first', () => {
    const rand = seeded(1)
    const venues = [...cluster(rand, -5, 0, 60, 0.6), ...cluster(rand, 4, 4, 30, 0.6), ...cluster(rand, 3, -6, 10, 0.6)]
    const plan = planPins(fakeMarket(10, venues), { pinRadiusMi: 1, maxPins: 3, objective: 'reach' })

    expect(plan.pins.map((p) => p.added)).toEqual([60, 30, 10])
    expect(plan.coverage).toBe(1)
    expect(Math.hypot(plan.pins[0].x + 5, plan.pins[0].y)).toBeLessThan(0.4)
    expect(plan.pins.at(-1)!.cumulativeShare).toBe(1)
  })

  it('never counts a venue twice and assigns each covered venue to one pin', () => {
    const rand = seeded(2)
    const venues = cluster(rand, 0, 0, 500, 6)
    const plan = planPins(fakeMarket(10, venues), { pinRadiusMi: 1.5, maxPins: 8, objective: 'reach' })

    const perPin = new Array(plan.pins.length).fill(0)
    plan.assignment.forEach((a) => a >= 0 && perPin[a]++)
    expect(perPin).toEqual(plan.pins.map((p) => p.added))
    expect(plan.covered).toBe(perPin.reduce((a, b) => a + b, 0))
    expect(plan.covered).toBeLessThanOrEqual(500)
  })

  it('ranks pins so each adds no more than the one before', () => {
    const rand = seeded(3)
    const venues = [...cluster(rand, 0, 0, 300, 8), ...cluster(rand, 2, 2, 120, 1)]
    const { pins } = planPins(fakeMarket(10, venues), { pinRadiusMi: 1, maxPins: 12, objective: 'reach' })
    expect(pins.length).toBeGreaterThan(3)
    for (let i = 1; i < pins.length; i++) expect(pins[i].added).toBeLessThanOrEqual(pins[i - 1].added + 3)
  })

  it('stops before the pin limit once no pin would add two venues', () => {
    const rand = seeded(4)
    const plan = planPins(fakeMarket(10, cluster(rand, 0, 0, 40, 0.5)), { pinRadiusMi: 1, maxPins: 20, objective: 'reach' })
    expect(plan.pins).toHaveLength(1)
  })

  it('reports how much of the market area the pins use', () => {
    const rand = seeded(5)
    const plan = planPins(fakeMarket(10, cluster(rand, 0, 0, 40, 0.5)), { pinRadiusMi: 2, maxPins: 1, objective: 'reach' })
    // One 2-mile pin in a 10-mile market is 4% of the area.
    expect(plan.areaShare).toBeCloseTo(0.04, 2)
  })

  it('leaves a skipped area alone and spends the pin on the next best place', () => {
    const rand = seeded(8)
    const venues = [...cluster(rand, -5, 0, 60, 0.6), ...cluster(rand, 4, 4, 30, 0.6)]
    const m = fakeMarket(10, venues)
    const plan = planPins(m, { pinRadiusMi: 1, maxPins: 1, objective: 'reach', skip: [{ x: -5, y: 0, radiusMi: 1 }] })
    expect(plan.pins).toHaveLength(1)
    expect(plan.pins[0].added).toBe(30)
    expect(plan.pins[0].x).toBeGreaterThan(0)
    // Skipped venues still count in the market total, so coverage is honest about what was given up.
    expect(plan.coverage).toBeCloseTo(30 / 90)
    expect([...plan.assignment].filter((a) => a === -2).length).toBeGreaterThan(50)
  })

  it('lift prefers the over-indexed neighbourhood to the bigger but busier downtown', () => {
    const rand = seeded(6)
    // Downtown: 50 venues among 5,000 places. Neighbourhood: 30 venues among 200.
    const venues = [...cluster(rand, -4, 0, 50, 0.7), ...cluster(rand, 5, 0, 30, 0.7)]
    const others = [...cluster(rand, -4, 0, 4950, 0.7), ...cluster(rand, 5, 0, 170, 0.7)]
    const m = fakeMarket(10, venues, others)

    const reach = planPins(m, { pinRadiusMi: 1, maxPins: 1, objective: 'reach' })
    const lift = planPins(m, { pinRadiusMi: 1, maxPins: 1, objective: 'lift' })
    expect(reach.pins[0].x).toBeLessThan(0)
    expect(lift.pins[0].x).toBeGreaterThan(0)
    expect(lift.pins[0].index).toBeGreaterThan(5)
    expect(reach.pins[0].index).toBeLessThan(1)
  })

  it('lift places no pins when the audience is spread exactly like everything else', () => {
    const rand = seeded(7)
    const everything = cluster(rand, 0, 0, 4000, 9)
    const venues = everything.filter((_, i) => i % 20 === 0)
    const others = everything.filter((_, i) => i % 20 !== 0)
    const plan = planPins(fakeMarket(10, venues, others), { pinRadiusMi: 2, maxPins: 10, objective: 'lift' })
    // Sampling noise allows a little, but there is no real concentration to find.
    expect(plan.pins.every((p) => p.index < 2.5)).toBe(true)
  })
})
