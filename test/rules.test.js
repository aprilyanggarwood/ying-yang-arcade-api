import { nextPlayer, applyBid } from '../rules/liarsDice.js';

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