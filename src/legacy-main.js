import './legacy-style.css';
import { Game } from './game/Game.js';

const canvas = document.getElementById('game-canvas');
const game = new Game(canvas);

game.init().then(() => game.start()).catch(error => {
  console.error('Game initialization failed:', error);
  const loading = document.getElementById('game-loading');
  if (loading) loading.textContent = 'Could not load the game assets. Check the connection and reload.';
});
