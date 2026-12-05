/**
 * FSRS-6 — a dependency-free port of ts-fsrs 6.0.1 (`dist/fsrs-6-CsW_0HyY.mjs`).
 *
 * Only the memory-state algorithm is ported: fixed default weights, no
 * optimizer, no learning steps. The caller owns the scheduling policy
 * (what a 10-minute relearning step means, when a card is "due").
 *
 * Everything here is a pure function of its arguments so `selftest.mjs` can
 * compare it against vectors produced by the official implementation.
 */

/** FSRS-6 default weights, verbatim from ts-fsrs. w[20] is the decay. */
export const DEFAULT_WEIGHTS = Object.freeze([
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001,
  1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014,
  1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
])

const W = DEFAULT_WEIGHTS
const BOUNDS = { sMin: 0.001, sMax: 36500, dMin: 1, dMax: 10 }

/** Decay is negative so that the forgetting curve falls. */
const DECAY = -W[20]
/** Growth factor chosen so that R(S) === 0.9. */
export const FACTOR = roundTo(Math.exp(Math.pow(DECAY, -1) * Math.log(0.9)) - 1, 8)

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** Probability of recall after `elapsedDays` at the given stability. */
export function retrievability(stability, elapsedDays) {
  if (!(stability > 0) || !(elapsedDays >= 0)) return 0
  return roundTo(Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY), 8)
}

/** Stability a brand-new card gets when first rated `grade` (1..4). */
export function initStability(grade) {
  return clamp(W[grade - 1], BOUNDS.sMin, BOUNDS.sMax)
}

/** Difficulty a brand-new card gets when first rated `grade` (1..4). */
export function initDifficulty(grade) {
  return roundTo(W[4] - Math.exp((grade - 1) * W[5]) + 1, 8)
}

/** Days until the card should come back to hit `retention`. */
export function nextInterval(stability, retention) {
  const r = Number.isFinite(retention) && retention > 0 && retention <= 1 ? retention : 0.9
  const days = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1)
  return Math.max(Math.round(days), 1)
}

/**
 * One review step.
 * @param {{stability:number, difficulty:number}|null} state null for a new card
 * @param {number} elapsedDays days since the previous review
 * @param {1|2|3|4} grade Again / Hard / Good / Easy
 */
export function step(state, elapsedDays, grade) {
  const g = clamp(Math.round(Number(grade) || 3), 1, 4)
  const t = Number.isFinite(elapsedDays) && elapsedDays > 0 ? elapsedDays : 0
  const previous = state !== null && typeof state === 'object' && Number.isFinite(state.stability)
    && state.stability > 0 && Number.isFinite(state.difficulty) && state.difficulty > 0
    ? state
    : null
  if (previous === null) {
    return {
      difficulty: clamp(initDifficulty(g), BOUNDS.dMin, BOUNDS.dMax),
      stability: initStability(g),
    }
  }
  const d = clamp(previous.difficulty, BOUNDS.dMin, BOUNDS.dMax)
  const s = clamp(previous.stability, BOUNDS.sMin, BOUNDS.sMax)
  const r = retrievability(s, t)
  let nextStability
  if (t === 0) {
    nextStability = nextShortTermStability(s, g)
  } else if (g === 1) {
    const afterFail = nextForgetStability(d, s, r)
    const floor = s / Math.exp(W[17] * W[18])
    nextStability = clamp(roundTo(floor, 8), BOUNDS.sMin, afterFail)
  } else {
    nextStability = nextRecallStability(d, s, r, g)
  }
  return {
    difficulty: nextDifficulty(d, g),
    stability: nextStability,
  }
}

/** Stability after a successful recall. */
export function nextRecallStability(d, s, r, g) {
  const hardPenalty = g === 2 ? W[15] : 1
  const easyBonus = g === 4 ? W[16] : 1
  const value = s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9])
    * (Math.exp((1 - r) * W[10]) - 1) * hardPenalty * easyBonus)
  return roundTo(clamp(value, BOUNDS.sMin, BOUNDS.sMax), 8)
}

/** Stability after forgetting. */
export function nextForgetStability(d, s, r) {
  const value = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14])
  return roundTo(clamp(value, BOUNDS.sMin, BOUNDS.sMax), 8)
}

/** Stability when the card is reviewed again the same day. */
export function nextShortTermStability(s, g) {
  const sinc = Math.pow(s, -W[19]) * Math.exp(W[17] * (g - 3 + W[18]))
  const masked = g >= 2 ? Math.max(sinc, 1) : sinc
  return roundTo(clamp(s * masked, BOUNDS.sMin, BOUNDS.sMax), 8)
}

/** Difficulty drifts toward the "easy" baseline to fight ease hell. */
export function nextDifficulty(d, g) {
  const delta = -W[6] * (g - 3)
  const damped = roundTo((delta * (10 - d)) / 9, 8)
  const meanReverted = meanReversion(initDifficulty(4), d + damped)
  return clamp(meanReverted, BOUNDS.dMin, BOUNDS.dMax)
}

function meanReversion(init, current) {
  return roundTo(W[7] * init + (1 - W[7]) * current, 8)
}
