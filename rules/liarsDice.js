// pure Liar's Dice game flow: takes a game, returns a new game
import { rollDice, isHigherBid } from '@april-cs-npm/arcade-core';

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


// the next seat after `username` that still has dice (wraps around the table)
export function nextPlayer(game, username) {
  const n = game.players.length;
  const start = game.players.findIndex((p) => p.username === username);
  for (let step = 1; step <= n; step++) {
    const p = game.players[(start + step) % n];
    if (p.dice.length > 0) return p.username;
  }
  return username;   // nobody else has dice
}

// `username` bids; returns { game } or { error }
export function applyBid(game, username, bid) {
  if (game.status !== 'active') return { error: 'NOT_ACTIVE' };
  if (game.turn !== username) return { error: 'NOT_YOUR_TURN' };
  if (!isHigherBid(bid, game.currentBid)) return { error: 'INVALID_BID' };

  const newBid = { username, quantity: bid.quantity, face: bid.face };
  return {
    game: {
      ...game,
      currentBid: newBid,
      bidHistory: [...game.bidHistory, newBid],
      turn: nextPlayer(game, username),
    },
  };
}