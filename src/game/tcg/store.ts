/**
 * Khela Hobe TCG — Zustand store.
 *
 * Wraps the pure modules (packs, decks, battle, economy, persistence) and
 * owns the client-side state. Hydration happens in an effect (localStorage
 * is client-only); the starter pack + deck are granted on first load.
 * No Math.random() in render — randomness happens in event handlers only.
 */

import { create } from 'zustand';
import { BATTLE_RULES, ECONOMY, effectiveEconomy, effectivePackDef, type PackType } from './config';
import { botChooseMove, createBattle, doAttack, endRound, makeFighter, switchFighter, type BattleState } from './battle';
import { bumpMission, claimDailyLogin, claimMission, grantBattleCoins, ratingAfter, addTransaction } from './economy';
import { openPack } from './packs';
import { grantStarter, loadTcgState, saveTcgState } from './persistence';
import { getTcgCharacter } from './roles';
import { CARDS, getCard } from '../cards';
import { mulberry32, uid, type Ability, type CardInstance, type TcgState } from './types';

export interface LastPackReveal {
  pack: PackType;
  cards: CardInstance[];
  at: string;
}

interface TcgStore {
  data: TcgState | null;
  hydrated: boolean;
  lastPack: LastPackReveal | null;
  battle: BattleState | null;
  /** remaining deck piles during a deck fight (player + bot) */
  battlePiles: { player: string[]; opponent: string[] } | null;
  battleFinished: boolean;
  loginReward: number | null;

  hydrate: () => void;
  buyPack: (pack: PackType) => string | null;
  openFreeStarterPack: () => void;
  createDeck: (name: string, cardInstanceIds: string[]) => string | null;
  deleteDeck: (deckId: string) => void;
  setActiveDeck: (deckId: string) => void;
  claimLogin: () => void;
  claimMissionReward: (missionId: string) => string | null;
  startNormalBattle: (cardIds: string[]) => void;
  startDeckBattle: () => string | null;
  startRankedBattle: (cardIds: string[]) => void;
  useAbility: (ability: Ability | null) => void;
  switchActive: (index: number) => void;
  botMove: () => void;
  finishBattle: () => void;
  leaveBattle: () => void;
  setConfigOverride: (key: string, value: unknown) => void;
  resetAll: () => void;
}

function persist(data: TcgState) {
  saveTcgState(data);
}

function randomTeam(rng: () => number, size: number): string[] {
  const shuffled = [...CARDS].sort(() => rng() - 0.5);
  return shuffled.slice(0, size).map((c) => c.id);
}

export const useTcgStore = create<TcgStore>()((set, get) => ({
  data: null,
  hydrated: false,
  lastPack: null,
  battle: null,
  battlePiles: null,
  battleFinished: false,
  loginReward: null,

  hydrate: () => {
    if (get().hydrated) return;
    let data = loadTcgState();
    const rng = mulberry32(Date.now() % 2147483647);
    if (!data.starterGranted) {
      data = grantStarter(data, rng);
      persist(data);
    }
    // Daily login: claim automatically on first load of the day.
    const login = claimDailyLogin(data);
    if (!login.alreadyClaimed) {
      data = login.state;
      persist(data);
      set({ loginReward: login.granted });
    }
    set({ data, hydrated: true });
  },

  buyPack: (pack) => {
    const { data } = get();
    if (!data) return 'Not loaded yet.';
    const def = effectivePackDef(pack, data.configOverrides);
    if (data.user.coins < def.price) return `Not enough coins — a ${def.name} costs ${def.price}.`;
    const rng = mulberry32((Date.now() % 2147483647) ^ 0x9e3779b9);
    const cards = openPack(pack, rng, def);
    let next = addTransaction(data, 'pack', -def.price, `Bought a ${def.name}`);
    // Duplicate refund: 4th+ copy of a card gives coins back.
    const counts = new Map<string, number>();
    for (const c of next.card_instances) counts.set(c.cardId, (counts.get(c.cardId) ?? 0) + 1);
    let refunds = 0;
    for (const c of cards) {
      const n = (counts.get(c.cardId) ?? 0) + 1;
      counts.set(c.cardId, n);
      if (n > 3) refunds += ECONOMY.duplicateRefund;
    }
    next = { ...next, card_instances: [...next.card_instances, ...cards] };
    if (refunds > 0) next = addTransaction(next, 'pack', refunds, 'Duplicate card refund');
    next = bumpMission(next, 'openPack');
    persist(next);
    set({ data: next, lastPack: { pack, cards, at: new Date().toISOString() } });
    return null;
  },

  openFreeStarterPack: () => {
    const { data } = get();
    if (!data || data.starterPackOpened) return;
    const rng = mulberry32((Date.now() % 2147483647) ^ 0x51ed);
    const cards = openPack('basic', rng);
    const next = bumpMission({ ...data, card_instances: [...data.card_instances, ...cards], starterPackOpened: true }, 'openPack');
    persist(next);
    set({ data: next, lastPack: { pack: 'basic', cards, at: new Date().toISOString() } });
  },

  createDeck: (name, cardInstanceIds) => {
    const { data } = get();
    if (!data) return 'Not loaded yet.';
    if (data.decks.length >= 10) return 'You can have at most 10 decks.';
    const now = new Date().toISOString();
    const deck = { deckId: uid('deck'), name, cards: cardInstanceIds, createdAt: now, updatedAt: now };
    const next = { ...data, decks: [...data.decks, deck] };
    persist(next);
    set({ data: next });
    return null;
  },

  deleteDeck: (deckId) => {
    const { data } = get();
    if (!data) return;
    const next = {
      ...data,
      decks: data.decks.filter((d) => d.deckId !== deckId),
      activeDeckId: data.activeDeckId === deckId ? data.decks.find((d) => d.deckId !== deckId)?.deckId ?? null : data.activeDeckId,
    };
    persist(next);
    set({ data: next });
  },

  setActiveDeck: (deckId) => {
    const { data } = get();
    if (!data) return;
    const next = { ...data, activeDeckId: deckId };
    persist(next);
    set({ data: next });
  },

  claimLogin: () => {
    const { data } = get();
    if (!data) return;
    const res = claimDailyLogin(data);
    if (!res.alreadyClaimed) {
      persist(res.state);
      set({ data: res.state, loginReward: res.granted });
    }
  },

  claimMissionReward: (missionId) => {
    const { data } = get();
    if (!data) return 'Not loaded yet.';
    const res = claimMission(data, missionId);
    if (res.error) return res.error;
    persist(res.state);
    set({ data: res.state });
    return null;
  },

  startNormalBattle: (cardIds) => {
    const rng = mulberry32((Date.now() % 2147483647) ^ 0xabc123);
    const battle = createBattle('normal', cardIds, randomTeam(rng, BATTLE_RULES.normalTeamSize), uid('battle'));
    set({ battle, battlePiles: null, battleFinished: false });
  },

  startDeckBattle: () => {
    const { data } = get();
    if (!data) return 'Not loaded yet.';
    const deck = data.decks.find((d) => d.deckId === data.activeDeckId);
    if (!deck) return 'No active deck — build one first.';
    const byId = new Map(data.card_instances.map((c) => [c.instanceId, c]));
    const cardIds = deck.cards.map((id) => byId.get(id)?.cardId).filter((x): x is string => Boolean(x));
    if (cardIds.length < 5) return 'Deck is too small to fight with.';
    const rng = mulberry32((Date.now() % 2147483647) ^ 0xdec601);
    const shuffled = [...cardIds].sort(() => rng() - 0.5);
    const hand = shuffled.slice(0, 5);
    const pile = shuffled.slice(5);
    const botDeck = randomTeam(rng, 20);
    const botHand = botDeck.slice(0, 5);
    const botPile = botDeck.slice(5);
    const battle = createBattle('deck', hand, botHand, uid('battle'));
    set({ battle, battlePiles: { player: pile, opponent: botPile }, battleFinished: false });
    return null;
  },

  startRankedBattle: (cardIds) => {
    const rng = mulberry32((Date.now() % 2147483647) ^ 0x7a11ed);
    const battle = createBattle('ranked', cardIds, randomTeam(rng, BATTLE_RULES.normalTeamSize), uid('battle'));
    set({ battle, battlePiles: null, battleFinished: false });
  },

  useAbility: (ability) => {
    const { battle } = get();
    if (!battle || battle.over || battle.toMove !== 'player') return;
    set({ battle: doAttack(battle, 'player', ability) });
  },

  switchActive: (index) => {
    const { battle } = get();
    if (!battle || battle.over || battle.toMove !== 'player') return;
    set({ battle: switchFighter(battle, 'player', index) });
  },

  botMove: () => {
    const { battle, data } = get();
    if (!battle || battle.over || battle.toMove !== 'opponent' || !data) return;
    const rng = mulberry32((Date.now() % 2147483647) ^ (battle.turn * 7919));
    const move = botChooseMove(battle, rng);
    let next = battle;
    if (move.switchTo !== null) {
      next = switchFighter(next, 'opponent', move.switchTo);
    } else {
      next = doAttack(next, 'opponent', move.ability);
    }
    if (next.over) {
      set({ battle: next });
      return;
    }
    // Both sides have moved — end the round (energy, equipment, transforms).
    const ownedAdvanced = (cardId: string) => {
      const copies = data.card_instances.filter((c) => c.cardId === cardId);
      const order = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic'];
      const need = getTcgCharacter(cardId).upgrade.requiresRarity;
      return copies.some((c) => order.indexOf(c.rarity) >= order.indexOf(need));
    };
    next = endRound(next, rng, ownedAdvanced);
    // Deck fight: draw 1 card per turn into a fainted slot, if any.
    const piles = get().battlePiles;
    if (piles && next.mode === 'deck') {
      const newPiles = { player: [...piles.player], opponent: [...piles.opponent] };
      for (const side of ['player', 'opponent'] as const) {
        const s = next[side];
        const faintedIdx = s.fighters.findIndex((f) => f.hp <= 0);
        if (faintedIdx === -1 || newPiles[side].length === 0) continue;
        const drawn = newPiles[side].shift()!;
        const fighters = s.fighters.slice();
        fighters[faintedIdx] = makeFighter(drawn);
        next = {
          ...next,
          [side]: { ...s, fighters },
          log: [...next.log, `${s.name} draws ${getCard(drawn).name} from the deck.`],
        };
      }
      set({ battlePiles: newPiles });
    }
    set({ battle: next });
  },

  finishBattle: () => {
    const { battle, data, battleFinished } = get();
    if (!battle || !battle.over || !data || battleFinished) return;
    const won = battle.winner === 'player';
    const coins = grantBattleCoins(data, won, effectiveEconomy(data.configOverrides));
    let next = coins.state;
    const ratingDelta = battle.mode === 'ranked' ? ratingAfter(won, next.ratings.rating) - next.ratings.rating : 0;
    next = {
      ...next,
      ratings: {
        rating: battle.mode === 'ranked' ? next.ratings.rating + ratingDelta : next.ratings.rating,
        wins: next.ratings.wins + (won ? 1 : 0),
        losses: next.ratings.losses + (won ? 0 : 1),
      },
      battles: [
        {
          battleId: battle.battleId,
          mode: battle.mode,
          opponent: 'Rival Bot',
          result: won ? ('win' as const) : ('loss' as const),
          coinsEarned: coins.granted,
          ratingDelta,
          playedAt: new Date().toISOString(),
        },
        ...next.battles,
      ].slice(0, 100),
    };
    if (won) {
      next = bumpMission(next, 'winBattle');
      next = bumpMission(next, 'winTwoBattles');
      next = bumpMission(next, 'weeklyWins');
    }
    persist(next);
    set({ data: next, battleFinished: true });
  },

  leaveBattle: () => {
    set({ battle: null, battlePiles: null, battleFinished: false });
  },

  setConfigOverride: (key, value) => {
    const { data } = get();
    if (!data) return;
    const next = { ...data, configOverrides: { ...data.configOverrides, [key]: value } };
    persist(next);
    set({ data: next });
  },

  resetAll: () => {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem('khela-hobe:tcg:v1');
    } catch {
      /* ignore */
    }
    set({ data: null, hydrated: false, lastPack: null, battle: null, battlePiles: null, battleFinished: false });
    get().hydrate();
  },
}));
