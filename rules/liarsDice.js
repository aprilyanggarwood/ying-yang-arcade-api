// pure Liar's Dice game flow: takes a game, returns a new game
import { rollDice, isHigherBid, resolveChallenge } from '@april-cs-npm/arcade-core';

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


// `username` challenges the current bid; returns { game } or { error }
export function applyChallenge(game, username, random = Math.random) {
  if (game.status !== 'active') return { error: 'NOT_ACTIVE' };
  if (game.turn !== username) return { error: 'NOT_YOUR_TURN' };
  if (!game.currentBid) return { error: 'NO_BID' };

  const bid = game.currentBid;
  const { actual, loser } = resolveChallenge(bid, game.players.map((p) => p.dice));
  const loserName = loser === 'bidder' ? bid.username : username;

  // the reveal: everyone's hand from the round just played
  const lastResult = {
    round: game.round,
    bid,
    challenger: username,
    actual,
    loser: loserName,
    hands: game.players.map((p) => ({ username: p.username, dice: p.dice })),
  };

  // the loser drops one die, then everyone still in rolls a new hand
  const players = game.players.map((p) => {
    const count = p.username === loserName ? Math.max(0, p.dice.length - 1) : p.dice.length;
    return { ...p, dice: rollDice(count, random) };
  });

  // one player left with dice: game over
  const alive = players.filter((p) => p.dice.length > 0);
  if (alive.length === 1) {
    return {
      game: {
        ...game, players, lastResult,
        status: 'complete',
        winner: alive[0].username,
        turn: null, currentBid: null, bidHistory: [],
      },
    };
  }

  // otherwise, a new round; the loser opens, unless they're out
  const next = { ...game, players, lastResult, round: game.round + 1, currentBid: null, bidHistory: [] };
  const loserStillIn = players.find((p) => p.username === loserName).dice.length > 0;
  next.turn = loserStillIn ? loserName : nextPlayer(next, loserName);
  return { game: next };
}


// the current player loses their turn; the standing bid stays
export function skipTurn(game) {
  if (game.status !== 'active') return game;
  return { ...game, turn: nextPlayer(game, game.turn) };
}