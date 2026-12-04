// pure Liar's Dice game flow: takes a game, returns a new game
import { rollDice } from '@april-cs-npm/arcade-core';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const STARTING_DICE = 5;

// begin round 1: everyone rolls, the first seat bids first
export function startGame(game, random = Math.random) {
  return {
    ...game,
    status: 'active',
    round: 1,
    players: game.players.map((p) => ({
      ...p,
      dice: rollDice(STARTING_DICE, random)
    })),
    turn: game.players[0].username,
    currentBid: null,
    bidHistory: [],
    lastResult: null,
  };
}