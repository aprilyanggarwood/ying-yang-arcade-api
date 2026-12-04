import { db } from '../db.js';
import { ObjectId } from 'mongodb';

const games = db.collection('liarsDice');

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const STARTING_DICE = 5;

// a new seat for a user; dice are rolled when the game starts
function seatFor(user) {
  return { userId: user._id, username: user.username, dice: [] };
}

// create a game; the creator takes the first seat
export async function createLiarsDiceGame(user) {
  const game = {
    status: 'waiting',
    creator: user._id,
    players: [seatFor(user)],   // seat order is turn order
    turn: null,                 // username whose turn it is, once started
    currentBid: null,           // { username, quantity, face }
    bidHistory: [],             // this round's bids
    round: 0,
    lastResult: null,           // the last challenge's reveal
    winner: null,
    createdAt: new Date(),
  };
  const result = await games.insertOne(game);
  return { _id: result.insertedId, ...game };
}

// find one game by id (or null)
export async function findLiarsDiceGame(id) {
  if (!ObjectId.isValid(id)) return null;
  return await games.findOne({ _id: new ObjectId(id) });
}

// take a seat; returns the updated game, or null if the seat can't be taken
export async function joinLiarsDiceGame(id, user) {
  if (!ObjectId.isValid(id)) return null;
  return await games.findOneAndUpdate(
    {
      _id: new ObjectId(id),
      status: 'waiting',                                   // not started yet
      'players.userId': { $ne: user._id },                  // not already seated
      [`players.${MAX_PLAYERS - 1}`]: { $exists: false },  // seat 6 is still empty
    },
    { $push: { players: seatFor(user) } },
    { returnDocument: 'after' }
  );
}

// save the whole game (used by the socket code)
export async function saveLiarsDiceGame(game) {
  await games.replaceOne({ _id: game._id }, game);
}

// open games plus games this user is in, with everyone's dice hidden
export async function listLiarsDiceGames(userId) {
  return await games
    .find({ $or: [{ status: 'waiting' }, { 'players.userId': userId }] })
    .project({ 'players.dice': 0 })   // hide everyone's dice
    .sort({ createdAt: -1 })
    .toArray();
}


// the game as one viewer may see it: dice counts for everyone,
// dice faces only for the viewer's own seat
export function liarsDiceForViewer(game, viewerId) {
  const me = game.players.find((p) => String(p.userId) === String(viewerId));
  return {
    ...game,
    players: game.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      diceCount: p.dice.length,
    })),
    myDice: me ? me.dice : null,
  };
}