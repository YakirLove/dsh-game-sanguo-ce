export const BASE_TROOP_MORALE = 50
export const NEW_RECRUIT_MORALE = 30

export function blendTroopMorale(current: number, morale: number, incoming: number, incomingMorale: number): number {
  const total = current + incoming
  return total ? Math.round((current * morale + incoming * incomingMorale) / total) : BASE_TROOP_MORALE
}

export function recruitMoraleAfter(count: number, morale: number, recruits: number, inspired = 0): number {
  if (recruits === 0) return morale
  const entryMorale = NEW_RECRUIT_MORALE + 10 * inspired / recruits
  const blended = blendTroopMorale(count, morale, recruits, entryMorale)
  return count > 0 && morale > entryMorale ? Math.min(blended, morale - 1) : blended
}
