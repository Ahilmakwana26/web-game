/* Dev helper: await (await import('/tools/boot.js')).boot() -> starts the game with saving switched off and all test helpers loaded. */
export async function boot(limit = 45000) {
  const t = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)); while (!document.querySelector('.go') && !/Could not/.test(document.body.innerText) && Date.now() - t < limit) await wait(300);
  const go = document.querySelector('.go'); if (!go) return document.body.innerText.slice(0, 300); go.click(); await wait(1200); game.store = () => {}; game.fixed = 1; game.post.setScale(1); await import('/tools/drive.js'); await import('/tools/gpu.js'); await import('/tools/autotest.js'); return 'ready in ' + (Date.now() - t) + ' ms';
}
