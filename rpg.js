/* Four complete touch-optimized RPGs for TamaGT-Rex Android V2.1.0:
 * 1) rpg          - Crónicas de Sauria (Pokemon + Final Fantasy)
 * 2) rpg_zelda    - La Leyenda de Sauria (Zelda Top-Down Action)
 * 3) rpg_undertale- SAURIA-TALE (Undertale ACT/SPARE + Heart Dodge)
 * 4) rpg_tactics  - T-Rex Emblem (Fire Emblem + Chrono + Souls)
 */
window.TamagRPG = (function () {
  let cleanupFn = null;

  function stopActive() {
    if (cleanupFn) {
      try { cleanupFn(); } catch (_) {}
      cleanupFn = null;
    }
  }

  function elemMult(atkE, defE, W) {
    const list = (W && W[defE]) || [];
    if (list.includes(atkE)) return 1.5;
    if (atkE !== 'fisico' && defE === atkE) return 0.75;
    return 1.0;
  }

  function launch(kind, S, D, app, container, onSave) {
    stopActive();
    const RD = window.TAMAG_RPG_DATA;
    const PA = window.PixelArt;
    const snd = (s) => app.snd(s);
    const earn = (coins, xp) => {
      if (coins > 0) S.monedas += coins;
      if (xp > 0) app.addXp(xp);
      onSave();
    };
    const spend = (coins) => {
      if (S.monedas < coins) return false;
      S.monedas -= coins;
      onSave();
      return true;
    };

    // =========================================================================
    // RPG 1: CRÓNICAS DE SAURIA (Pokemon + Final Fantasy)
    // =========================================================================
    if (kind === 'rpg') {
      const makeFighter = (spId, lv, customName, batk, bdef, bhp) => {
        const sp = RD.SPECIES[spId];
        const sc = 1 + 0.14 * (lv - 1);
        const mhp = Math.round(sp.hp * sc) + (bhp || 0);
        const mmp = Math.round(sp.mp * (1 + 0.08 * (lv - 1)));
        return {
          id: spId, name: customName || sp.name, elem: sp.elem, lv, xp: 0, next_xp: 45 * lv,
          hp: mhp, max_hp: mhp, mp: mmp, max_mp: mmp,
          atk: Math.round(sp.atk * sc) + (batk || 0),
          def: Math.round(sp.def * sc) + (bdef || 0),
          spd: Math.round(sp.spd * (1 + 0.05 * (lv - 1))),
          skills: sp.skills.slice(), sprite: sp.sprite, catch_rate: sp.catch_rate
        };
      };
      if (!S.rpg || !Array.isArray(S.rpg.party) || !S.rpg.party.length) {
        S.rpg = {
          zone: 'aldea', px: 3, py: 2, chapter: 1, seen: [],
          party: [makeFighter('trex_hero', 1, S.alias || 'Tamagtrex', 2, 2, 10)],
          reserve: [],
          bag: { pocion_hp: 4, mega_pocion: 0, eter_pm: 2, revivir_fosil: 1, galleta_doma: 5, ambar_vinculo: 1 },
          bosses_defeated: [], chests_opened: [], dinodex: ['trex_hero'], coins_earned: 0, xp_earned: 0
        };
        onSave();
      }
      const R = S.rpg;
      let mode = 'map', sub = null, battle = null, dlg = [], dlgCb = null;
      const chap = R.chapter || 1;
      if (!R.seen.includes(chap) && RD.CHAPTER_INTROS[String(chap)]) {
        R.seen.push(chap);
        const [ct, cb] = RD.CHAPTER_INTROS[String(chap)];
        dlg = [`📖 ${ct}`, cb]; mode = 'dialog';
      }

      const draw = () => {
        const z = RD.ZONES[R.zone] || RD.ZONES.aldea;
        const hero = R.party[0];
        let bodyHtml = '';
        if (mode === 'map' || mode === 'dialog') {
          bodyHtml = `<canvas id="rpg-cv" width="480" height="330" class="rpg-canvas"></canvas>`;
        } else if (mode === 'battle') {
          bodyHtml = `<canvas id="rpg-cv" width="480" height="250" class="rpg-canvas"></canvas>`;
        }

        let ctrlHtml = '';
        if (mode === 'dialog') {
          ctrlHtml = `<div class="card"><div class="card-line">${dlg[0] || ''}</div><div class="btn-row"><button class="btn" id="r-dlg-next">Continuar ▶</button></div></div>`;
        } else if (mode === 'shop') {
          ctrlHtml = `<div class="card"><div class="card-title">🛒 Mercader de Sauria (🪙 ${S.monedas})</div>
            ${Object.entries(RD.RPG_ITEMS).map(([iid, it]) => `<div class="card-line" style="display:flex;justify-content:space-between;align-items:center"><span>${it[0]} (${R.bag[iid]||0}) — ${it[4]}</span><button class="btn" data-buy="${iid}" ${S.monedas>=it[1]?'':'disabled'}>${it[1]}🪙</button></div>`).join('')}
            <div class="btn-row"><button class="btn sec" id="r-back-map">⬅ Volver</button></div></div>`;
        } else if (mode === 'party') {
          ctrlHtml = `<div class="card"><div class="card-title">👥 Equipo (${R.party.length}/3) & Reserva (${R.reserve.length})</div>
            ${R.party.map((f,i)=>`<div class="card-line"><b>${f.name}</b> Nv.${f.lv} · HP ${f.hp}/${f.max_hp} · PM ${f.mp}/${f.max_mp} ${f.hp<f.max_hp&&(R.bag.pocion_hp||0)>0?`<button class="btn sec" style="padding:2px 7px" data-heal="${i}">🧪Curar</button>`:''} ${i>0&&R.reserve.length?`<button class="btn gold" style="padding:2px 7px" data-swap="${i}">🔄</button>`:''}</div>`).join('')}
            <div class="btn-row">${R.reserve.length && R.party.length<3 ? `<button class="btn gold" id="r-add-res">➕ Añadir ${R.reserve[0].name}</button>`:''}<button class="btn sec" id="r-back-map">⬅ Volver</button></div></div>`;
        } else if (mode === 'dex') {
          ctrlHtml = `<div class="card"><div class="card-title">🦕 Dinodex (${R.dinodex.length}/${Object.keys(RD.SPECIES).length})</div>
            ${Object.entries(RD.SPECIES).map(([sid, sp])=>`<div class="card-line ${R.dinodex.includes(sid)?'acc':'dim'}">${R.dinodex.includes(sid)?`${PA.imgTag('rpg:'+sp.sprite,{px:20})} <b>${sp.name}</b> — ${sp.bio}`:'❓ Especie desconocida (explora hierba alta ,,)'}</div>`).join('')}
            <div class="btn-row"><button class="btn sec" id="r-back-map">⬅ Volver</button></div></div>`;
        } else if (mode === 'battle') {
          const act = R.party[battle.actor] || R.party[0];
          ctrlHtml = `<div class="note">${battle.log}</div>`;
          if (sub === 'skills') {
            ctrlHtml += `<div class="btn-row">${act.skills.map(sid => {
              const sk = RD.SKILLS[sid];
              return `<button class="btn ${act.mp>=sk[2]?'':'sec'}" data-sk="${sid}">${sk[0]} (${sk[2]}PM)</button>`;
            }).join('')}<button class="btn red" id="r-b-back">⬅</button></div>`;
          } else if (sub === 'bag') {
            ctrlHtml += `<div class="btn-row">${Object.entries(RD.RPG_ITEMS).filter(([iid])=>(R.bag[iid]||0)>0).map(([iid,it])=>`<button class="btn gold" data-it="${iid}">${it[0]} (x${R.bag[iid]})</button>`).join('')}<button class="btn red" id="r-b-back">⬅</button></div>`;
          } else {
            ctrlHtml += `<div class="card-line gold">Turno de <b>${act.name}</b> · HP ${act.hp}/${act.max_hp} · PM ${act.mp}/${act.max_mp}</div>
              <div class="btn-row">
                <button class="btn" id="r-b-atk">⚔ Atacar</button>
                <button class="btn gold" id="r-b-sk">✨ Técnicas</button>
                <button class="btn sec" id="r-b-bag">🎒 Mochila / Doma</button>
                <button class="btn red" id="r-b-flee">🏃 Huir</button>
              </div>`;
          }
        } else {
          const [bid] = z.boss;
          const bdone = R.bosses_defeated.includes(bid);
          ctrlHtml = `<div class="rpg-controls">
            <div class="dpad"><div></div><button data-mv="0,-1">⬆</button><div></div><button data-mv="-1,0">⬅</button><button data-mv="0,1">⬇</button><button data-mv="1,0">➡</button></div>
            <div class="btn-row" style="flex:1">
              <button class="btn gold" id="r-act">✋ Hablar / Abrir</button>
              <button class="btn" id="r-party">👥 Equipo</button>
              <button class="btn sec" id="r-dex">🦕 Dinodex</button>
              <div class="card-line ${bdone?'acc':'gold'}" style="width:100%">${bdone?'✅ Jefe vencido — ¡cruza 🌀!':`🎯 Jefe: ${RD.ENEMIES[bid].name}`}</div>
            </div></div>`;
        }

        container.innerHTML = `<div class="note" style="margin-bottom:6px">🗺 <b>${z.name}</b> · 🦖 ${hero.name} Nv.${hero.lv} · 🪙 ${S.monedas}</div>${bodyHtml}${ctrlHtml}`;

        const cv = document.getElementById('rpg-cv');
        if (cv) {
          const ctx = cv.getContext('2d');
          if (mode === 'map' || mode === 'dialog') {
            const T = 30;
            ctx.fillStyle = z.bg; ctx.fillRect(0, 0, cv.width, cv.height);
            for (let y = 0; y < 11; y++) for (let x = 0; x < 16; x++) {
              const ch = z.grid[y][x];
              ctx.fillStyle = ch === '#' ? z.wall : (ch === '~' ? '#1c4f6b' : (ch === ',' ? '#204d29' : z.floor));
              ctx.fillRect(x * T + 1, y * T + 1, T - 2, T - 2);
              ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              if (ch === ',') { ctx.fillStyle = '#4cff7a'; ctx.fillText('🌿', x*T+15, y*T+15); }
              else if (ch === 'H') ctx.fillText('🏨', x*T+15, y*T+15);
              else if (ch === 'S') ctx.fillText('🛒', x*T+15, y*T+15);
              else if (ch === 'C') ctx.fillText(R.chests_opened.includes(`${R.zone}:${x},${y}`)?'📭':'🎁', x*T+15, y*T+15);
              else if (ch === 'N') PA.drawSpriteCanvas(ctx, 'trice', x*T+15, y*T+15, 2, false);
              else if (ch === 'B' && !R.bosses_defeated.includes(z.boss[0])) PA.drawSpriteCanvas(ctx, RD.ENEMIES[z.boss[0]].sprite, x*T+15, y*T+15, 2.2, true);
              else if (ch === 'P' || ch === 'Q') ctx.fillText('🌀', x*T+15, y*T+15);
            }
            PA.drawSpriteCanvas(ctx, 'trex', R.px * T + 15, R.py * T + 15, 2.3, false);
          } else if (mode === 'battle' && battle) {
            ctx.fillStyle = z.bg; ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.fillStyle = z.floor; ctx.fillRect(0, 175, cv.width, 75);
            R.party.forEach((f, i) => {
              const ax = 85 + (i % 2) * 35, ay = 82 + i * 52;
              if (f.hp > 0) PA.drawSpriteCanvas(ctx, f.sprite, ax, ay, 3.2, false);
              ctx.fillStyle = '#e4f7e7'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
              ctx.fillText(`${f.name} ${f.hp}/${f.max_hp}`, ax, ay + 25);
            });
            battle.foes.forEach((e, i) => {
              if (e.hp <= 0) return;
              const ex = 360 - (i % 2) * 35, ey = 95 + i * 60;
              PA.drawSpriteCanvas(ctx, e.sprite, ex, ey, e.boss ? 4.2 : 3.4, true);
              ctx.fillStyle = '#ffd24c'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
              ctx.fillText(`${e.name} ${e.hp}/${e.max_hp}`, ex, ey + 28);
            });
          }
        }

        const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
        bind('r-dlg-next', () => {
          dlg.shift();
          if (!dlg.length) { mode = battle ? 'battle' : 'map'; const cb = dlgCb; dlgCb = null; if (cb) { cb(); return; } }
          draw();
        });
        bind('r-back-map', () => { mode = 'map'; draw(); });
        bind('r-party', () => { mode = 'party'; draw(); });
        bind('r-dex', () => { mode = 'dex'; draw(); });
        bind('r-act', interact);
        bind('r-b-back', () => { sub = null; draw(); });
        bind('r-b-atk', () => doSkill(R.party[battle.actor].skills[0] || 'mordisco'));
        bind('r-b-sk', () => { sub = 'skills'; draw(); });
        bind('r-b-bag', () => { sub = 'bag'; draw(); });
        bind('r-b-flee', () => {
          if (battle.boss_id) { battle.log = '🚫 ¡No puedes huir de un Jefe de Capítulo!'; draw(); return; }
          battle = null; mode = 'map'; draw();
        });
        container.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
          const [dx, dy] = b.dataset.mv.split(',').map(Number); move(dx, dy);
        });
        container.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
          const iid = b.dataset.buy, it = RD.RPG_ITEMS[iid];
          if (spend(it[1])) { R.bag[iid] = (R.bag[iid]||0)+1; snd('moneda'); draw(); }
        });
        container.querySelectorAll('[data-heal]').forEach(b => b.onclick = () => {
          const f = R.party[+b.dataset.heal];
          if ((R.bag.pocion_hp||0)>0) { R.bag.pocion_hp--; f.hp = Math.min(f.max_hp, f.hp + 65); snd('pop'); onSave(); draw(); }
        });
        container.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => {
          const idx = +b.dataset.swap, tmp = R.party[idx];
          R.party[idx] = R.reserve.shift(); R.reserve.push(tmp); onSave(); draw();
        });
        bind('r-add-res', () => { if (R.reserve.length && R.party.length < 3) { R.party.push(R.reserve.shift()); onSave(); draw(); } });
        container.querySelectorAll('[data-sk]').forEach(b => b.onclick = () => doSkill(b.dataset.sk));
        container.querySelectorAll('[data-it]').forEach(b => b.onclick = () => doItem(b.dataset.it));
      };

      const startBattle = (foes, bossId) => {
        battle = { foes, boss_id: bossId, actor: 0, atkBuff: 1, defBuff: 1, log: foes[0].taunt || '¡Combate jurásico!', ended: false };
        battle.actor = Math.max(0, R.party.findIndex(f => f.hp > 0));
        sub = null; mode = 'battle'; draw();
      };
      const triggerBoss = (bid) => {
        const t = RD.ENEMIES[bid];
        const foe = { id: bid, name: t.name, elem: t.elem, lv: t.lv, hp: t.hp, max_hp: t.hp, atk: t.atk, def: t.def, skills: t.skills, xp: t.xp, coins: t.coins, sprite: t.sprite, boss: true, wild: false, taunt: t.taunt };
        dlg = [`⚠️ ${foe.name}`, foe.taunt]; dlgCb = () => startBattle([foe], bid); mode = 'dialog'; draw();
      };
      const move = (dx, dy) => {
        const z = RD.ZONES[R.zone];
        const nx = R.px + dx, ny = R.py + dy;
        if (ny < 0 || ny >= 11 || nx < 0 || nx >= 16) return;
        const ch = z.grid[ny][nx];
        if (ch === '#' || ch === '~') return;
        if (ch === 'N') { const n = z.npcs[`${nx},${ny}`]; if (n) { dlg = [`💬 ${n[0]}`, ...n[1]]; mode = 'dialog'; draw(); } return; }
        if (ch === 'H') { R.party.forEach(f => { f.hp = f.max_hp; f.mp = f.max_mp; }); snd('reto'); dlg = ['🏨 Posada Jurásica: «¡Energía restaurada al 100%!»']; mode = 'dialog'; onSave(); draw(); return; }
        if (ch === 'S') { mode = 'shop'; draw(); return; }
        if (ch === 'C') { openChest(nx, ny); return; }
        if (ch === 'B' && !R.bosses_defeated.includes(z.boss[0])) { triggerBoss(z.boss[0]); return; }
        R.px = nx; R.py = ny;
        if (ch === 'P' || ch === 'Q') {
          const [tz, sx, sy] = z.portals[ch];
          if (ch === 'Q' && !R.bosses_defeated.includes(z.boss[0])) {
            dlg = ['🔒 Derrota primero al Jefe de esta zona antes de cruzar el portal 🌀.']; mode = 'dialog'; draw(); return;
          }
          R.zone = tz; R.px = sx; R.py = sy; R.chapter = Math.max(R.chapter, RD.ZONES[tz].chapter);
          if (!R.seen.includes(R.chapter) && RD.CHAPTER_INTROS[String(R.chapter)]) {
            R.seen.push(R.chapter); const [ct, cb] = RD.CHAPTER_INTROS[String(R.chapter)];
            dlg = [`📖 ${ct}`, cb]; mode = 'dialog';
          }
          onSave(); draw(); return;
        }
        if (ch === ',' && Math.random() < 0.25) {
          if (Math.random() < 0.65) {
            const sid = z.wild[Math.floor(Math.random() * z.wild.length)];
            const lv = Math.max(1, R.party[0].lv + Math.floor(Math.random() * 3) - 1);
            const f = makeFighter(sid, lv);
            if (!R.dinodex.includes(sid)) R.dinodex.push(sid);
            startBattle([{ id: sid, name: `${f.name} Salvaje`, elem: f.elem, lv, hp: f.max_hp, max_hp: f.max_hp, atk: f.atk, def: f.def, skills: f.skills, xp: 20 + lv*8, coins: 18 + lv*5, sprite: f.sprite, boss: false, wild: true, catch_rate: f.catch_rate, taunt: `¡Un ${f.name} salvaje bloquea la ruta!` }], null);
          } else {
            const eid = z.enemies[Math.floor(Math.random() * z.enemies.length)], t = RD.ENEMIES[eid];
            startBattle([{ id: eid, name: t.name, elem: t.elem, lv: t.lv, hp: t.hp, max_hp: t.hp, atk: t.atk, def: t.def, skills: t.skills, xp: t.xp, coins: t.coins, sprite: t.sprite, boss: false, wild: false, taunt: t.taunt }], null);
          }
          return;
        }
        draw();
      };
      const openChest = (cx, cy) => {
        const key = `${R.zone}:${cx},${cy}`;
        if (R.chests_opened.includes(key)) { dlg = ['📭 Este tesoro jurásico ya fue recogido.']; mode = 'dialog'; draw(); return; }
        const ch = RD.ZONES[R.zone].chests[`${cx},${cy}`];
        if (ch) { R.chests_opened.push(key); R.bag[ch[1]] = (R.bag[ch[1]]||0)+ch[2]; snd('moneda'); onSave(); dlg = [`🎁 ${ch[3]}`]; mode = 'dialog'; draw(); }
      };
      const interact = () => {
        const z = RD.ZONES[R.zone];
        for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
          const nx = R.px + dx, ny = R.py + dy;
          if (nx>=0&&nx<16&&ny>=0&&ny<11) {
            const ch = z.grid[ny][nx];
            if (ch === 'N' || ch === 'H' || ch === 'S' || ch === 'C' || (ch === 'B' && !R.bosses_defeated.includes(z.boss[0]))) { move(dx, dy); return; }
          }
        }
        dlg = ['Acércate a 🏨, 🛒, 🎁, un NPC o al Jefe para interactuar.']; mode = 'dialog'; draw();
      };
      const afterAction = () => {
        if (!battle.foes.some(e => e.hp > 0)) { winBattle(false); return; }
        let nxt = -1;
        for (let i = battle.actor + 1; i < R.party.length; i++) if (R.party[i].hp > 0) { nxt = i; break; }
        if (nxt >= 0) { battle.actor = nxt; draw(); return; }
        // Enemy turn
        for (const e of battle.foes.filter(x => x.hp > 0)) {
          const aliveA = R.party.filter(f => f.hp > 0);
          if (!aliveA.length) break;
          const sid = e.skills[Math.floor(Math.random() * e.skills.length)], sk = RD.SKILLS[sid];
          if (sk[4] === 'all_enemies') {
            aliveA.forEach(a => { a.hp = Math.max(0, a.hp - Math.max(4, Math.round(e.atk * sk[3] * battle.defBuff - a.def * 0.45))); });
            battle.log += ` · 💥 ${e.name} usa ${sk[0]}`;
          } else {
            const tg = aliveA[Math.floor(Math.random() * aliveA.length)];
            const d = Math.max(5, Math.round(e.atk * sk[3] * elemMult(sk[1], tg.elem, RD.WEAKNESSES) * battle.defBuff - tg.def * 0.48));
            tg.hp = Math.max(0, tg.hp - d);
            battle.log += ` · 💢 ${e.name} −${d} HP a ${tg.name}`;
          }
        }
        if (!R.party.some(f => f.hp > 0)) {
          battle = null; R.party.forEach(f => { f.hp = f.max_hp; f.mp = f.max_mp; });
          R.px = 3; R.py = 2; dlg = ['💫 Tu grupo cayó... Despiertas sano en la Posada.']; mode = 'dialog'; onSave(); draw(); return;
        }
        battle.actor = R.party.findIndex(f => f.hp > 0);
        draw();
      };
      const winBattle = (caught) => {
        const totXp = battle.foes.reduce((s, e) => s + e.xp, 0), totC = battle.foes.reduce((s, e) => s + e.coins, 0);
        const bid = battle.boss_id, msgs = [`🏆 ¡Victoria! +${totC}🪙 y +${totXp} XP.${caught ? ' (+Reclutamiento)' : ''}`];
        R.party.forEach(f => {
          f.xp += totXp;
          while (f.xp >= f.next_xp) {
            f.xp -= f.next_xp; f.lv++; f.next_xp = 45 * f.lv;
            f.max_hp += 16; f.max_mp += 5; f.atk += 4; f.def += 3; f.spd += 2;
            f.hp = f.max_hp; f.mp = f.max_mp; msgs.push(`⬆ ¡${f.name} sube al Nv.${f.lv}!`);
          }
        });
        R.coins_earned += totC; R.xp_earned += Math.floor(totXp / 2);
        earn(totC, Math.max(5, Math.floor(totXp / 2))); snd('reto');
        if (bid && !R.bosses_defeated.includes(bid)) {
          R.bosses_defeated.push(bid);
          msgs.push(bid === 'boss_omega' ? '🌌 ¡HAS DESTRUIDO A O.M.E.G.A.! ¡Sauria está a salvo!' : '🌀 ¡Portal al siguiente capítulo desbloqueado!');
        }
        battle = null; dlg = msgs; mode = 'dialog'; onSave(); draw();
      };
      const doSkill = (sid) => {
        const act = R.party[battle.actor], [sname, selem, mpc, pwr, tkind] = RD.SKILLS[sid];
        if (act.mp < mpc) { battle.log = `❌ Sin PM suficientes para ${sname}.`; draw(); return; }
        act.mp -= mpc; if (mpc === 0) act.mp = Math.min(act.max_mp, act.mp + 3);
        if (tkind === 'buff_atk') { battle.atkBuff = Math.min(1.8, battle.atkBuff + 0.35); battle.log = `📣 Ataque grupal +35%!`; }
        else if (tkind === 'buff_def') { battle.defBuff = Math.max(0.55, battle.defBuff - 0.25); battle.log = `🛡 Defensa grupal aumentada!`; }
        else if (tkind === 'heal_one') { const w = R.party.filter(f=>f.hp>0).sort((a,b)=>a.hp/a.max_hp - b.hp/b.max_hp)[0]; const h = pwr + act.lv*4; w.hp = Math.min(w.max_hp, w.hp+h); battle.log = `💚 ${w.name} +${h} HP`; }
        else if (tkind === 'heal_all') { const h = pwr + act.lv*3; R.party.filter(f=>f.hp>0).forEach(f=>f.hp=Math.min(f.max_hp, f.hp+h)); battle.log = `💚 Todo el grupo +${h} HP`; }
        else if (tkind === 'all_enemies') { battle.foes.filter(e=>e.hp>0).forEach(e=>{ const d=Math.max(6, Math.round(act.atk*battle.atkBuff*pwr*elemMult(selem,e.elem,RD.WEAKNESSES)-e.def*0.4)); e.hp=Math.max(0,e.hp-d); }); battle.log=`⚡ ${sname} golpeó a todos!`; }
        else { const tg = battle.foes.find(e=>e.hp>0); const m = elemMult(selem, tg.elem, RD.WEAKNESSES); const d = Math.max(7, Math.round(act.atk*battle.atkBuff*pwr*m - tg.def*0.42 + Math.random()*5)); tg.hp = Math.max(0, tg.hp-d); battle.log = `⚔ ${sname} −${d} HP a ${tg.name}${m>1.1?' ¡MUY EFICAZ!':''}`; }
        snd('pop'); sub = null; afterAction();
      };
      const doItem = (iid) => {
        if ((R.bag[iid]||0) <= 0) return;
        const [iname, , itk, val] = RD.RPG_ITEMS[iid];
        if (itk === 'catch') {
          const w = battle.foes.find(e => e.hp > 0 && e.wild);
          if (!w) { battle.log = '❌ Solo puedes reclutar dinos salvajes.'; draw(); return; }
          R.bag[iid]--;
          const pct = Math.min(0.95, Math.max(0.15, (w.catch_rate || 0.4) * (1.35 - 0.8 * (w.hp / Math.max(1, w.max_hp))) + val));
          if (Math.random() < pct) {
            const rec = makeFighter(w.id, w.lv);
            if (R.party.length < 3) R.party.push(rec); else R.reserve.push(rec);
            if (!R.dinodex.includes(w.id)) R.dinodex.push(w.id);
            winBattle(true); return;
          }
          battle.log = `💨 Lanzaste ${iname} (${Math.round(pct*100)}%)... ¡casi! Debilítalo más.`;
        } else if (itk === 'heal_hp') {
          R.bag[iid]--; const w = R.party.filter(f=>f.hp>0).sort((a,b)=>a.hp/a.max_hp-b.hp/b.max_hp)[0];
          w.hp = Math.min(w.max_hp, w.hp + val); battle.log = `🧪 ${w.name} +${val} HP.`;
        } else if (itk === 'heal_mp') {
          R.bag[iid]--; const a = R.party[battle.actor]; a.mp = Math.min(a.max_mp, a.mp + val); battle.log = `💧 ${a.name} +${val} PM.`;
        } else if (itk === 'revive') {
          const f = R.party.find(x => x.hp <= 0); if (!f) { battle.log = 'Nadie está caído.'; draw(); return; }
          R.bag[iid]--; f.hp = Math.min(f.max_hp, val); battle.log = `🦴 ¡${f.name} revive!`;
        }
        sub = null; afterAction();
      };
      draw();
      return;
    }

    // =========================================================================
    // RPG 2: LA LEYENDA DE SAURIA (Zelda Top-Down Action)
    // =========================================================================
    if (kind === 'rpg_zelda') {
      if (!S.rpg_zelda || !S.rpg_zelda.zone) {
        S.rpg_zelda = { zone: 'pradera', px: 2, py: 5, dir: 'r', hearts: 6, max_hearts: 6, bombs: 2, arrows: 5, keys: 0, has_bow: false, has_ocarina: false, chests: [], walls: [], doors: [], jars: [], ganon_hp: 24, ganon_defeated: false };
      }
      const Z = S.rpg_zelda;
      let enemies = [], dlg = ['🗡🌌 LA LEYENDA DE SAURIA', 'Vence a Ganon-Bot rompiendo muros X con Bombas (💣), recogiendo la Llave Dorada y tocando la Ocarina Jurásica.'], msg = 'Explora y usa Espada / Arco / Bomba.';
      const loadZ = () => {
        const zd = RD.ZELDA_ZONES[Z.zone];
        enemies = zd.enemies.map(([sp, x, y, hp], i) => ({ id: i, sp, x, y, hp, mhp: hp, boss: false }));
        if (Z.zone === 'castillo' && !Z.ganon_defeated) enemies.push({ id: 99, sp: 'ganonbot', x: 11, y: 5, hp: Z.ganon_hp || 24, mhp: 24, boss: true });
      };
      loadZ();
      const tileAt = (x, y) => {
        if (y<0||y>=11||x<0||x>=16) return '#';
        const ch = RD.ZELDA_ZONES[Z.zone].grid[y][x], k = `${Z.zone}:${x},${y}`;
        if ((ch==='X'&&Z.walls.includes(k)) || (ch==='L'&&Z.doors.includes(k)) || (ch==='J'&&Z.jars.includes(k)) || ch==='B') return '.';
        return ch;
      };
      const tickId = setInterval(() => {
        if (dlg.length) return;
        enemies.forEach(e => {
          if (e.hp <= 0 || Math.random() > 0.55) return;
          const [dx, dy] = [[1,0],[-1,0],[0,1],[0,-1]][Math.floor(Math.random()*4)];
          const nx = e.x + dx, ny = e.y + dy;
          if (tileAt(nx, ny) === '.') {
            if (nx === Z.px && ny === Z.py) { Z.hearts--; snd('nota1'); if (Z.hearts<=0) { Z.hearts=Z.max_hearts; Z.px=2; Z.py=5; msg='💫 El Hada te devuelve sano.'; } }
            else { e.x = nx; e.y = ny; }
          }
        });
        draw();
      }, 800);
      cleanupFn = () => clearInterval(tickId);

      const draw = () => {
        const zd = RD.ZELDA_ZONES[Z.zone], T = 30;
        const hStr = '♥'.repeat(Math.floor(Z.hearts/2)) + (Z.hearts%2?'❥':'') + '♡'.repeat(Math.max(0, Math.floor((Z.max_hearts-Z.hearts)/2)));
        container.innerHTML = `<div class="note" style="margin-bottom:6px">🗺 <b>${zd.name}</b> · ${hStr} · 💣${Z.bombs} · 🏹${Z.arrows} · 🔑${Z.keys}</div>
          <canvas id="zel-cv" width="480" height="330" class="rpg-canvas"></canvas>
          ${dlg.length ? `<div class="card"><div class="card-line">${dlg[0]}</div><div class="btn-row"><button class="btn" id="z-ok">Continuar ▶</button></div></div>`
          : `<div class="card-line gold" style="margin:4px 0">${msg}</div><div class="rpg-controls">
            <div class="dpad"><div></div><button data-mv="0,-1">⬆</button><div></div><button data-mv="-1,0">⬅</button><button data-mv="0,1">⬇</button><button data-mv="1,0">➡</button></div>
            <div class="btn-row" style="flex:1">
              <button class="btn" id="z-sw">⚔ Espada</button>
              <button class="btn gold" id="z-bow" ${Z.arrows>0?'':'disabled'}>🏹 Arco (${Z.arrows})</button>
              <button class="btn sec" id="z-bomb" ${Z.bombs>0?'':'disabled'}>💣 Bomba (${Z.bombs})</button>
              ${Z.has_ocarina ? `<button class="btn sec" id="z-oc">🎶 Ocarina</button>`:''}
            </div></div>`}`;
        const cv = document.getElementById('zel-cv'), ctx = cv.getContext('2d');
        ctx.fillStyle = zd.bg; ctx.fillRect(0, 0, cv.width, cv.height);
        for (let y=0;y<11;y++) for (let x=0;x<16;x++) {
          const ch = tileAt(x,y);
          ctx.fillStyle = ch==='#'?zd.wall:(ch==='X'?'#594232':(ch==='~'?'#2d4a77':(ch==='L'?'#7c2d12':zd.floor)));
          ctx.fillRect(x*T+1, y*T+1, T-2, T-2);
          ctx.font='14px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
          if (ch==='J') PA.drawSpriteCanvas(ctx, 'jarron', x*T+15, y*T+15, 2, false);
          else if (ch==='H') ctx.fillText('🧚', x*T+15, y*T+15);
          else if (ch==='C') ctx.fillText(Z.chests.includes(`${Z.zone}:${x},${y}`)?'📭':'🎁', x*T+15, y*T+15);
          else if (ch==='L') ctx.fillText('🔒', x*T+15, y*T+15);
          else if (ch==='N') PA.drawSpriteCanvas(ctx, 'trice', x*T+15, y*T+15, 2, false);
          else if (ch==='P'||ch==='Q') ctx.fillText('🌀', x*T+15, y*T+15);
        }
        enemies.filter(e=>e.hp>0).forEach(e => {
          PA.drawSpriteCanvas(ctx, e.sp, e.x*T+15, e.y*T+15, e.boss?2.6:2, true);
          ctx.fillStyle='#ff4d4d'; ctx.fillRect(e.x*T+4, e.y*T+2, Math.max(2, Math.round(22*(e.hp/e.mhp))), 3);
        });
        PA.drawSpriteCanvas(ctx, 'trex', Z.px*T+15, Z.py*T+15, 2.3, Z.dir==='l');

        const b = (id, fn) => { const e = document.getElementById(id); if (e) e.onclick = fn; };
        b('z-ok', () => { dlg.shift(); draw(); });
        b('z-sw', sword); b('z-bow', bow); b('z-bomb', bomb); b('z-oc', () => { Z.hearts = Math.min(Z.max_hearts, Z.hearts+4); msg='🎶 ¡Ocarina curativa (+2 corazones)!'; snd('reto'); onSave(); draw(); });
        container.querySelectorAll('[data-mv]').forEach(bt => bt.onclick = () => { const [dx,dy]=bt.dataset.mv.split(',').map(Number); moveZ(dx,dy); });
      };
      const dmgE = (e, d) => {
        e.hp = Math.max(0, e.hp - d); if (e.boss) Z.ganon_hp = e.hp;
        if (e.hp <= 0) {
          const c = e.boss ? 450 : 25, xp = e.boss ? 320 : 20; earn(c, xp);
          if (e.boss) { Z.ganon_defeated = true; snd('reto'); dlg = ['🏆 ¡VICTORIA HYLIANA! Derrotaste a Ganon-Bot.', `+${c}🪙 y +${xp} XP. ¡Sauria a salvo!`]; }
          else { Z.arrows += 2; msg = `💥 Enemigo vencido (+${c}🪙, +2 flechas).`; }
        } else msg = `⚔ Golpe -${d} HP (quedan ${e.hp}).`;
      };
      const moveZ = (dx, dy) => {
        Z.dir = dx>0?'r':(dx<0?'l':(dy>0?'d':'u'));
        const nx = Z.px + dx, ny = Z.py + dy, ch = tileAt(nx, ny), zd = RD.ZELDA_ZONES[Z.zone];
        if (ch==='N') { const n=zd.npcs[`${nx},${ny}`]; if(n){ dlg=[`💬 ${n[0]}`,...n[1]]; draw(); } return; }
        if (ch==='C') {
          const k=`${Z.zone}:${nx},${ny}`; if(Z.chests.includes(k)){ msg='📭 Vacío.'; draw(); return; }
          const inf = zd.chests[`${nx},${ny}`]; Z.chests.push(k);
          if(inf[0]==='item') Z.bombs+=inf[1]; else if(inf[0]==='heart'){ Z.max_hearts+=inf[1]; Z.hearts=Z.max_hearts; }
          else if(inf[0]==='key') Z.keys+=inf[1]; else if(inf[0]==='bow'){ Z.has_bow=true; Z.arrows+=inf[1]; } else if(inf[0]==='ocarina') Z.has_ocarina=true;
          snd('reto'); onSave(); dlg=[`🎁 ${inf[2]}`]; draw(); return;
        }
        if (ch==='L') {
          if (Z.keys>0) { Z.keys--; Z.doors.push(`${Z.zone}:${nx},${ny}`); snd('reto'); msg='🔓 ¡Puerta abierta!'; }
          else { msg='🔒 Necesitas la Llave Dorada.'; draw(); return; }
        }
        if (ch==='H') { Z.hearts=Z.max_hearts; snd('reto'); msg='🧚 Corazones restaurados!'; draw(); return; }
        if (['#','X','~','J'].includes(ch)) { draw(); return; }
        if (enemies.some(e=>e.hp>0&&e.x===nx&&e.y===ny)) { Z.hearts--; if(Z.hearts<=0){ Z.hearts=Z.max_hearts; Z.px=2; Z.py=5; } draw(); return; }
        Z.px = nx; Z.py = ny;
        if (ch==='P'||ch==='Q') { const [tz,sx,sy]=zd.portals[ch]; Z.zone=tz; Z.px=sx; Z.py=sy; loadZ(); msg=`🌀 Entraste en ${RD.ZELDA_ZONES[tz].name}`; }
        onSave(); draw();
      };
      const delta = () => ({r:[1,0],l:[-1,0],u:[0,-1],d:[0,1]}[Z.dir]);
      const sword = () => {
        const [dx,dy]=delta(), tx=Z.px+dx, ty=Z.py+dy; snd('mordisco');
        if (tileAt(tx,ty)==='J') { Z.jars.push(`${Z.zone}:${tx},${ty}`); earn(10, 4); msg='🏺 ¡Jarrón roto! +10🪙.'; }
        enemies.filter(e=>e.hp>0&&Math.abs(e.x-tx)+Math.abs(e.y-ty)<=1).forEach(e=>dmgE(e,2));
        onSave(); draw();
      };
      const bow = () => {
        if (Z.arrows<=0) return;
        Z.arrows--; const [dx,dy]=delta(); let ex=Z.px, ey=Z.py; snd('pop');
        for (let i=0;i<8;i++) {
          ex+=dx; ey+=dy; if(['#','X','L'].includes(tileAt(ex,ey))) break;
          const hit = enemies.find(e=>e.hp>0&&e.x===ex&&e.y===ey); if(hit){ dmgE(hit,3); break; }
        }
        onSave(); draw();
      };
      const bomb = () => {
        if (Z.bombs<=0) return;
        Z.bombs--; const [dx,dy]=delta(), bx=Math.max(1,Math.min(14,Z.px+dx)), by=Math.max(1,Math.min(9,Z.py+dy));
        for(let ox=-1;ox<=1;ox++) for(let oy=-1;oy<=1;oy++) if(tileAt(bx+ox,by+oy)==='X') Z.walls.push(`${Z.zone}:${bx+ox},${by+oy}`);
        enemies.filter(e=>e.hp>0&&Math.max(Math.abs(e.x-bx),Math.abs(e.y-by))<=1).forEach(e=>dmgE(e,5));
        snd('susto'); msg='💥 ¡Bomba explosiva!'; onSave(); draw();
      };
      draw();
      return;
    }

    // =========================================================================
    // RPG 3: SAURIA-TALE (Undertale / Earthbound Moral + Dodge Box)
    // =========================================================================
    if (kind === 'rpg_undertale') {
      if (!S.rpg_undertale || !S.rpg_undertale.zone) {
        S.rpg_undertale = { zone: 'ruinas', px: 3, py: 2, lv: 1, xp: 0, hp: 32, max_hp: 32, spared: 0, killed: 0, bosses: [], chests: [], bag: { tarta_helecho: 2, espagueti_roca: 2, hero_pie: 0 }, ending: null };
      }
      const U = S.rpg_undertale;
      let mode = 'dialog', dlg = ['🖤💀 SAURIA-TALE', 'Usa ⚔ LUCHAR o 💬 ACTUAR + 💛 PERDONAR. En el turno enemigo, esquiva con tu corazón ♥ dentro de la caja.'], dlgCb = null;
      let battle = null, dodge = null, dJob = null;
      const stopDodge = () => { if (dJob) { clearInterval(dJob); dJob = null; } };
      cleanupFn = stopDodge;

      const draw = () => {
        const z = RD.UT_ZONES[U.zone], route = U.killed === 0 ? `💛 Pacifista (${U.spared})` : `⚔ Colmillo (${U.killed})`;
        let body = `<canvas id="ut-cv" width="480" height="270" class="rpg-canvas"></canvas>`, ctrl = '';
        if (mode === 'dialog') {
          ctrl = `<div class="card"><div class="card-line">${dlg[0]}</div><div class="btn-row"><button class="btn" id="ut-next">Continuar ▶</button></div></div>`;
        } else if (mode === 'dodge') {
          ctrl = `<div class="rpg-controls"><div class="dpad"><div></div><button data-sm="0,-16">⬆</button><div></div><button data-sm="-16,0">⬅</button><button data-sm="0,16">⬇</button><button data-sm="16,0">➡</button></div><div class="card-line gold" style="flex:1">¡Esquiva proyectiles moviendo el ♥ rojo!</div></div>`;
        } else if (mode === 'battle') {
          if (battle.sub === 'act') {
            ctrl = `<div class="btn-row">${battle.foe.acts.map(([lbl,g,desc],i)=>`<button class="btn sec" data-act="${i}">${lbl}</button>`).join('')}<button class="btn red" id="ut-bback">⬅</button></div>`;
          } else if (battle.sub === 'bag') {
            ctrl = `<div class="btn-row">${Object.entries(RD.UT_ITEMS).filter(([k])=>(U.bag[k]||0)>0).map(([k,v])=>`<button class="btn" data-uit="${k}">${v[0]} (x${U.bag[k]})</button>`).join('')}<button class="btn red" id="ut-bback">⬅</button></div>`;
          } else {
            ctrl = `<div class="note">${battle.log}</div><div class="btn-row">
              <button class="btn red" id="ut-fight">⚔ LUCHAR</button>
              <button class="btn sec" id="ut-act">💬 ACTUAR</button>
              <button class="btn" id="ut-bag">🎒 OBJETO</button>
              <button class="btn gold" id="ut-spare">💛 PERDONAR (${battle.mercy}%)</button>
            </div>`;
          }
        } else {
          ctrl = `<div class="rpg-controls"><div class="dpad"><div></div><button data-mv="0,-1">⬆</button><div></div><button data-mv="-1,0">⬅</button><button data-mv="0,1">⬇</button><button data-mv="1,0">➡</button></div>
            <div class="btn-row" style="flex:1"><button class="btn gold" id="ut-look">🔍 Buscar combate / Hablar</button></div></div>`;
        }
        container.innerHTML = `<div class="note" style="margin-bottom:6px">💀 <b>${z.name}</b> · ❤ ${U.hp}/${U.max_hp} · Nv.${U.lv} · ${route}</div>${body}${ctrl}`;

        const cv = document.getElementById('ut-cv'), ctx = cv.getContext('2d');
        if (mode === 'map' || (mode === 'dialog' && !battle)) {
          const TW = 30, TH = 24;
          ctx.fillStyle = z.bg; ctx.fillRect(0,0,cv.width,cv.height);
          for (let y=0;y<11;y++) for (let x=0;x<16;x++) {
            const ch = z.grid[y][x];
            ctx.fillStyle = ch==='#'?z.wall:z.floor; ctx.fillRect(x*TW+1, y*TH+1, TW-2, TH-2);
            ctx.font='12px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
            if (ch===',') { ctx.fillStyle='#4cff7a'; ctx.fillText('⋮', x*TW+15, y*TH+12); }
            else if (ch==='*') ctx.fillText('⭐', x*TW+15, y*TH+12);
            else if (ch==='C') ctx.fillText(U.chests.includes(`${U.zone}:${x},${y}`)?'📭':'🎁', x*TW+15, y*TH+12);
            else if (ch==='N') PA.drawSpriteCanvas(ctx, U.zone==='ruinas'?'toriel_stego':'raptor', x*TW+15, y*TH+12, 1.8, false);
            else if (ch==='B' && !U.bosses.includes(z.boss[0])) PA.drawSpriteCanvas(ctx, RD.UT_FOES[z.boss[0]].sprite, x*TW+15, y*TH+12, 2, false);
            else if (ch==='P'||ch==='Q') ctx.fillText('🌀', x*TW+15, y*TH+12);
          }
          PA.drawSpriteCanvas(ctx, 'trex', U.px*TW+15, U.py*TH+12, 2, false);
        } else if (mode === 'battle') {
          ctx.fillStyle = '#050508'; ctx.fillRect(0,0,cv.width,cv.height);
          PA.drawSpriteCanvas(ctx, battle.foe.sprite, 240, 105, 6, false);
          ctx.fillStyle = battle.mercy >= 100 ? '#ffd24c' : '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(battle.foe.name, 240, 26);
          ctx.fillStyle = '#333'; ctx.fillRect(110, 185, 260, 14);
          ctx.fillStyle = '#ff4d4d'; ctx.fillRect(110, 185, Math.round(260 * Math.max(0, battle.foe.hp / battle.foe.mhp)), 14);
          ctx.fillStyle = '#333'; ctx.fillRect(110, 206, 260, 14);
          ctx.fillStyle = '#ffd24c'; ctx.fillRect(110, 206, Math.round(260 * Math.min(1, battle.mercy / 100)), 14);
          ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif';
          ctx.fillText(`HP ${battle.foe.hp}/${battle.foe.mhp}`, 240, 195);
          ctx.fillText(`Piedad ${battle.mercy}%`, 240, 216);
        } else if (mode === 'dodge' && dodge) {
          ctx.fillStyle = '#050508'; ctx.fillRect(0,0,cv.width,cv.height);
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.strokeRect(120, 40, 240, 200);
          PA.drawSpriteCanvas(ctx, 'alma_corazon', dodge.sx, dodge.sy, 1.8, false);
          dodge.bullets.forEach(p => { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI*2); ctx.fill(); });
        }

        const bind = (id, fn) => { const e = document.getElementById(id); if (e) e.onclick = fn; };
        bind('ut-next', () => { dlg.shift(); if(!dlg.length){ mode=battle?'battle':'map'; const cb=dlgCb; dlgCb=null; if(cb){cb();return;} } draw(); });
        bind('ut-look', () => startUtBattle(z.foes[Math.floor(Math.random()*z.foes.length)]));
        bind('ut-bback', () => { battle.sub = null; draw(); });
        bind('ut-act', () => { battle.sub = 'act'; draw(); });
        bind('ut-bag', () => { battle.sub = 'bag'; draw(); });
        bind('ut-fight', () => {
          const d = 12 + U.lv * 4 + Math.floor(Math.random()*5);
          battle.foe.hp = Math.max(0, battle.foe.hp - d); snd('mordisco');
          if (battle.foe.hp <= 0) { winUt(false); return; }
          battle.log = `⚔ Infliges ${d} de daño.`; beginDodge();
        });
        bind('ut-spare', () => {
          if (battle.mercy < 100) { battle.log = '💛 Sigue usando 💬 ACTUAR hasta el 100%.'; draw(); return; }
          winUt(true);
        });
        container.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
          const [, gain, desc] = battle.foe.acts[+b.dataset.act];
          battle.mercy = Math.min(100, battle.mercy + gain); battle.sub = null; battle.log = desc; snd('pop'); beginDodge();
        });
        container.querySelectorAll('[data-uit]').forEach(b => b.onclick = () => {
          const k = b.dataset.uit; U.bag[k]--; U.hp = Math.min(U.max_hp, U.hp + RD.UT_ITEMS[k][1]);
          battle.sub = null; battle.log = `💚 +${RD.UT_ITEMS[k][1]} HP`; snd('comer'); beginDodge();
        });
        container.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const [dx,dy]=b.dataset.mv.split(',').map(Number); moveUt(dx,dy); });
        container.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => {
          if (!dodge) return;
          const [dx,dy]=b.dataset.sm.split(',').map(Number);
          dodge.sx = Math.max(134, Math.min(346, dodge.sx + dx));
          dodge.sy = Math.max(54, Math.min(226, dodge.sy + dy));
          draw();
        });
      };
      const startUtBattle = (fid) => {
        const t = RD.UT_FOES[fid];
        battle = { id: fid, foe: { id: fid, name: t.name, hp: t.hp, mhp: t.hp, atk: t.atk, sprite: t.sprite, coins: t.coins, xp: t.xp, acts: t.acts, boss: !!t.boss }, mercy: 0, log: t.line, sub: null };
        mode = 'battle'; draw();
      };
      const startBoss = (bid) => {
        if (bid === 'sans_raptor') {
          dlg = U.killed===0 ? [`💀 Sans-Raptor: «0 muertes y ${U.spared} amigos perdonados. ¡Qué grande eres!»`, '«Igual toca examen sindical de esquiva. ¡Suerte!»']
            : [`💀 Sans-Raptor: «Has mordido a ${U.killed} seres del subsuelo... vas a pasar un MAL RATO.»`];
          dlgCb = () => startUtBattle(bid); mode = 'dialog'; draw(); return;
        }
        startUtBattle(bid);
      };
      const beginDodge = () => {
        stopDodge();
        const bullets = Array.from({ length: 6 }, () => ({ x: 140 + Math.random()*200, y: 55 + Math.random()*40, vx: (Math.random()<0.5?-3:3), vy: 3.5, col: ['#fff','#38bdf8','#ffd24c'][Math.floor(Math.random()*3)] }));
        dodge = { sx: 240, sy: 185, ticks: 22, bullets };
        mode = 'dodge'; draw();
        dJob = setInterval(() => {
          if (!dodge) { stopDodge(); return; }
          dodge.ticks--;
          dodge.bullets.forEach(p => {
            p.x += p.vx; p.y += p.vy;
            if (p.x < 128 || p.x > 352) p.vx = -p.vx;
            if (p.y < 48 || p.y > 232) p.vy = -p.vy;
            if (Math.hypot(p.x - dodge.sx, p.y - dodge.sy) < 13) {
              U.hp = Math.max(0, U.hp - Math.max(1, Math.floor(battle.foe.atk / 2))); p.y = 55;
            }
          });
          if (U.hp <= 0) {
            stopDodge(); dodge = null; battle = null; U.hp = U.max_hp;
            dlg = ['💔 Tu corazón se rompió... ¡pero tu DETERMINACIÓN lo une!']; mode = 'dialog'; draw(); return;
          }
          if (dodge.ticks <= 0) { stopDodge(); dodge = null; mode = 'battle'; draw(); return; }
          draw();
        }, 120);
      };
      const winUt = (spared) => {
        stopDodge(); const f = battle.foe, c = f.coins + (spared?15:0);
        if (spared) U.spared++; else { U.killed++; U.xp += f.xp; while(U.xp>=U.lv*40){ U.xp-=U.lv*40; U.lv++; U.max_hp+=6; U.hp=U.max_hp; } }
        if (f.boss && !U.bosses.includes(f.id)) U.bosses.push(f.id);
        earn(c, f.xp); snd('reto');
        dlg = f.id === 'sans_raptor'
          ? (U.killed===0 ? [`💛 ¡FINAL PACIFISTA VERDADERO! (+${c}🪙, +${f.xp} XP)`] : [`⚔ ¡FINAL GUERRERO! Derrotaste a Sans-Raptor (+${c}🪙).`])
          : [`✨ ${f.name} — ${spared?'perdonado con cariño':'derrotado'} (+${c}🪙, +${f.xp} XP).`];
        if (f.id === 'sans_raptor') U.ending = U.killed === 0 ? 'Pacifista Verdadero' : 'Campeón de Colmillo';
        battle = null; dodge = null; mode = 'dialog'; onSave(); draw();
      };
      const moveUt = (dx, dy) => {
        const z = RD.UT_ZONES[U.zone], nx = U.px + dx, ny = U.py + dy;
        if (ny<0||ny>=11||nx<0||nx>=16) return;
        const ch = z.grid[ny][nx];
        if (ch === '#') return;
        if (ch === 'N') { const n=z.npcs[`${nx},${ny}`]; if(n){ dlg=[`💬 ${n[0]}`,...n[1]]; mode='dialog'; draw(); } return; }
        if (ch === '*') { U.hp=U.max_hp; snd('reto'); dlg=['⭐ Ver a un T-Rex intentando ponerse bufanda te llena de DETERMINACIÓN (HP 100%).']; mode='dialog'; draw(); return; }
        if (ch === 'C') {
          const k=`${U.zone}:${nx},${ny}`; if(U.chests.includes(k)){ dlg=['📭 Vacío.']; mode='dialog'; draw(); return; }
          const inf = z.chests[`${nx},${ny}`]; U.chests.push(k); U.bag[inf[0]]=(U.bag[inf[0]]||0)+inf[1]; snd('moneda'); dlg=[`🎁 ${inf[2]}`]; mode='dialog'; onSave(); draw(); return;
        }
        if (ch === 'B' && !U.bosses.includes(z.boss[0])) { startBoss(z.boss[0]); return; }
        U.px = nx; U.py = ny;
        if (ch==='P'||ch==='Q') { const [tz,sx,sy]=z.portals[ch]; U.zone=tz; U.px=sx; U.py=sy; draw(); return; }
        if (ch===',' && Math.random()<0.25) { startUtBattle(z.foes[Math.floor(Math.random()*z.foes.length)]); return; }
        draw();
      };
      draw();
      return;
    }

    // =========================================================================
    // RPG 4: T-REX EMBLEM (Fire Emblem + Chrono Trigger + Dark Souls)
    // =========================================================================
    if (kind === 'rpg_tactics') {
      const WEP_IC = { espada: '⚔', lanza: '🔱', hacha: '🪓', arco: '🏹' };
      const BEATS = { espada: 'hacha', hacha: 'lanza', lanza: 'espada' };
      const wMult = (a, d) => BEATS[a]===d ? 1.35 : (BEATS[d]===a ? 0.75 : 1.0);
      if (!S.rpg_tactics || !S.rpg_tactics.roster) {
        S.rpg_tactics = {
          stage: 0, wins: 0, estus: 3,
          roster: [
            { id: 'rexy', name: 'Rexy', wep: 'espada', sp: 'trex', lv: 1, mhp: 42, atk: 15, def: 8, mov: 4, rng: 1 },
            { id: 'triki', name: 'Triki', wep: 'lanza', sp: 'trice', lv: 1, mhp: 48, atk: 14, def: 11, mov: 4, rng: 1 },
            { id: 'anky', name: 'Anky', wep: 'hacha', sp: 'ankylo', lv: 1, mhp: 52, atk: 17, def: 12, mov: 3, rng: 1 },
            { id: 'ptero', name: 'Ptero', wep: 'arco', sp: 'ptero', lv: 1, mhp: 34, atk: 15, def: 6, mov: 5, rng: 2 },
          ]
        };
      }
      const TAC = S.rpg_tactics;
      let stIdx = Math.max(0, Math.min(RD.TAC_STAGES.length - 1, TAC.stage || 0));
      let allies = [], foes = [], selIdx = 0, turn = 1, phase = 'player', log = '';

      const startStage = (idx) => {
        stIdx = idx; const sd = RD.TAC_STAGES[idx]; turn = 1; phase = 'player'; selIdx = 0; TAC.estus = Math.max(2, TAC.estus || 3);
        const spawns = [[1,2],[1,5],[2,3],[2,6]];
        allies = TAC.roster.map((u, i) => ({ ...u, hp: u.mhp, max_hp: u.mhp, x: spawns[i][0], y: spawns[i][1], acted: false }));
        foes = sd.enemies.map(([nm, wep, sp, x, y, hp, atk, def, rng]) => ({ name: nm, wep, sp, x, y, hp, max_hp: hp, atk, def, rng, mov: 3 }));
        log = sd.intro; draw();
      };
      const unitAt = (x, y) => {
        const a = allies.find(u => u.hp > 0 && u.x === x && u.y === y); if (a) return ['ally', a];
        const f = foes.find(e => e.hp > 0 && e.x === x && e.y === y); if (f) return ['foe', f];
        return [null, null];
      };
      const draw = () => {
        const sd = RD.TAC_STAGES[stIdx], T = 40;
        const sel = allies[selIdx] && allies[selIdx].hp > 0 ? allies[selIdx] : null;
        container.innerHTML = `<div class="note" style="margin-bottom:6px">🛡 <b>${sd.title}</b> · Turno ${turn} · 🧪 Estus ${TAC.estus}</div>
          <canvas id="tac-cv" width="480" height="320" class="rpg-canvas"></canvas>
          <div class="card-line gold" style="margin:4px 0">${log}</div>
          ${sel ? `<div class="card-line acc">${sel.name} (${WEP_IC[sel.wep]}) HP ${sel.hp}/${sel.max_hp} · ATQ ${sel.atk} · DEF ${sel.def}</div>` : ''}
          <div class="btn-row">
            <button class="btn gold" id="t-estus" ${TAC.estus>0?'':'disabled'}>🧪 Estus (${TAC.estus})</button>
            <button class="btn" id="t-end">⏳ Fin de Turno</button>
            <button class="btn sec" id="t-next-u">⏭ Siguiente dino</button>
            ${phase==='done' && stIdx+1 < RD.TAC_STAGES.length ? `<button class="btn gold" id="t-era">▶ Siguiente Era</button>` : ''}
          </div>`;

        const cv = document.getElementById('tac-cv'), ctx = cv.getContext('2d');
        for (let y=0;y<8;y++) for (let x=0;x<12;x++) {
          const ch = sd.grid[y][x];
          ctx.fillStyle = ch==='#'?'#38423b':(ch==='T'?'#193b21':(ch==='F'?'#2d3748':(ch==='G'?'#3b2412':(ch==='L'?'#6b1f14':'#152418'))));
          ctx.fillRect(x*T+1, y*T+1, T-2, T-2);
          if (sel && !sel.acted && phase === 'player') {
            const dist = Math.abs(sel.x-x)+Math.abs(sel.y-y), [kindAt] = unitAt(x,y);
            if (dist>0 && dist<=sel.mov && ch!=='#' && !kindAt) { ctx.strokeStyle='#38bdf8'; ctx.lineWidth=2; ctx.strokeRect(x*T+2,y*T+2,T-4,T-4); }
            else if (dist>0 && dist<=sel.rng && kindAt==='foe') { ctx.strokeStyle='#ff4d4d'; ctx.lineWidth=3; ctx.strokeRect(x*T+2,y*T+2,T-4,T-4); }
          }
          ctx.font='10px sans-serif';
          if (ch==='T') ctx.fillText('🌲',x*T+4,y*T+12);
          else if (ch==='F') ctx.fillText('🏰',x*T+4,y*T+12);
          else if (ch==='G') ctx.fillText('🔥',x*T+4,y*T+12);
          else if (ch==='L') ctx.fillText('🌋',x*T+4,y*T+12);
        }
        allies.filter(u=>u.hp>0).forEach(u => {
          if (u===sel) { ctx.strokeStyle='#ffd24c'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(u.x*T+20,u.y*T+20,16,0,Math.PI*2); ctx.stroke(); }
          PA.drawSpriteCanvas(ctx, u.sp, u.x*T+20, u.y*T+20, 2.3, false);
          ctx.fillStyle='#4cff7a'; ctx.fillRect(u.x*T+6, u.y*T+34, Math.round(28*(u.hp/u.max_hp)), 3);
        });
        foes.filter(e=>e.hp>0).forEach(e => {
          PA.drawSpriteCanvas(ctx, e.sp, e.x*T+20, e.y*T+20, 2.3, true);
          ctx.fillStyle='#ff4d4d'; ctx.fillRect(e.x*T+6, e.y*T+34, Math.round(28*(e.hp/e.max_hp)), 3);
        });

        cv.onclick = (ev) => {
          if (phase !== 'player') return;
          const rect = cv.getBoundingClientRect();
          const tx = Math.floor((ev.clientX - rect.left) * (cv.width / rect.width) / T);
          const ty = Math.floor((ev.clientY - rect.top) * (cv.height / rect.height) / T);
          if (tx<0||tx>=12||ty<0||ty>=8) return;
          const [kAt, uAt] = unitAt(tx, ty);
          if (kAt === 'ally') { selIdx = allies.indexOf(uAt); log = `Seleccionado: ${uAt.name}`; draw(); return; }
          if (!sel || sel.acted) return;
          const dist = Math.abs(sel.x-tx) + Math.abs(sel.y-ty);
          if (kAt === 'foe' && dist <= sel.rng) { attack(sel, uAt); return; }
          if (!kAt && dist > 0 && dist <= sel.mov && sd.grid[ty][tx] !== '#') {
            sel.x = tx; sel.y = ty;
            if (sd.grid[ty][tx] === 'G') { sel.hp = Math.min(sel.max_hp, sel.hp+14); TAC.estus = Math.min(5, TAC.estus+1); snd('reto'); }
            else if (sd.grid[ty][tx] === 'L') sel.hp = Math.max(1, sel.hp-5);
            if (!foes.some(e=>e.hp>0 && Math.abs(e.x-tx)+Math.abs(e.y-ty)<=sel.rng)) sel.acted = true;
            snd('salto'); log = `${sel.name} se movió a (${tx},${ty}).`; draw();
          }
        };
        const bind = (id, fn) => { const e = document.getElementById(id); if (e) e.onclick = fn; };
        bind('t-estus', () => { if (!sel || sel.acted || TAC.estus<=0) return; TAC.estus--; sel.hp=Math.min(sel.max_hp, sel.hp+24); sel.acted=true; snd('comer'); log=`🧪 ${sel.name} +24 HP.`; draw(); });
        bind('t-next-u', () => { for(let o=1;o<=allies.length;o++){ const i=(selIdx+o)%allies.length; if(allies[i].hp>0&&!allies[i].acted){ selIdx=i; break; } } draw(); });
        bind('t-era', () => startStage(stIdx + 1));
        bind('t-end', endTurn);
      };
      const attack = (a, d) => {
        const adj = allies.some(x=>x!==a && x.hp>0 && Math.abs(x.x-a.x)+Math.abs(x.y-a.y)<=1);
        const m = wMult(a.wep, d.wep), ch = RD.TAC_STAGES[stIdx].grid[d.y][d.x], td = ch==='T'?3:(ch==='F'?4:0);
        const dmg = Math.max(5, Math.round(a.atk * m * (adj?1.35:1) - (d.def+td)*0.55));
        d.hp = Math.max(0, d.hp - dmg); a.acted = true; snd('mordisco');
        log = `⚔ ${a.name} −${dmg} HP a ${d.name}${adj?' ⚡¡COMBO CHRONO!':''}`;
        if (d.hp > 0 && Math.abs(a.x-d.x)+Math.abs(a.y-d.y) <= d.rng) a.hp = Math.max(0, a.hp - Math.max(2, Math.round(d.atk*wMult(d.wep,a.wep)*0.7 - a.def*0.5)));
        if (foes.every(e=>e.hp<=0)) {
          phase = 'done'; const [c, xp] = RD.TAC_STAGES[stIdx].reward;
          TAC.wins++; earn(c, xp); snd('reto');
          TAC.roster.forEach(u=>{ u.lv++; u.mhp+=6; u.atk+=2; u.def+=1; });
          if (stIdx+1 < RD.TAC_STAGES.length) { TAC.stage = stIdx+1; log = `🏆 ¡Era ganada! +${c}🪙 +${xp} XP. Pulsa ▶ Siguiente Era.`; }
          else log = `👑 ¡HAS DERROTADO AL SEÑOR DE LA CENIZA CÓSMICA! (+${c}🪙, +${xp} XP)`;
          onSave(); draw(); return;
        }
        if (allies.every(u=>u.hp<=0)) { log = '💀 «HAS MUERTO...» La fogata restaura el combate.'; startStage(stIdx); return; }
        draw();
      };
      const endTurn = () => {
        phase = 'enemy';
        for (const e of foes.filter(x=>x.hp>0)) {
          const alive = allies.filter(u=>u.hp>0); if (!alive.length) break;
          const tg = alive.sort((a,b)=>(Math.abs(a.x-e.x)+Math.abs(a.y-e.y))-(Math.abs(b.x-e.x)+Math.abs(b.y-e.y)))[0];
          if (Math.abs(tg.x-e.x)+Math.abs(tg.y-e.y) > e.rng) {
            for (let s=0;s<e.mov;s++) {
              let best=[e.x,e.y], bd=Math.abs(tg.x-e.x)+Math.abs(tg.y-e.y);
              for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const nx=e.x+dx, ny=e.y+dy;
                if (nx>=0&&nx<12&&ny>=0&&ny<8&&RD.TAC_STAGES[stIdx].grid[ny][nx]!=='#'&&!unitAt(nx,ny)[0]) {
                  const nd=Math.abs(tg.x-nx)+Math.abs(tg.y-ny); if(nd<bd&&nd>=1){ bd=nd; best=[nx,ny]; }
                }
              }
              e.x=best[0]; e.y=best[1];
            }
          }
          if (Math.abs(tg.x-e.x)+Math.abs(tg.y-e.y) <= e.rng) tg.hp = Math.max(0, tg.hp - Math.max(3, Math.round(e.atk*wMult(e.wep,tg.wep)-tg.def*0.55)));
        }
        if (allies.every(u=>u.hp<=0)) { log = '💀 «HAS MUERTO...»'; startStage(stIdx); return; }
        turn++; allies.forEach(u=>{ u.acted=false; if(u.hp>0&&RD.TAC_STAGES[stIdx].grid[u.y][u.x]==='F') u.hp=Math.min(u.max_hp, u.hp+6); });
        phase = 'player'; log = `Turno ${turn}: ¡Tu fase de escuadrón!`; draw();
      };
      startStage(stIdx);
      return;
    }
  }

  return { launch, stopActive };
})();
