/**
 * Khela Hobe TCG — deck validation.
 * Rules live in config.ts (deckSize, maxCopiesPerCard, startingHand).
 */

import { DECK_RULES } from './config';
import type { CardInstance } from './types';

export interface DeckValidation {
  valid: boolean;
  errors: string[];
}

/** Validate a deck given its card instance ids and the owned instances. */
export function validateDeck(cardInstanceIds: string[], owned: CardInstance[]): DeckValidation {
  const errors: string[] = [];
  if (cardInstanceIds.length !== DECK_RULES.deckSize) {
    errors.push(`Deck must have exactly ${DECK_RULES.deckSize} cards (has ${cardInstanceIds.length}).`);
  }
  const ownedIds = new Set(owned.map((c) => c.instanceId));
  for (const id of cardInstanceIds) {
    if (!ownedIds.has(id)) errors.push(`Card instance ${id} is not owned.`);
  }
  const byCard = new Map<string, number>();
  for (const id of cardInstanceIds) {
    const inst = owned.find((c) => c.instanceId === id);
    if (!inst) continue;
    byCard.set(inst.cardId, (byCard.get(inst.cardId) ?? 0) + 1);
  }
  for (const [cardId, count] of byCard) {
    if (count > DECK_RULES.maxCopiesPerCard) {
      errors.push(`Too many copies of ${cardId}: ${count} (max ${DECK_RULES.maxCopiesPerCard}).`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/** Count how many copies of a card are in a deck (by card id). */
export function copiesInDeck(cardId: string, deckCardIds: string[], owned: CardInstance[]): number {
  const inDeck = new Set(deckCardIds);
  return owned.filter((c) => c.cardId === cardId && inDeck.has(c.instanceId)).length;
}
