import './style.css';
import { Game } from './city/game.js';

const game = new Game(document.getElementById('view'), document.getElementById('ui'));
game.load().catch(e => { console.error(e); game.hud.fail(e.message); });
if (import.meta.env.DEV) window.game = game;
