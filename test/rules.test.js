import { nextPlayer, applyBid, applyChallenge } from '../rules/liarsDice.js';

const game = {
  status: 'active',
  turn: 'april',
  currentBid: null,
  bidHistory: [],
  players: [
    { username: 'april', dice: [1, 2, 3, 4, 5] },
    { username: 'ming',  dice: [] },              // out of the game
    { username: 'hong',  dice: [6, 6] },
  ],
};

// nextPlayer
console.log(nextPlayer(game, 'april'));   // want 'hong' (skips ming, who has no dice)
console.log(nextPlayer(game, 'hong'));    // want 'april' (wraps around)

// applyBid
console.log(applyBid(game, 'hong', { quantity: 2, face: 3 }).error);   // want 'NOT_YOUR_TURN'
console.log(applyBid(game, 'april', { quantity: 2, face: 1 }).error);  // want 'INVALID_BID' (no ones)

const first = applyBid(game, 'april', { quantity: 2, face: 3 });
console.log(first.game.currentBid);   // want { username: 'april', quantity: 2, face: 3 }
console.log(first.game.turn);         // want 'hong'
console.log(game.currentBid);         // want null (the original game is unchanged)

console.log(applyBid(first.game, 'hong', { quantity: 2, face: 2 }).error);  // want 'INVALID_BID' (not higher)
console.log(applyBid(first.game, 'hong', { quantity: 2, face: 4 }).game.turn);  // want 'april'


const always1 = () => 0;   // every new die rolls a 1

const table = {
  status: 'active', round: 1, turn: 'april', bidHistory: [],
  players: [
    { username: 'april', dice: [1, 3, 5, 5, 6] },
    { username: 'ming',  dice: [2, 5, 1, 4, 4] },
    { username: 'hong',  dice: [5, 3, 3, 6, 2] },
  ],
};
// the table has four 2s: two real 2s plus two wild 1s

// 1. the bid holds: the challenger (april) loses a die and opens round 2
const holds = applyChallenge({ ...table, currentBid: { username: 'hong', quantity: 4, face: 2 } }, 'april', always1);
console.log(holds.game.lastResult.actual, holds.game.lastResult.loser);  // want 4 'april'
console.log(holds.game.players.map((p) => p.dice.length));               // want [4, 5, 5]
console.log(holds.game.round, holds.game.turn);                          // want 2 'april'
console.log(holds.game.players[0].dice);                                 // want [1, 1, 1, 1]

// 2. a bluff: the bidder (hong) loses a die and opens round 2
const bluff = applyChallenge({ ...table, currentBid: { username: 'hong', quantity: 5, face: 2 } }, 'april', always1);
console.log(bluff.game.lastResult.loser, bluff.game.turn);               // want 'hong' 'hong'

// 3. the loser is knocked out: the next player opens instead
const out = applyChallenge({
  status: 'active', round: 3, turn: 'ming', bidHistory: [],
  currentBid: { username: 'april', quantity: 1, face: 3 },
  players: [
    { username: 'april', dice: [3, 3] },
    { username: 'ming',  dice: [4] },
    { username: 'hong',  dice: [5, 5] },
  ],
}, 'ming', always1);
console.log(out.game.players[1].dice, out.game.turn);                    // want [] 'hong'

// 4. the game ends: only hong has dice left
const end = applyChallenge({
  status: 'active', round: 9, turn: 'april', bidHistory: [],
  currentBid: { username: 'hong', quantity: 1, face: 2 },
  players: [
    { username: 'april', dice: [6] },
    { username: 'ming',  dice: [] },
    { username: 'hong',  dice: [2, 2] },
  ],
}, 'april', always1);
console.log(end.game.status, end.game.winner, end.game.turn);            // want 'complete' 'hong' null

// 5. errors
console.log(applyChallenge({ ...table, currentBid: null }, 'april').error);  // want 'NO_BID'
console.log(applyChallenge({ ...table, currentBid: { username: 'hong', quantity: 4, face: 2 } }, 'ming').error);  // want 'NOT_YOUR_TURN'