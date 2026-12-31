import { KIT, SHOWROOM, SPECS } from '../vehicles/models.js';
import { el } from './hud.js';
export const COLORS = ['#e4002b', '#ff6a13', '#ffc72c', '#2fbf4f', '#0a7d8c', '#1557ff', '#5b2be0', '#e52e8a', '#f2f2ee', '#8b9096', '#23262b', '#070809'];
export const GLOWS = ['#ff1f8f', '#a020ff', '#2b5bff', '#00d5ff', '#1dff7a', '#ffd000', '#ff5a00', '#ff1a1a', '#ffffff'];
const FIN = ['Gloss', 'Metallic', 'Satin', 'Matte', 'Chrome'], MODES = ['Off', 'Steady', 'Pulse', 'Rainbow', 'Beat'];
export const DEFAULT = { kit: { spoiler: 0, splitter: 0, skirts: 0, diffuser: 0, arches: 0, hood: 0, roof: 0, rims: 0 }, owned: {}, paint: '#ff6a13', finish: 1, rim: '#8b9096', glow: '#00d5ff', glowMode: 1, ride: 0, stiff: 1, stage: 0 };

export const freshCar = c => ({ ...DEFAULT, ...c, kit: { ...DEFAULT.kit, ...c?.kit }, owned: { ...c?.owned } });

/** Body shop: every change is applied to the live car immediately. */
export class Garage {
  constructor(root, game) { this.g = game; this.el = el('div', 'garage', '', root); this.el.hidden = true; this.open = false; }
  show() { this.open = true; this.el.hidden = false; this.render(); this.el.scrollTop = 0; document.exitPointerLock?.(); }
  hide() { this.open = false; this.el.hidden = true; this.g.store(); }
  buy(key, cost) { const g = this.g; if (g.save.car.owned[key] || !cost) return true; if (g.save.cash < cost) { g.audio.fail(); this.msg = `You need $${(cost - g.save.cash).toLocaleString()} more. Run a job from the map.`; this.render(); return false; } g.save.cash -= cost; g.save.car.owned[key] = 1; g.audio.cash(); return true; }
  render() {
    const g = this.g, c = g.save.car, E = this.el, top = E.scrollTop; E.innerHTML = `<h2>${SPECS[g.save.active].name}</h2><div class="bal">$${g.save.cash.toLocaleString()}</div>`; if (this.msg) { el('p', '', this.msg, E).style.color = 'var(--coral)'; this.msg = ''; }
    const sec = t => { const s = el('section', '', `<h3>${t}</h3>`, E); return el('div', 'opts', '', s); }, apply = () => { g.applyCar(); this.render(); };
    { const o = sec('Your cars'); for (const [k, cost] of Object.entries(SHOWROOM)) { const own = g.save.cars[k], s = SPECS[k], b = el('button', g.save.active === k ? 'on' : '', s.name + (own ? '' : `<small>$${cost.toLocaleString()}</small>`), o); b.title = `${Math.round(s.top * 3.6)} km/h, ${s.mass} kg`; b.onclick = () => { if (!own) { if (g.save.cash < cost) { g.audio.fail(); this.msg = `You need $${(cost - g.save.cash).toLocaleString()} more for the ${s.name}. Run a job from the map.`; E.scrollTop = 0; return this.render(); } g.save.cash -= cost; g.save.cars[k] = freshCar({ paint: COLORS[Object.keys(SHOWROOM).indexOf(k) * 5 % COLORS.length], glowMode: 0 }); g.audio.cash(); } g.save.active = k; g.glowOn = g.save.car.glowMode > 0; g.audio.thud(); apply(); }; } }
    for (const [k, d] of Object.entries(KIT)) { if (g.save.active !== 'sport' && k !== 'rims') continue; const o = sec(d.label); d.opts.forEach((n, i) => { const own = c.owned[k + i] || !d.cost[i], b = el('button', c.kit[k] === i ? 'on' : '', n + (own ? '' : `<small>$${d.cost[i].toLocaleString()}</small>`), o); b.onclick = () => { if (this.buy(k + i, d.cost[i])) { c.kit[k] = i; g.audio.ratchet(); apply(); } }; }); }
    const sw = (t, list, key) => { const o = sec(t); for (const v of list) { const b = el('button', 'sw' + (c[key] === v ? ' on' : ''), '', o); b.style.background = v; b.setAttribute('aria-label', `${t} ${v}`); b.onclick = () => { c[key] = v; apply(); }; } return o; };
    sw('Paint', COLORS, 'paint'); const f = sec('Finish'); FIN.forEach((n, i) => { el('button', c.finish === i ? 'on' : '', n, f).onclick = () => { c.finish = i; apply(); }; }); sw('Wheel colour', COLORS.slice(6).concat('#c9a24a'), 'rim'); sw('Neon underglow', GLOWS, 'glow'); const m = sec('Neon pattern'); MODES.forEach((n, i) => { el('button', c.glowMode === i ? 'on' : '', n, m).onclick = () => { c.glowMode = i; g.glowOn = i > 0; apply(); }; });
    const s = el('section', '', '<h3>Suspension</h3>', E), sl = (t, k, a, b, st) => { const l = el('label', '', `<span>${t}</span>`, s), i = el('input', '', '', l); i.type = 'range'; i.min = a; i.max = b; i.step = st; i.value = c[k]; i.oninput = () => { c[k] = +i.value; g.applyCar(); }; }; sl('Ride height', 'ride', -.055, .12, .005); sl('Spring rate', 'stiff', .55, 2.2, .05);
    const p = sec('Engine'); ['Stock', 'Stage 1', 'Stage 2', 'Stage 3'].forEach((n, i) => { const cost = i * 3500, own = c.owned['stage' + i] || !i; el('button', c.stage === i ? 'on' : '', n + (own ? '' : `<small>$${cost.toLocaleString()}</small>`), p).onclick = () => { if (this.buy('stage' + i, cost)) { c.stage = i; g.audio.ratchet(); apply(); } }; });
    el('button', 'done', 'Back to the street', E).onclick = () => g.leaveGarage(); E.scrollTop = top;
  }
}
