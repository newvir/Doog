// ==UserScript==
// @name         DOOG Robô Testador
// @namespace    doog-robo
// @version      1.0
// @description  Joga o DOOG: O Cão do Sertão do começo ao fim sozinho e gera um relatório de erros.
// @match        *://*.github.io/*
// @match        file:///*
// @match        http://localhost/*
// @match        http://127.0.0.1/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  const main = function () {
    if (!document.getElementById('tela')) return;
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (typeof APP !== 'undefined' && typeof Game !== 'undefined' && typeof frame === 'function') { clearInterval(wait); start(); }
      else if (tries > 100) clearInterval(wait);
    }, 100);

    function start() {
      if (window.DOOG_ROBO) return;
      // ---------------- estado do robô ----------------
      const R = {
        on: false, turbo: 2, god: true, skill: 2, startEp: 0, t0: 0, realT0: 0,
        log: [], errors: {}, shots: [], levels: [], cur: null, lastG: null, finished: false,
        path: null, pathT: 0, goal: null, goalKey: '', blockedGoals: {}, stuck: { t: 0, x: 0, y: 0, acc: 0, total: 0, wig: 0, wx: 0, wy: 0 },
        useT: 0, menuT: 0, lastCheck: 0, frames: 0, fpsAcc: 0, fpsN: 0, lastRaf: performance.now(), wpnT: 0,
      };
      window.DOOG_ROBO = R;
      const now = () => ((performance.now() - R.realT0) / 1000).toFixed(1) + 's';
      const ev = (tipo, msg, extra) => { R.log.push({ t: now(), fase: R.cur ? R.cur.id : '-', tipo, msg, ...(extra || {}) }); if (R.log.length > 600) R.log.shift(); render(); };
      const err = (tipo, msg, stack) => {
        const k = tipo + '|' + msg; if (!R.errors[k]) R.errors[k] = { tipo, msg, stack: stack || '', vezes: 0, primeira: now(), fase: R.cur ? R.cur.id : '-' };
        R.errors[k].vezes++; if (R.errors[k].vezes === 1) { ev('ERRO', tipo + ': ' + msg); snap(tipo + ': ' + msg); }
      };
      const snap = (why) => { if (R.shots.length >= 6) return; try { R.shots.push({ t: now(), motivo: why, img: document.getElementById('tela').toDataURL('image/jpeg', 0.6) }); } catch (e) { } };

      // ---------------- captura de erros ----------------
      window.addEventListener('error', e => err('EXCEÇÃO', e.message || String(e), e.error && e.error.stack));
      window.addEventListener('unhandledrejection', e => err('PROMESSA', String(e.reason), e.reason && e.reason.stack));
      const ce = console.error.bind(console);
      console.error = function (...a) { try { const x = a[0]; err('CONSOLE', x && x.message ? x.message : a.map(String).join(' '), x && x.stack); } catch (e) { } ce(...a); };

      // ---------------- teclado simulado ----------------
      const press = (code) => { const k = code === 'Space' ? ' ' : code === 'Enter' ? 'Enter' : code; window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k, bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k, bubbles: true })); };
      const release = () => { for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft']) APP.keys[k] = false; APP.fireM = false; };

      // ---------------- mapa / caminhos ----------------
      const idx = (L, x, y) => y * L.w + x;
      function passable(G, i) {
        const L = G.L; if (i < 0 || i >= L.w * L.h || L.solid[i] || L.block[i]) return false;
        const d = L.door[i]; if (d >= 0) { const D = L.doors[d]; if (D.key && !G.p.keys[D.key]) return false; if (D.secret && D.open < 0.9) return false; }
        return true;
      }
      function bfs(G, goalFn, maxN) {
        const L = G.L, W = L.w; const s = idx(L, Math.floor(G.p.x), Math.floor(G.p.y));
        const prev = new Int32Array(L.w * L.h).fill(-2); prev[s] = -1; const q = [s]; let h = 0;
        while (h < q.length) {
          const c = q[h++]; if (goalFn(c) && c !== s) { const p = []; let k = c; while (k >= 0) { p.push(k); k = prev[k]; } return p.reverse(); }
          if (q.length > (maxN || 1e9)) break;
          for (const j of [c + 1, c - 1, c + W, c - W]) { if (prev[j] !== -2 || !passable(G, j)) continue; if (L.hazard[j] && G.p.pw.bota <= 0 && !goalFn(j) && Math.random() < 0) continue; prev[j] = c; q.push(j); }
        }
        if (goalFn(s)) return [s];
        return null;
      }
      function chooseGoal(G) {
        const L = G.L, p = G.p; const cell = it => idx(L, Math.floor(it.x), Math.floor(it.y));
        const bad = k => (R.blockedGoals[k] || 0) > G.time;
        // 1) chaves que faltam
        const keys = G.items.filter(it => !it.taken && it.t.startsWith('chave')).map(it => ({ k: 'item' + cell(it), cells: new Set([cell(it)]), label: 'pegar ' + it.t }));
        // 2) saúde quando fraco / munição quando acabando
        const extra = [];
        if (p.hp < 45) extra.push(...G.items.filter(it => !it.taken && ['marmita', 'petisco', 'cuscuz', 'baiao'].includes(it.t)).map(it => ({ k: 'item' + cell(it), cells: new Set([cell(it)]), label: 'curar com ' + it.t, near: 14 })));
        const totalAmmo = p.ammo.racao + p.ammo.bolinhas * 4 + p.ammo.osso * 8 + p.ammo.fogos;
        if (totalAmmo < 30) extra.push(...G.items.filter(it => !it.taken && /racao|Racao|bolinhas|Bolinhas|osso|Ossos|fogos|Fogos/.test(it.t)).map(it => ({ k: 'item' + cell(it), cells: new Set([cell(it)]), label: 'munição ' + it.t, near: 16 })));
        const tryGoals = (list) => { let best = null; for (const g of list) { if (bad(g.k)) continue; const path = bfs(G, c => g.cells.has(c)); if (path && (!g.near || path.length <= g.near) && (!best || path.length < best.path.length)) best = { g, path }; } return best; };
        let b = tryGoals(extra); if (b) return b;
        // chefe: ir atrás dos inimigos vivos
        if (L.bossLevel) { const alive = G.enemies.filter(e => e.state !== 'down' && e.boss); b = tryGoals(alive.map(e => { const c = cell(e), set = new Set(); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set.add(c + dx + dy * L.w); return { k: 'boss', cells: set, label: 'caçar o chefe' }; })); if (b) return b; }
        b = tryGoals(keys); if (b) return b;
        if (L.exit) { const ex = idx(L, L.exit.x, L.exit.y); const adj = new Set([ex + 1, ex - 1, ex + L.w, ex - L.w]); b = tryGoals([{ k: 'exit', cells: adj, label: 'ir para a SAÍDA', exit: true }]); if (b) return b; }
        // nada alcançável: caçar inimigos restantes como último recurso
        b = tryGoals(G.enemies.filter(e => e.state !== 'down').slice(0, 20).map(e => ({ k: 'en' + cell(e), cells: new Set([cell(e)]), label: 'caçar inimigo' })));
        return b;
      }

      // ---------------- mira / combate ----------------
      const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
      function turnTo(G, a, maxStep) { const d = angDiff(G.p.a, a); const step = Math.max(-maxStep, Math.min(maxStep, d)); APP.mdx += step / (APP.sens * (typeof SENS_K !== 'undefined' ? SENS_K : 0.0011)); return Math.abs(d); }
      function visibleEnemies(G) {
        const p = G.p; const out = [];
        for (const e of G.enemies) { if (e.state === 'down') continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < 15 && G.los(p.x, p.y, e.x, e.y)) out.push({ e, d }); }
        return out.sort((a, b) => a.d - b.d);
      }
      function pickWeapon(G, vis) {
        const p = G.p; if (G.time < R.wpnT) return; R.wpnT = G.time + 1.2;
        const has = i => p.has[i] && G.ammoOK(i); const near = vis.length ? vis[0].d : 99;
        let want = 2;
        if (p.pw.rapadura > 0 && near < 1.6) want = 0;
        else if (has(7) && vis.length >= 5 && near > 2.5) want = 7;
        else if (has(6)) want = 6;
        else if (has(5) && near > 3.5 && vis.some(v => v.e.D.hp >= 150)) want = 5;
        else if (has(4)) want = 4;
        else if (has(3)) want = 3;
        else if (has(2)) want = 2;
        else if (p.has[1]) want = 1; else want = 0;
        if (want !== p.weapon && p.pend < 0) { APP.edge.slot = WEAPONS[want].slot; if (want === 1 || want === 0) { if (p.weapon !== want) APP.edge.slot = 1; } }
      }

      // ---------------- passo do robô ----------------
      function levelStart(G) {
        if (R.cur) finishLevelRec('abandonada');
        R.cur = { id: G.L.def.id, nome: G.L.def.name, inicio: now(), gT0: 0, mortes: 0, travadas: 0, pulada: false, status: 'jogando', fps: [], semCaminho: 0, mapaTentativa: G.L.attempt };
        R.path = null; R.goal = null; R.blockedGoals = {}; R.stuck = { t: 0, x: G.p.x, y: G.p.y, acc: 0, total: 0, wig: 0 }; R.useT = 0; R.wpnT = 0; R.lastCheck = 0; R.doorWait = 0;
        if (R.god) G.p.god = true;
        ev('FASE', 'começou ' + G.L.def.id + ' — ' + G.L.def.name);
      }
      function finishLevelRec(status) {
        const G = R.lastG; const c = R.cur; if (!c) return;
        c.status = status; c.fim = now();
        if (G) { c.tempoJogo = G.levelTime.toFixed(1); c.derrubados = G.kills + '/' + G.totalKills; c.itens = G.itemsGot + '/' + G.totalItems; c.segredos = G.secretsGot + '/' + G.totalSecrets; c.saude = G.p.hp; }
        c.fpsMedio = c.fps.length ? Math.round(c.fps.reduce((a, b) => a + b, 0) / c.fps.length) : null; delete c.fps;
        R.levels.push(c); R.cur = null; ev('FASE', c.id + ' ' + status);
      }
      function sanity(G) {
        const p = G.p, L = G.L;
        if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.a)) err('ESTADO', 'posição do jogador inválida (NaN)');
        const ci = idx(L, Math.floor(p.x), Math.floor(p.y)); if (L.solid[ci]) err('COLISÃO', 'jogador dentro da parede em ' + Math.floor(p.x) + ',' + Math.floor(p.y));
        for (const a in p.ammo) if (p.ammo[a] < 0) err('ESTADO', 'munição negativa: ' + a);
        if (p.hp > 200 && !p.god) err('ESTADO', 'saúde acima de 200: ' + p.hp);
        for (const e of G.enemies) { if (!isFinite(e.x) || !isFinite(e.y)) { err('ESTADO', 'inimigo com posição inválida: ' + e.type); break; } if (e.state !== 'down' && L.solid[idx(L, Math.floor(e.x), Math.floor(e.y))]) { err('COLISÃO', 'inimigo dentro da parede: ' + e.type + ' em ' + Math.floor(e.x) + ',' + Math.floor(e.y)); break; } }
        for (const D of L.doors) if (!(D.open >= 0 && D.open <= 1)) { err('ESTADO', 'porta com abertura inválida'); break; }
        if (G.projs.length > 400) err('DESEMPENHO', 'projéteis demais: ' + G.projs.length);
      }
      function step(dt) {
        if (!R.on) return;
        const st = APP.state;
        R.menuT -= dt;
        if (st !== 'play') { release(); }
        if (st === 'title' && R.menuT <= 0) { press('Enter'); R.menuT = 0.4; return; }
        if (st === 'menu' && R.menuT <= 0) { const mm = typeof mainMenu === 'function' ? mainMenu() : ['NOVO JOGO']; APP.sel = Math.max(0, mm.indexOf('NOVO JOGO')); press('Enter'); R.menuT = 0.4; return; }
        if (st === 'episode' && R.menuT <= 0) { APP.sel = R.startEp; press('Enter'); R.menuT = 0.4; return; }
        if (st === 'skill' && R.menuT <= 0) { APP.sel = R.skill; press('Enter'); R.menuT = 0.4; return; }
        if (st === 'pause' && R.menuT <= 0) { APP.sel = 0; press('Enter'); R.menuT = 0.4; return; }
        if (st === 'options' || st === 'help' || st === 'rec') { if (R.menuT <= 0) { press('Escape'); R.menuT = 0.4; } return; }
        if (st === 'inter') { if (R.cur) finishLevelRec('concluída'); if (APP.t > 2.7 && R.menuT <= 0) { press('Enter'); R.menuT = 0.5; } return; }
        if (st === 'text') { if (APP.t > 1.8 && R.menuT <= 0) { if (APP.ep >= 2) { R.finished = true; } press('Enter'); R.menuT = 0.5; } return; }
        if (st !== 'play') return;
        const G = APP.G; if (!G) return;
        if (G !== R.lastG) { if (R.lastG && R.cur && R.lastG.n === G.n) { R.cur.mortes++; ev('MORTE', 'reiniciou ' + G.L.def.id); R.lastG = G; if (R.god) G.p.god = true; R.path = null; R.useT = 0; R.wpnT = 0; R.lastCheck = 0; } else { R.lastG = G; levelStart(G); } }
        if (R.finished) return;
        const p = G.p, L = G.L;
        if (p.dead) { release(); if (p.deadT > 1.4 && R.menuT <= 0) { press('Space'); R.menuT = 1; } return; }
        if (G.automap) G.automap = false;
        // checagens a cada 1s de jogo
        if (G.time - R.lastCheck > 1) { R.lastCheck = G.time; sanity(G); }
        // limite de tempo
        if (G.levelTime > 600) { err('TEMPO', L.def.id + ': mais de 10 minutos sem terminar — pulando'); R.cur.pulada = true; G.done = true; G.doneT = 0; return; }
        // combate
        const vis = visibleEnemies(G);
        pickWeapon(G, vis);
        release();
        let fighting = false;
        if (vis.length && vis[0].d < 11) {
          fighting = true; const e = vis[0].e; const aim = Math.atan2(e.y - p.y, e.x - p.x);
          const d = turnTo(G, aim, 0.18);
          if (d < 0.09) APP.fireM = true;
          const W = WEAPONS[p.weapon];
          if (W.melee && vis[0].d > 0.9) APP.keys.KeyW = true; // chegar perto para morder
          if ((W.proj === 'osso' || W.proj === 'uivo') && vis[0].d < 2.2) { APP.keys.KeyS = true; APP.fireM = false; }
          if (W.id === 'sanfona' && vis[0].d < 2.2) APP.fireM = false;
          APP.keys[(Math.floor(G.time * 0.7) % 2) ? 'KeyA' : 'KeyD'] = vis[0].d > 2;
          if (vis[0].d > 6) fighting = false; // longe: atira andando
        }
        R.dbg = { f: fighting, v: vis.length, d: vis.length ? +vis[0].d.toFixed(1) : null, e: vis.length ? vis[0].e.type + ':' + vis[0].e.state + ':' + vis[0].e.hp : '', x: +p.x.toFixed(1), y: +p.y.toFixed(1), w: p.weapon, am: JSON.stringify(p.ammo) };
        // navegação
        R.pathT -= dt;
        if (!R.path || R.pathT <= 0) {
          const b = chooseGoal(G); R.pathT = 0.6;
          if (!b) { R.path = null; if (++R.cur.semCaminho === 8) { err('MAPA', L.def.id + ': o robô não achou caminho para chave, saída ou chefe'); snap('sem caminho'); } if (R.cur.semCaminho > 40) { R.cur.pulada = true; ev('PULO', 'sem caminho, pulando a fase'); G.done = true; G.doneT = 0; } }
          else { R.path = b.path; if (!R.goal || R.goal.k !== b.g.k) { R.goal = b.g; ev('OBJETIVO', b.g.label); R.stuck.acc = 0; } R.cur.semCaminho = 0; }
        }
        if (!R.path || fighting) { stuckCheck(G, dt, false); return; }
        const W = L.w; const ci = idx(L, Math.floor(p.x), Math.floor(p.y));
        let k = R.path.indexOf(ci); if (k < 0) { R.pathT = 0; k = 0; }
        const nextI = R.path[Math.min(R.path.length - 1, k + 1)];
        const nx = (nextI % W) + 0.5, ny = Math.floor(nextI / W) + 0.5;
        // porta no caminho
        const di = L.door[nextI];
        if (di >= 0 && L.doors[di].open < 0.85) {
          const d = turnTo(G, Math.atan2(ny - p.y, nx - p.x), 0.2);
          R.doorWait += dt; if (R.doorWait > 8) { const D = L.doors[di]; err('PORTA', L.def.id + ': porta em ' + D.x + ',' + D.y + ' não abriu (chave ' + D.key + ', estado ' + D.state + ')'); R.doorWait = 0; R.blockedGoals[R.goal ? R.goal.k : '?'] = G.time + 15; R.path = null; }
          if (Math.hypot(nx - p.x, ny - p.y) < 1.6 && d < 0.35) { if (G.time > R.useT) { APP.edge.use = true; R.useT = G.time + 0.6; } }
          else APP.keys.KeyW = d < 0.5;
          stuckCheck(G, dt, false); return;
        }
        R.doorWait = 0;
        // chegou ao fim do caminho
        if (k >= R.path.length - 1) {
          if (R.goal && R.goal.exit) { const ex = L.exit; const d = turnTo(G, Math.atan2(ex.y + 0.5 - p.y, ex.x + 0.5 - p.x), 0.2); if (d < 0.25 && G.time > R.useT) { APP.edge.use = true; R.useT = G.time + 0.7; ev('SAÍDA', 'apertou o botão'); } }
          else { APP.keys.KeyW = true; R.pathT = 0; }
          stuckCheck(G, dt, true); return;
        }
        const look = R.path[Math.min(R.path.length - 1, k + 2)]; const lx = (look % W) + 0.5, ly = Math.floor(look / W) + 0.5;
        const tgtA = Math.atan2((ny * 0.6 + ly * 0.4) - p.y, (nx * 0.6 + lx * 0.4) - p.x);
        const d = turnTo(G, tgtA, 0.22);
        if (!fighting) { APP.keys.KeyW = d < 0.7; APP.keys.ShiftLeft = vis.length === 0; }
        // correção lateral para não raspar na quina
        const cx = (ci % W) + 0.5, cy = Math.floor(ci / W) + 0.5; const perp = (p.x - cx) * Math.sin(tgtA) - (p.y - cy) * Math.cos(tgtA);
        if (Math.abs(perp) > 0.18) APP.keys[perp > 0 ? 'KeyD' : 'KeyA'] = true;
        stuckCheck(G, dt, true);
      }
      function stuckCheck(G, dt, moving) {
        const S = R.stuck, p = G.p;
        if (S.wig > 0) { S.wig -= dt; release(); APP.keys.KeyS = true; APP.keys[S.side ? 'KeyA' : 'KeyD'] = true; return; }
        S.t += dt; if (S.t < 1.5) return;
        const moved = Math.hypot(p.x - S.x, p.y - S.y); S.t = 0; S.x = p.x; S.y = p.y;
        if (moved < 0.25 && moving) {
          S.acc += 1.5; S.total += 1.5; S.wig = 0.5; S.side = Math.random() < 0.5;
          if (S.acc >= 9) {
            R.cur.travadas++; err('TRAVOU', G.L.def.id + ': travado em ' + Math.floor(p.x) + ',' + Math.floor(p.y) + ' tentando "' + (R.goal ? R.goal.label : '?') + '"');
            if (R.goal) R.blockedGoals[R.goal.k] = G.time + 20; R.goal = null; R.path = null; S.acc = 0;
          }
          if (S.total > 90) { R.cur.pulada = true; ev('PULO', 'travou demais, pulando a fase'); snap('travou demais'); G.done = true; G.doneT = 0; S.total = 0; }
        } else S.acc = Math.max(0, S.acc - 1.5);
      }

      // ---------------- liga no loop do jogo ----------------
      const orig = frame;
      window.frame = function (dt) {
        const t = performance.now(); const fps = 1000 / Math.max(1, t - R.lastRaf); R.lastRaf = t;
        if (R.on && R.cur && APP.state === 'play') { R.fpsAcc += fps; if (++R.fpsN >= 60) { R.cur.fps.push(R.fpsAcc / R.fpsN); if (R.fpsAcc / R.fpsN < 25) err('DESEMPENHO', 'FPS baixo (' + Math.round(R.fpsAcc / R.fpsN) + ') em ' + R.cur.id); R.fpsAcc = 0; R.fpsN = 0; } }
        const n = R.on ? R.turbo : 1;
        for (let i = 0; i < n; i++) {
          try { step(dt); } catch (e) { err('ROBÔ', e.message, e.stack); }
          const t1 = performance.now(); orig(dt);
          if (APP.state !== 'play' && i > 0) break;
        }
        if (R.on && R.finished && APP.state === 'title') { R.on = false; release(); ev('FIM', 'campanha completa!'); render(); showReport(); }
      };

      // ---------------- relatório ----------------
      function report() {
        const errs = Object.values(R.errors);
        const done = R.levels.filter(l => l.status === 'concluída');
        const L = [];
        L.push('DOOG — RELATÓRIO DO ROBÔ TESTADOR');
        L.push('Data: ' + new Date().toLocaleString('pt-BR'));
        L.push('Navegador: ' + navigator.userAgent);
        L.push('Tela: ' + screen.width + 'x' + screen.height + ' · janela ' + innerWidth + 'x' + innerHeight + ' · página: ' + location.href);
        L.push('Config: dificuldade ' + (SKILLS[R.skill] && SKILLS[R.skill].name) + ' · turbo x' + R.turbo + ' · invencível ' + (R.god ? 'sim' : 'não') + ' · começou no episódio ' + (R.startEp + 1));
        L.push('Tempo real: ' + now());
        L.push('');
        L.push('RESUMO: ' + done.length + ' fases concluídas · ' + R.levels.filter(l => l.pulada).length + ' puladas · ' + errs.length + ' tipos de erro · ' + R.levels.reduce((s, l) => s + l.mortes, 0) + ' mortes' + (R.finished ? ' · CAMPANHA COMPLETA' : ''));
        L.push('');
        L.push('POR FASE:');
        for (const l of R.levels.concat(R.cur ? [Object.assign({}, R.cur, { status: 'em andamento' })] : [])) L.push(`  ${l.id} ${l.nome} — ${l.status}${l.pulada ? ' (PULADA)' : ''} · tempo ${l.tempoJogo || '-'}s · derrubados ${l.derrubados || '-'} · itens ${l.itens || '-'} · segredos ${l.segredos || '-'} · mortes ${l.mortes} · travadas ${l.travadas} · fps ${l.fpsMedio || '-'}`);
        L.push('');
        L.push('ERROS (' + errs.length + '):');
        if (!errs.length) L.push('  nenhum 🎉');
        for (const e of errs) { L.push(`  [${e.tipo}] ${e.msg} — ${e.vezes}x, primeira vez em ${e.fase} aos ${e.primeira}`); if (e.stack) L.push('    ' + String(e.stack).split('\n').slice(0, 6).join('\n    ')); }
        L.push('');
        L.push('EVENTOS (últimos 150):');
        for (const x of R.log.slice(-150)) L.push(`  ${x.t} ${x.fase} ${x.tipo}: ${x.msg}`);
        if (R.shots.length) { L.push(''); L.push('CAPTURAS (imagens em base64):'); for (const s of R.shots) L.push(`  ${s.t} ${s.motivo}\n  ${s.img}`); }
        return L.join('\n');
      }
      function download() {
        const blob = new Blob([report()], { type: 'text/plain;charset=utf-8' }); const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'doog-relatorio-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.txt'; document.body.appendChild(a); a.click(); a.remove();
      }
      function showReport() { box.querySelector('#rr').value = report(); box.querySelector('#rrw').style.display = 'block'; }

      // ---------------- painel ----------------
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;top:8px;right:8px;z-index:99999;width:260px;background:#2a1a0e;color:#f0e2c4;font:12px/1.4 monospace;border:2px solid #c98a3c;border-radius:6px;padding:8px;box-shadow:0 4px 16px #000a';
      box.innerHTML = `<b style="color:#fad23c">🐕 DOOG Robô Testador</b>
        <div style="margin:6px 0">Dificuldade <select id="rsk">${SKILLS.map((s, i) => `<option value="${i}"${i === 2 ? ' selected' : ''}>${i + 1}. ${s.name}</option>`).join('')}</select></div>
        <div>Episódio inicial <select id="rep"><option value="0">1</option><option value="1">2</option><option value="2">3</option></select>
        Turbo <select id="rtu"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></div>
        <label style="display:block;margin:4px 0"><input type="checkbox" id="rgod" checked> invencível (testa o jogo todo sem morrer)</label>
        <button id="rgo">▶ Iniciar</button> <button id="rst">■ Parar</button> <button id="rdl">⬇ Relatório</button>
        <div id="rstat" style="margin-top:6px;white-space:pre-wrap;max-height:160px;overflow:auto;color:#e8d2a0"></div>
        <div id="rrw" style="display:none;margin-top:6px"><textarea id="rr" style="width:100%;height:120px;font:10px monospace"></textarea><button id="rcp">Copiar</button></div>
        <div style="margin-top:4px;color:#a08060;font-size:10px">Deixe esta aba aberta e visível enquanto o robô joga.</div>`;
      document.body.appendChild(box);
      box.querySelectorAll('button').forEach(b => b.style.cssText = 'background:#c98a3c;color:#1a0e06;border:0;border-radius:4px;padding:3px 7px;margin:2px 0;cursor:pointer;font:bold 11px monospace');
      box.querySelector('#rgo').onclick = () => {
        R.skill = +box.querySelector('#rsk').value; R.startEp = +box.querySelector('#rep').value; R.turbo = +box.querySelector('#rtu').value; R.god = box.querySelector('#rgod').checked;
        if (!R.realT0) R.realT0 = performance.now(); R.finished = false; R.on = true;
        try { SFX.init(); SFX.resume(); } catch (e) { }
        if (APP.state === 'play' && APP.G && !R.cur) { R.lastG = null; }
        if (APP.state !== 'play') { APP.G = null; go('title'); }
        ev('INÍCIO', 'robô ligado');
      };
      box.querySelector('#rst').onclick = () => { R.on = false; release(); ev('PARADO', 'robô parado'); showReport(); };
      box.querySelector('#rdl').onclick = () => { download(); showReport(); };
      box.querySelector('#rcp').onclick = () => { const t = box.querySelector('#rr'); t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } };
      box.querySelector('#rtu').onchange = e => { R.turbo = +e.target.value; };
      function render() {
        const s = box.querySelector('#rstat'); if (!s) return;
        const G = APP.G; const errs = Object.keys(R.errors).length;
        s.textContent = (R.on ? '● jogando' : '○ parado') + (R.cur ? ' · ' + R.cur.id + ' ' + R.cur.nome : '') + '\n' +
          (G ? `saúde ${G.p.hp} · derrubados ${G.kills}/${G.totalKills} · ${Math.floor(G.levelTime)}s\n` : '') +
          `fases ok: ${R.levels.filter(l => l.status === 'concluída').length}/12 · erros: ${errs}\n` +
          (R.goal ? 'objetivo: ' + R.goal.label + '\n' : '') +
          R.log.slice(-5).map(x => x.t + ' ' + x.tipo + ': ' + x.msg).join('\n');
      }
      setInterval(render, 500);
      render();
    }
  };
  // roda no contexto da página (acesso às variáveis do jogo)
  const s = document.createElement('script'); s.textContent = '(' + main.toString() + ')();'; (document.head || document.documentElement).appendChild(s); s.remove();
})();
