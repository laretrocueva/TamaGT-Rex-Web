window.App = (function () {
  const D = window.TAMAG_DATA;
  const KEY = 'tamagtrex_android_v1';
  let S = null;
  let curTab = 'botin';
  let curSub = { mazmorra: 'expedicion', tienda: 'items', logros: 'todos', amigos: 'duelo' };
  let speechTimer = null;
  let toastTimer = null;
  let modalOpen = false;
  let visitedTabs = new Set(['botin']);

  // Pet Canvas animation state
  let petX = 160, petDir = 1, walkStep = 0, walkMode = false, blinkT = 0, happyUntil = 0, eatUntil = 0;
  let particles = [];

  function nowSec() { return Math.floor(Date.now() / 1000); }
  function fmt(n) { return Math.floor(Number(n) || 0).toLocaleString('es-ES'); }
  function lvlFromXp(xp) {
    let lv = 1, curve = D.XP_CURVE || 120;
    while (xp >= curve * lv * (lv + 1)) lv++;
    return lv;
  }
  function xpForNext(lv) { const c = D.XP_CURVE || 120; return c * lv * (lv + 1); }
  function xpForPrev(lv) { const c = D.XP_CURVE || 120; return lv <= 1 ? 0 : c * (lv - 1) * lv; }
  function stageForLevel(lv) {
    let idx = 0;
    for (let i = 0; i < D.SPRITES.STAGES.length; i++) if (lv >= D.SPRITES.STAGES[i][0]) idx = i;
    return idx;
  }

  function defaultState() {
    const attrs = {};
    Object.keys(D.ATRIBUTOS_DEF).forEach(k => attrs[k] = 0);
    return {
      alias: 'Cazador',
      xp: 0,
      monedas: 80,
      banco: 0,
      comida: 100,
      higiene: 100,
      enfermo: false,
      herido_fin: 0,
      shiny: Math.random() < 0.004,
      escala: 2,
      volumen: 70,
      charla: 2,
      pasear: true,
      cacas: 0,
      unlocked: {},
      botin: [],
      consumibles: { galleta: 2, pocion_4h: 0, medicina: 1, sobre: 1, pergamino: 0 },
      arsenal: [],
      equipo: { arma: null, armadura: null, amuleto: null, accesorio: null },
      atributos: attrs,
      talentos: {},
      materiales: {},
      cromos: {},
      notas: [],
      packs: [],
      amigos: {},
      bestiario: [],
      expedicion: null,
      raid_activa: null,
      raid_helper: null,
      historia_activa: null,
      historia_cap: 0,
      historia_expansion_unlocked: false,
      xp_boost_fin: 0,
      ultimo_duelo: null,
      ultimo_informe: null,
      records: {},
      stats: {
        clics_mascota: 0, toques_pantalla: 0, comidas: 0, banos: 0, cepillados: 0,
        banos_barro: 0, cacas_limpiadas: 0, curas: 0, exp_ok: 0, raids_ganadas: 0,
        duelos_jugados: 0, duelos_ganados: 0, chistes_vistos: 0, juegos_pc_seg: 0,
        sesiones_cargando: 0, juegos_distintos: [], notas_creadas: 0, backups: 0,
        primer_inicio: nowSec(), ultimo_tick: nowSec(), dias: 1, ultimo_dia: new Date().toISOString().slice(0, 10),
        piso: 1, audiencia: 0, retos_hoy: {}, reto_fecha: new Date().toISOString().slice(0, 10),
      }
    };
  }

  function loadState() {
    let raw = '';
    try { if (window.AndroidBridge && window.AndroidBridge.loadState) raw = window.AndroidBridge.loadState(); } catch (_) {}
    if (!raw) try { raw = localStorage.getItem(KEY) || ''; } catch (_) {}
    const def = defaultState();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        S = Object.assign({}, def, parsed);
        S.stats = Object.assign({}, def.stats, parsed.stats || {});
        S.atributos = Object.assign({}, def.atributos, parsed.atributos || {});
        S.equipo = Object.assign({}, def.equipo, parsed.equipo || {});
        S.consumibles = Object.assign({}, def.consumibles, parsed.consumibles || {});
      } catch (_) { S = def; }
    } else {
      S = def;
    }
    if (!S.raid_helper) S.raid_helper = genHelper();
    unlock('bienvenida');
  }

  function saveState() {
    try {
      const json = JSON.stringify(S);
      try { localStorage.setItem(KEY, json); } catch (_) {}
      if (window.AndroidBridge && window.AndroidBridge.saveState) window.AndroidBridge.saveState(json);
    } catch (_) {}
  }

  function snd(name) { window.AudioFX.play(name, S ? S.volumen : 70, S && S.volumen <= 0); }

  function say(txt, secs) {
    const el = document.getElementById('speech-bubble');
    if (!el || !txt) return;
    el.textContent = txt;
    el.classList.remove('hidden');
    clearTimeout(speechTimer);
    speechTimer = setTimeout(() => el.classList.add('hidden'), (secs || 5) * 1000);
  }

  function showToast(title, desc, tier) {
    const box = document.getElementById('toast-box');
    if (!box) return;
    box.innerHTML = `<div style="font-weight:800;color:var(--acc);font-size:13px">🏆 Logro desbloqueado (${tier}): ${title}</div><div style="font-size:11px;color:var(--fg);margin-top:2px">${desc}</div>`;
    box.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.add('hidden'), 4200);
  }

  function unlock(id) {
    if (!id || S.unlocked[id]) return false;
    const item = D.LOGROS.find(x => x[0] === id);
    if (!item) return false;
    S.unlocked[id] = nowSec();
    const rewardCoins = (D.TIENDA.MONEDAS_LOGRO && D.TIENDA.MONEDAS_LOGRO[item[1]]) || 15;
    const rewardXp = (D.NIVELES[item[1]] && D.NIVELES[item[1]].xp) || 15;
    S.monedas += rewardCoins;
    addXpRaw(rewardXp, true);
    snd(item[1] || 'bronce');
    window.AudioFX.vibrate(35);
    showToast(item[2], item[3], item[1].toUpperCase());
    return true;
  }

  function addXpRaw(amount, skipBoost) {
    const lvBefore = lvlFromXp(S.xp);
    let mult = 1.0;
    if (!skipBoost) {
      const bon = combatStats().bon;
      mult += bon.xp;
      if (S.xp_boost_fin > nowSec()) mult += 0.60;
    }
    S.xp += Math.max(1, Math.round(amount * mult));
    const lvAfter = lvlFromXp(S.xp);
    if (lvAfter > lvBefore) {
      const stBefore = stageForLevel(lvBefore), stAfter = stageForLevel(lvAfter);
      if (stAfter > stBefore) {
        snd('evolucion');
        window.AudioFX.vibrate(80);
        const stName = D.SPRITES.STAGES[stAfter][1];
        say(`🧬 ¡EVOLUCIÓN! TamaGT-rex ha evolucionado a ${stName} (Nv.${lvAfter})!`, 7);
        const evoMap = ['','evo_hierro','evo_oro','evo_leyenda','evo_mitico','evo_divino','evo_celestial','evo_cosmico','evo_abisal','evo_primordial','evo_eterno'];
        if (evoMap[stAfter]) unlock(evoMap[stAfter]);
      } else {
        snd('moneda');
      }
    }
  }

  function combatStats() {
    const lv = lvlFromXp(S.xp);
    let atk = 6 + lv * 2, df = 4 + Math.floor(lv * 1.5);
    const bon = { hp_raid: 80 + lv * 10, xp: 0, monedas: 0, riesgo: 0, suerte: 0, aud: 0, crit: 0, decay: 0, mat: 0 };
    const at = S.atributos || {};
    atk += (at.fuerza || 0) * 4 + (at.agilidad || 0) * 2 + (at.ferocidad || 0) * 3;
    df += (at.destreza || 0) * 3 + (at.agilidad || 0) * 2 + (at.vitalidad || 0) * 3;
    bon.hp_raid += (at.salud || 0) * 20 + (at.vitalidad || 0) * 15;
    bon.xp += (at.inteligencia || 0) * 0.06 + (at.sabiduria || 0) * 0.05;
    bon.monedas += (at.inteligencia || 0) * 0.04;
    bon.suerte += Math.floor((at.destreza || 0) / 5) + Math.floor((at.suerte || 0) / 3);
    bon.riesgo -= (at.agilidad || 0) * 0.01;
    bon.decay += (at.vitalidad || 0) * 0.03;
    bon.aud += (at.carisma || 0) * 0.12;
    bon.crit += (at.ferocidad || 0) * 0.015;
    bon.mat += (at.sabiduria || 0) * 0.04;

    D.HUECOS.forEach(slot => {
      const eid = S.equipo[slot];
      const eq = eid && D.EQUIPO[eid];
      if (eq) {
        atk += eq[2] || 0;
        df += eq[3] || 0;
        const eb = eq[6] || {};
        if (eb.suerte) bon.suerte += eb.suerte;
        if (eb.monedas) bon.monedas += eb.monedas;
        if (eb.aud) bon.aud += eb.aud;
      }
    });
    const t = S.talentos || {};
    bon.xp += (t.alquimia || 0) * 0.15;
    bon.monedas += (t.tesorero || 0) * 0.15;
    bon.crit += (t.critico || 0) * 0.06;
    bon.riesgo -= (t.mandibula || 0) * 0.03;
    return { atk, df, bon, lv };
  }

  function genHelper() {
    const lv = Math.max(6, lvlFromXp(S.xp));
    const nm = `${D.HELPER_NAMES[Math.floor(Math.random()*D.HELPER_NAMES.length)]} ${D.HELPER_TITLES[Math.floor(Math.random()*D.HELPER_TITLES.length)]}`;
    const skKeys = Object.keys(D.HELPER_SKILLS).sort(()=>Math.random()-0.5).slice(0, Math.random()<0.5?2:3);
    const attrs = {
      fuerza: Math.floor(lv * (0.5 + Math.random()*0.7)),
      destreza: Math.floor(lv * (0.5 + Math.random()*0.7)),
      inteligencia: Math.floor(lv * (0.5 + Math.random()*0.7)),
      salud: Math.floor(lv * (0.5 + Math.random()*0.7)),
    };
    return { nombre: nm, atributos: attrs, habilidades: skKeys };
  }

  function giveLootItem(tier) {
    const pool = D.BOTIN[tier] || D.BOTIN.bronce;
    const nm = pool[Math.floor(Math.random()*pool.length)];
    S.botin.push({ n: nm, t: tier });
    if (S.botin.length >= 60) unlock('cuarta_dimension');
    return nm;
  }

  function giveCromo(poolList) {
    const keys = poolList || Object.keys(D.ALBUM.CROMOS);
    const id = keys[Math.floor(Math.random()*keys.length)];
    S.cromos[id] = (S.cromos[id] || 0) + 1;
    if (Object.keys(S.cromos).length >= Object.keys(D.ALBUM.CROMOS).length) unlock('cromo_holo');
    return D.ALBUM.CROMOS[id]?.[0] || id;
  }

  // Real-time background ticks & mission completion
  function tick() {
    const now = nowSec();
    const dt = Math.min(3600 * 12, Math.max(0, now - (S.stats.ultimo_tick || now)));
    S.stats.ultimo_tick = now;

    // Daily date check
    const today = new Date().toISOString().slice(0, 10);
    if (S.stats.ultimo_dia !== today) {
      S.stats.ultimo_dia = today;
      S.stats.dias = (S.stats.dias || 1) + 1;
      if (S.stats.dias >= 30) unlock('frieren');
      if (S.banco > 0) {
        const rate = (D.TIENDA.INTERES || 0.06) + ((S.talentos.banquero || 0) * 0.01);
        const cap = (D.TIENDA.TOPE_INTERES || 500000) + ((S.talentos.banquero || 0) * 250000);
        const gain = Math.min(cap, Math.round(S.banco * rate / 7));
        S.banco += gain;
      }
    }

    // Decay (slow balanced hygiene & food)
    const bon = combatStats().bon;
    const red = Math.max(0.25, 1.0 - bon.decay);
    S.comida = Math.max(0, S.comida - (dt * 0.0032 * red));
    S.higiene = Math.max(0, S.higiene - (dt * 0.0014 * red));
    if (S.comida <= 0) unlock('hambre_cero');

    // Playtime tracking + device context achievements
    S.stats.juegos_pc_seg = (S.stats.juegos_pc_seg || 0) + 2;
    const gp = S.stats.juegos_pc_seg;
    if (gp >= 300) unlock('exp_pc_5m');
    if (gp >= 900) { unlock('exp_pc_15m'); unlock('exp_steam'); }
    if (gp >= 1800) unlock('exp_pc_30m');
    if (gp >= 3600) unlock('exp_pc_1h');
    if (gp >= 7200) unlock('exp_pc_2h');
    if (gp >= 10800) unlock('exp_pc_3h');
    if (gp >= 18000) unlock('exp_pc_5h');
    if (gp >= 36000) unlock('exp_pc_10h');
    if (gp >= 90000) unlock('exp_pc_25h');
    const hr = new Date().getHours();
    if (hr >= 2 && hr < 6) unlock('exp_madrugada_visit');
    else if (hr >= 6 && hr < 12) unlock('exp_manana_visit');
    else if (hr >= 12 && hr < 20) unlock('exp_tarde_visit');
    else unlock('exp_noche_visit');

    try {
      if (window.AndroidBridge && window.AndroidBridge.getDeviceContext) {
        const dc = JSON.parse(window.AndroidBridge.getDeviceContext());
        if (dc.charging) {
          unlock('exp_xbox');
          if (S.unlocked.exp_steam) unlock('exp_steam_xbox_combo');
        }
      } else if (navigator.getBattery) {
        navigator.getBattery().then(b => {
          if (b && b.charging) {
            unlock('exp_xbox');
            if (S.unlocked.exp_steam) unlock('exp_steam_xbox_combo');
          }
        }).catch(() => {});
      }
    } catch (_) {}

    // Complete Expedition
    if (S.expedicion && now >= S.expedicion.fin) finishExpedition();
    // Complete Raid
    if (S.raid_activa && now >= S.raid_activa.fin) finishRaid();
    // Complete Story Chapter
    if (S.historia_activa && now >= S.historia_activa.fin) finishHistoria();

    updateHeader();
    saveState();
  }

  function finishExpedition() {
    const exp = S.expedicion;
    S.expedicion = null;
    const { bon } = combatStats();
    const isFast = exp.tipo === 'rapida_30m';
    const is8h = exp.tipo === 'abismal_8h';
    const durInfo = D.MAZMORRA.DURACIONES[exp.tipo] || [45, 'Expedición', 3, [80, 160], 45];
    const [lo, hi] = durInfo[3];
    let coins = Math.round((lo + Math.random()*(hi-lo)) * (1 + bon.monedas));
    let xp = Math.round((durInfo[4] || 40) * (1 + bon.xp));
    S.monedas += coins;
    addXpRaw(xp, false);
    S.stats.exp_ok = (S.stats.exp_ok || 0) + 1;
    S.higiene = Math.max(0, S.higiene - (isFast ? 8 : 16));
    S.stats.audiencia = (S.stats.audiencia || 0) + (is8h ? 900 : 120);
    if (S.stats.audiencia >= 1000) unlock('audiencia_1k');
    if (S.stats.audiencia >= 2000) unlock('exp_app_obs');
    if (S.stats.audiencia >= 50000) unlock('audiencia_50k');

    // Add food & loot
    const lootCnt = is8h ? 8 : (isFast ? 2 : 3);
    for (let i = 0; i < lootCnt; i++) giveLootItem(is8h ? 'oro' : (isFast ? 'plata' : 'bronce'));
    if (isFast) {
      S.consumibles.galleta = (S.consumibles.galleta || 0) + 2;
      const joke = D.CHISTES_TREX[Math.floor(Math.random()*D.CHISTES_TREX.length)];
      S.stats.chistes_vistos = (S.stats.chistes_vistos || 0) + 1;
      unlock('exp_chiste_1');
      if (S.stats.chistes_vistos >= 5) unlock('exp_chiste_5');
      if (S.stats.chistes_vistos >= 15) unlock('exp_chiste_15');
      if (S.stats.chistes_vistos >= 30) unlock('exp_chiste_30');
      if (Math.random() < 0.22 + bon.suerte * 0.02) {
        const eqKeys = D.ARSENAL_IDS.filter(k => !S.arsenal.includes(k));
        if (eqKeys.length) {
          const pk = eqKeys[Math.floor(Math.random()*eqKeys.length)];
          S.arsenal.push(pk);
          say(`⚡ ¡PREMIO DIFÍCIL! +${coins} 🪙, +2 galletas, equipo «${D.EQUIPO[pk][0]}» y un chiste: ${joke}`, 9);
        } else {
          say(`⚡ Caza 30m: +${coins} 🪙 y +2 galletas. 😂 ${joke}`, 8);
        }
      } else {
        say(`⚡ Caza 30m: +${coins} 🪙 y +2 galletas. 😂 ${joke}`, 8);
      }
    } else {
      say(`🗺 ¡Expedición completada! +${coins} 🪙, +${xp} XP y ${lootCnt} objetos.`, 6);
    }
    unlock('expedicion_1');
    if (S.stats.exp_ok >= 10) unlock('expedicion_10');
    if (S.stats.exp_ok >= 50) unlock('expedicion_50');
    if (is8h) S.stats.piso = Math.min(18, (S.stats.piso || 1) + 2);
    else S.stats.piso = Math.min(18, (S.stats.piso || 1) + 1);
    if (S.stats.piso >= 5) unlock('piso_5');
    if (S.stats.piso >= 10) unlock('piso_10');
    if (S.stats.piso >= 18) { unlock('piso_18'); unlock('jefe_final'); }
    snd('oro');
    if (curTab === 'mazmorra') renderPanel();
  }

  function finishRaid() {
    const r = S.raid_activa;
    S.raid_activa = null;
    const tier = D.RAID_TIERS[r.tipo] || D.RAID_TIERS.raid_1h;
    const { bon } = combatStats();
    let multCoins = 1 + bon.monedas, multXp = 1 + bon.xp;
    (r.helper?.habilidades || []).forEach(sid => {
      const sk = D.HELPER_SKILLS[sid];
      if (sk && sk[2]) {
        if (sk[2].monedas_mult) multCoins += sk[2].monedas_mult;
        if (sk[2].xp_mult) multXp += sk[2].xp_mult;
      }
    });
    const coins = Math.round((tier[3][0] + Math.random()*(tier[3][1]-tier[3][0])) * multCoins);
    const xp = Math.round(tier[4] * multXp);
    S.monedas += coins;
    addXpRaw(xp, false);
    const matKeys = Object.keys(D.TALLER.MATERIALES);
    for (let i = 0; i < tier[5]; i++) {
      const mk = matKeys[Math.floor(Math.random()*matKeys.length)];
      S.materiales[mk] = (S.materiales[mk] || 0) + 1;
    }
    for (let i = 0; i < tier[6]; i++) giveLootItem('oro');
    S.stats.raids_ganadas = (S.stats.raids_ganadas || 0) + 1;
    S.higiene = Math.max(0, S.higiene - 18);
    S.raid_helper = genHelper();
    snd('leyenda');
    say(`🛡 ¡Raid ${tier[0]} ganada con ${r.helper.nombre}! +${coins} 🪙, +${xp} XP y ${tier[5]} materiales.`, 7);
    if (curTab === 'mazmorra') renderPanel();
  }

  function finishHistoria() {
    const h = S.historia_activa;
    S.historia_activa = null;
    const cap = D.HISTORIA.CAPITULOS.find(c => c[0] === h.cap);
    if (!cap) return;
    S.historia_cap = Math.max(S.historia_cap || 0, cap[0]);
    const { bon } = combatStats();
    const coins = Math.round(cap[5] * (1 + bon.monedas));
    const xp = Math.round(cap[6] * (1 + bon.xp));
    S.monedas += coins;
    addXpRaw(xp, false);
    const matKeys = Object.keys(D.TALLER.MATERIALES);
    for (let i = 0; i < cap[7]; i++) {
      const mk = matKeys[Math.floor(Math.random()*matKeys.length)];
      S.materiales[mk] = (S.materiales[mk] || 0) + 1;
    }
    giveCromo();
    if (cap[0] >= 20) S.historia_expansion_unlocked = true;
    const hMap = {1:'exp_hist_1',3:'exp_hist_3',5:'exp_hist_5',10:'exp_hist_10',15:'exp_hist_15',20:'exp_hist_20',21:'exp_hist_21',25:'exp_hist_25',30:'exp_hist_30',35:'exp_hist_35',40:'exp_hist_40',45:'exp_hist_45'};
    if (hMap[cap[0]]) unlock(hMap[cap[0]]);
    if (cap[0] === 20) unlock('exp_hist_jefe_final');
    if (cap[0] === 50) unlock('exp_hist_50');
    snd('leyenda');
    say(`📖 ¡Capítulo ${cap[0]} completado! ${cap[4]} (+${coins} 🪙, +${xp} XP)`, 8);
    if (curTab === 'historia') renderPanel();
  }

  function checkBusy() {
    if (S.expedicion) return 'Está en una expedición.';
    if (S.raid_activa) return 'Está en una Raid.';
    if (S.historia_activa) return 'Está en Modo Historia.';
    return '';
  }

  const FUJI_ART = [
    '......RRR.............',
    '.....RRRRR............',
    '.....RRRRR...KKK......',
    '......RRR...KWWWK.....',
    '...........KWWWWCK....',
    '..........KWWWCCWCK...',
    '.........KWWCCWWCCWK..',
    '........KMMCWCCWWMMMK.',
    '.......KMMMMMWWMMMMMDK',
    '......KMMMMMMMMMMMMDDK',
    '.....KMMMMMDDMMMMMDDDK',
    '....KMMMMDDDDDMMMDDDDK',
    '...KGGMMMDDDDDDDDDDGGK',
    '..KGGGGggMMMMDDDDggGGK',
    '.KEEEEEGGGGggggGGGGEEK',
    '.KKKKKKKKKKKKKKKKKKKKK',
  ];
  const FUJI_PAL = {
    K: '#101812', W: '#f5f9ff', C: '#b8cde8', R: '#ff6b57',
    M: '#2b4434', D: '#192920', G: '#28c755', g: '#174d28', E: '#4cff7a',
  };

  // Pet habitat pixel-art renderer
  function renderPetFrame(ts) {
    const cv = document.getElementById('pet-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0b120d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    // Ground line
    ctx.fillStyle = '#15291a';
    ctx.fillRect(0, cv.height - 16, cv.width, 16);
    ctx.fillStyle = '#28c755';
    ctx.fillRect(0, cv.height - 16, cv.width, 2);

    const scalePx = (S.escala === 1 ? 3 : (S.escala === 3 ? 5 : 4));

    if (checkBusy()) {
      const fW = 22 * scalePx, fH = FUJI_ART.length * scalePx;
      const fx = Math.round((cv.width - fW) / 2);
      const fy = Math.round(cv.height - 16 - fH);
      for (let r = 0; r < FUJI_ART.length; r++) {
        for (let c = 0; c < 22; c++) {
          const ch = FUJI_ART[r][c];
          if (ch === '.' || !FUJI_PAL[ch]) continue;
          ctx.fillStyle = FUJI_PAL[ch];
          ctx.fillRect(fx + c * scalePx, fy + r * scalePx, scalePx, scalePx);
        }
      }
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#4cff7a';
      ctx.textAlign = 'center';
      const act = S.historia_activa || S.raid_activa || S.expedicion;
      const tag = S.historia_activa ? 'HISTORIA' : (S.raid_activa ? 'RAID' : 'EXPEDICIÓN');
      const finD = act?.fin ? new Date(act.fin * 1000) : null;
      const hhmm = finD ? `${String(finD.getHours()).padStart(2,'0')}:${String(finD.getMinutes()).padStart(2,'0')}` : '';
      ctx.fillText(`🗻 ${tag} ${hhmm}`, cv.width / 2, Math.max(14, fy - 4));
      requestAnimationFrame(renderPetFrame);
      return;
    }

    const lv = lvlFromXp(S.xp);
    const stIdx = stageForLevel(lv);
    const pal = S.shiny ? D.SPRITES.SHINY[stIdx] : D.SPRITES.STAGES[stIdx][2];
    const gridTmpl = stIdx <= 0 ? D.SPRITES.EGG_CLOSED : (stIdx === 1 ? D.SPRITES.BABY_CLOSED : (stIdx === 2 ? D.SPRITES.RAPTOR_CLOSED : (stIdx <= 5 ? D.SPRITES.TREX_BASE : D.SPRITES.TREX_SPINED)));

    blinkT = (blinkT + 1) % 95;
    const eyesKey = (Date.now() < happyUntil) ? 'happy' : (blinkT > 90 ? 'closed' : 'open');
    const ep = D.SPRITES.EYE_PATCH[eyesKey] || D.SPRITES.EYE_PATCH.open;
    const mouthOpen = Date.now() < eatUntil || Date.now() < happyUntil;
    const mt = mouthOpen ? (stIdx >= 3 ? 'TTTT' : 'RRRR') : (stIdx >= 3 ? 'KKKK' : 'bbbb');
    const mt2 = mouthOpen ? (stIdx >= 3 ? 'RLLR' : 'LLLL') : 'BBBB';

    if (S.pasear && !checkBusy()) {
      petX += petDir * 0.7;
      if (petX > 250) petDir = -1;
      if (petX < 70) petDir = 1;
      walkStep = (walkStep + 1) % 24;
    }
    const f0 = walkStep < 12 ? 'KKK' : '.KK';
    const f1 = walkStep < 12 ? '.KK' : 'KKK';

    const rows = gridTmpl.map(line =>
      line.replace('{EL}', ep[0]).replace('{EL2}', ep[1])
          .replace('{ER}', ep[0]).replace('{ER2}', ep[1])
          .replace('{MT}', mt).replace('{MT2}', mt2)
          .replace('{F0}', f0).replace('{F1}', f1).padEnd(22, '.').slice(0, 22)
    );
    const spriteW = 22 * scalePx, spriteH = rows.length * scalePx;
    const bounce = (Date.now() < happyUntil) ? Math.abs(Math.sin(ts / 90)) * 8 : (walkStep < 12 ? 0 : 1);
    const ox = Math.round(petX - spriteW / 2), oy = Math.round(cv.height - 16 - spriteH - bounce);

    const CMAP = {
      K: '#121216', W: '#ffffff', P: '#192a1e', T: '#fff9e6', R: '#d94848', L: '#8a2323',
      B: pal.B, b: pal.b, H: pal.H, G: pal.G, g: pal.g
    };

    ctx.save();
    if (petDir < 0) {
      ctx.translate(ox + spriteW / 2, 0);
      ctx.scale(-1, 1);
      ctx.translate(-(ox + spriteW / 2), 0);
    }
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < 22; c++) {
        const ch = rows[r][c];
        if (ch === '.' || !CMAP[ch]) continue;
        ctx.fillStyle = CMAP[ch];
        ctx.fillRect(ox + c * scalePx, oy + r * scalePx, scalePx, scalePx);
      }
    }
    ctx.restore();

    // Sparkles for shiny or stage >= 3
    if (S.shiny || D.SPRITES.SPARKS[stIdx]) {
      const spCol = S.shiny ? '#ffd56b' : D.SPRITES.SPARKS[stIdx];
      ctx.fillStyle = spCol;
      for (let i = 0; i < 3; i++) {
        const sx = ox + ((Math.sin(ts / 400 + i * 2.1) * 0.5 + 0.5) * spriteW);
        const sy = oy + ((Math.cos(ts / 350 + i * 1.7) * 0.5 + 0.5) * spriteH);
        ctx.fillRect(sx, sy, 3, 3);
      }
    }

    // Poops
    for (let i = 0; i < Math.min(4, S.cacas || 0); i++) {
      ctx.font = '16px sans-serif';
      ctx.fillText('💩', 24 + i * 24, cv.height - 20);
    }

    // Floating hearts/text particles
    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
      p.y -= 0.8; p.life--;
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#4cff7a';
      ctx.fillText(p.t, p.x, p.y);
    });

    requestAnimationFrame(renderPetFrame);
  }

  function updateHeader() {
    const lv = lvlFromXp(S.xp);
    const stIdx = stageForLevel(lv);
    const stName = D.SPRITES.STAGES[stIdx][1];
    const pXp = xpForPrev(lv), nXp = xpForNext(lv);
    const xpPct = Math.min(100, Math.max(0, Math.round(((S.xp - pXp) / Math.max(1, nXp - pXp)) * 100)));

    document.getElementById('hdr-coins').textContent = `${fmt(S.monedas)} 🪙`;
    document.getElementById('hdr-lv').textContent = `Nv.${lv}`;
    document.getElementById('lbl-food').textContent = `${Math.round(S.comida)}%`;
    document.getElementById('bar-food').style.width = `${Math.round(S.comida)}%`;
    document.getElementById('lbl-hig').textContent = `${Math.round(S.higiene)}%`;
    document.getElementById('bar-hig').style.width = `${Math.round(S.higiene)}%`;
    document.getElementById('lbl-xp').textContent = `${fmt(S.xp - pXp)}/${fmt(nXp - pXp)}`;
    document.getElementById('bar-xp').style.width = `${xpPct}%`;

    const unlCount = Object.keys(S.unlocked).length;
    let boostTxt = '';
    if (S.xp_boost_fin > nowSec()) {
      const remM = Math.ceil((S.xp_boost_fin - nowSec()) / 60);
      boostTxt = ` · 🧪 Boost XP +60% (${Math.floor(remM/60)}h ${remM%60}m)`;
    }
    document.getElementById('hdr-status-line').textContent = `${stName}${S.shiny ? ' ✨Shiny' : ''} · Logros: ${unlCount}/${D.LOGROS.length}${boostTxt}`;

    const mBar = document.getElementById('active-mission-bar');
    const act = S.expedicion || S.raid_activa || S.historia_activa;
    if (act) {
      const rem = Math.max(0, act.fin - nowSec());
      const hrs = Math.floor(rem / 3600), mins = Math.floor((rem % 3600) / 60), secs = rem % 60;
      const pct = Math.min(100, Math.round(((nowSec() - act.inicio) / Math.max(1, act.fin - act.inicio)) * 100));
      const label = S.historia_activa ? `📖 Historia Cap.${act.cap}` : (S.raid_activa ? `🛡 Raid en curso` : `🗺 Expedición`);
      mBar.textContent = `${label} (${pct}%) · Quedan ${hrs}h ${String(mins).padStart(2,'0')}m ${String(secs).padStart(2,'0')}s`;
      mBar.classList.remove('hidden');
    } else {
      mBar.classList.add('hidden');
    }
  }

  // Care actions
  function feedQuick() {
    if ((S.consumibles.galleta || 0) > 0) {
      S.consumibles.galleta--;
      S.comida = Math.min(100, S.comida + 20);
    } else if (S.monedas >= 30) {
      S.monedas -= 30;
      S.comida = Math.min(100, S.comida + 20);
    } else {
      say('No te quedan galletas ni 30 🪙. ¡Juega minijuegos para ganar monedas!', 4);
      return;
    }
    S.stats.comidas = (S.stats.comidas || 0) + 1;
    eatUntil = Date.now() + 1800; happyUntil = Date.now() + 1800;
    if (Math.random() < 0.25) S.cacas = (S.cacas || 0) + 1;
    snd('comer'); window.AudioFX.vibrate(25);
    particles.push({ x: petX, y: 70, t: '🍖 +20', life: 45 });
    unlock('primera_comida');
    if (S.stats.comidas >= 10) unlock('pacman');
    if (S.stats.comidas >= 25) unlock('exp_comidas_25');
    if (S.stats.comidas >= 50) unlock('tamagotchi');
    if (S.stats.comidas >= 75) unlock('exp_comidas_75');
    if (S.stats.comidas >= 150) unlock('exp_comidas_150');
    if (S.stats.comidas >= 300) unlock('exp_comidas_300');
    const hr = new Date().getHours();
    if (hr < 6) unlock('exp_comida_nocturna');
    const msg = D.PHRASES.FRASES_COMER[Math.floor(Math.random()*D.PHRASES.FRASES_COMER.length)];
    say(msg, 4);
    updateHeader(); saveState();
    if (curTab === 'botin') renderPanel();
  }

  function washDino() {
    S.higiene = Math.min(100, S.higiene + 45);
    S.stats.banos = (S.stats.banos || 0) + 1;
    addXpRaw(5, false);
    happyUntil = Date.now() + 2000;
    snd('comer'); window.AudioFX.vibrate(25);
    particles.push({ x: petX, y: 70, t: '🫧 +45%', life: 45 });
    unlock('exp_banos_1');
    if (S.stats.banos >= 5) unlock('exp_banos_5');
    if (S.stats.banos >= 15) unlock('exp_banos_15');
    if (S.stats.banos >= 50) unlock('exp_banos_50');
    if (S.stats.banos >= 100) unlock('exp_banos_100');
    if (S.higiene >= 99.5) unlock('exp_hig_100');
    say('🛁 ¡Escamas limpias y fresquitas! (+45% Higiene, +5 XP)', 4);
    updateHeader(); saveState();
    if (curTab === 'botin') renderPanel();
  }

  function brushDino() {
    S.higiene = Math.min(100, S.higiene + 28);
    S.stats.cepillados = (S.stats.cepillados || 0) + 1;
    addXpRaw(4, false);
    happyUntil = Date.now() + 1800;
    snd('nota2'); window.AudioFX.vibrate(20);
    particles.push({ x: petX, y: 70, t: '🪥 +28%', life: 45 });
    unlock('exp_cepillo_1');
    if (S.stats.cepillados >= 10) unlock('exp_cepillo_10');
    if (S.stats.cepillados >= 30) unlock('exp_cepillo_30');
    if (S.stats.cepillados >= 75) unlock('exp_cepillo_75');
    if (S.higiene >= 99.5) unlock('exp_hig_100');
    say('🪥 ¡Brillan las escamas del T-Rex! (+28% Higiene)', 4);
    updateHeader(); saveState();
  }

  function mudBath() {
    S.higiene = Math.min(100, S.higiene + 18);
    S.stats.banos_barro = (S.stats.banos_barro || 0) + 1;
    addXpRaw(15, false);
    happyUntil = Date.now() + 2000;
    snd('nota3'); window.AudioFX.vibrate(30);
    particles.push({ x: petX, y: 70, t: '🌋 +15 XP', life: 45 });
    unlock('exp_barro_1');
    if (S.stats.banos_barro >= 10) unlock('exp_barro_10');
    if (S.stats.banos_barro >= 25) unlock('exp_barro_25');
    if (S.stats.banos > 0 && S.stats.cepillados > 0 && S.stats.banos_barro > 0) unlock('exp_hig_combo');
    say('🌋 ¡Baño termal del Cretácico! (+15 XP y +18% Higiene)', 4);
    updateHeader(); saveState();
  }

  function cleanPoops() {
    if ((S.cacas || 0) <= 0) { say('¡Todo limpio! No hay caquitas que recoger.', 3); return; }
    S.stats.cacas_limpiadas = (S.stats.cacas_limpiadas || 0) + S.cacas;
    S.cacas = 0;
    S.higiene = Math.min(100, S.higiene + 15);
    S.monedas += 8;
    snd('moneda'); window.AudioFX.vibrate(25);
    unlock('exp_caca_rapida');
    if (S.stats.cacas_limpiadas >= 50) unlock('exp_caca_50');
    if (S.stats.cacas_limpiadas >= 100) { unlock('exp_caca_100'); unlock('caca_100'); }
    say('🧹 ¡Todo recogido! +8 🪙 y +15% Higiene.', 4);
    updateHeader(); saveState();
  }

  function petCanvasClick() {
    S.stats.clics_mascota = (S.stats.clics_mascota || 0) + 1;
    happyUntil = Date.now() + 1400;
    snd('pop'); window.AudioFX.vibrate(15);
    particles.push({ x: petX + (Math.random()*30 - 15), y: 65, t: '💚', life: 40 });
    if (S.stats.clics_mascota >= 25) unlock('exp_clic_dino_25');
    if (S.stats.clics_mascota >= 50) unlock('clics_mascota_50');
    if (S.stats.clics_mascota >= 100) unlock('exp_clic_dino_100');
    if (S.stats.clics_mascota >= 500) unlock('exp_clic_dino_500');
    if (S.stats.clics_mascota >= 1000) unlock('exp_clic_dino_1000');
    if (S.stats.clics_mascota >= 2500) unlock('exp_clic_dino_2500');
    if (S.stats.clics_mascota >= 10) unlock('exp_app_terminal');
    if (Math.random() < 0.65) {
      const pool = [...D.PHRASES.FRASES_FRIKIS, ...D.PHRASES.FRASES_CARINO, ...D.PHRASES.FRASES_BURLA];
      say(pool[Math.floor(Math.random()*pool.length)], 6);
    }
    updateHeader(); saveState();
  }

  // Modals & Games
  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
    modalOpen = true;
  }
  function closeModal() {
    window.TamagGames.stopActive();
    document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
    modalOpen = false;
  }
  window.__handleBack = function () {
    if (modalOpen) { closeModal(); return true; }
    return false;
  };

  function launchGame(kind, title) {
    openModal(title, '<div id="game-host"></div>');
    const host = document.getElementById('game-host');
    if (!S.stats.juegos_distintos.includes(kind)) S.stats.juegos_distintos.push(kind);
    if (S.stats.juegos_distintos.length >= 4) unlock('exp_app_epic');
    window.TamagGames.launch(kind, { snd }, host, (k, sc, ex) => {
      closeModal();
      S.records[k] = Math.max(S.records[k] || 0, sc || 0);
      let gain = 15, xpGain = 10;
      if (k === 'trampa') { gain = Math.max(0, sc); xpGain = Math.max(5, Math.floor(sc / 10)); if (ex >= 5) unlock('mimico_racha'); }
      else if (k === 'atrapa') { gain = sc * 8; xpGain = sc * 3; unlock('minijuego'); if (sc >= 15) unlock('minijuego_perfecto'); if (sc === 0) unlock('minijuego_cero'); }
      else if (sc > 0) {
        gain = Math.min(450, 20 + sc * (k === 'g2048' || k === 'snake' ? 1 : 28));
        xpGain = Math.min(180, 12 + sc * (k === 'g2048' || k === 'snake' ? 1 : 12));
      }
      const { bon } = combatStats();
      gain = Math.round(gain * (1 + bon.monedas));
      S.monedas += gain;
      addXpRaw(xpGain, false);
      if (k === 'tresenraya' && sc >= 1) unlock('exp_ter_1');
      if (k === 'ppt' && sc >= 1) unlock('exp_ppt_1');
      if (k === 'g2048' && sc >= 1000) unlock('exp_2048_1');
      if (k === 'buscaminas' && sc >= 1) unlock('exp_minas_1');
      if (k === 'adivina' && sc >= 1) unlock('exp_adivina_1');
      if (k === 'reflejos' && sc >= 7) unlock('exp_reflejos_1');
      if (k === 'memoria' && sc >= 1) unlock('exp_memoria_1');
      if (k === 'snake' && sc >= 100) unlock('exp_snake_1');
      if (k === 'blackjack' && sc >= 1) unlock('exp_bj_1');
      if (k === 'poker' && sc > 0) { unlock('exp_poker_1'); if (ex >= 6) unlock('exp_poker_full'); if (ex >= 7) unlock('exp_poker_poker'); }
      if (Object.keys(S.records).filter(rk => S.records[rk] > 0).length >= 10) unlock('exp_minigames_all10');
      snd('moneda');
      say(`🎮 ${title}: +${gain} 🪙 y +${xpGain} XP ganados!`, 5);
      saveState(); updateHeader(); renderPanel();
    });
  }

  // Friend Code & Modo Duelo (1v1 & 2v2 with random Bots)
  function myCard() {
    const { atk, df, bon, lv } = combatStats();
    const at = S.atributos || {};
    return {
      n: S.alias || 'Tamagtrex', lv, e: stageForLevel(lv),
      l: Object.keys(S.unlocked).length, p: S.stats.piso || 1,
      atk: Math.round(atk), df: Math.round(df), hp: Math.round(bon.hp_raid),
      fer: at.ferocidad || 0, agi: at.agilidad || 0, sue: at.suerte || 0
    };
  }
  function makeCode() {
    const json = JSON.stringify(myCard());
    const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return 'TREX1-' + b64;
  }
  function parseCode(raw) {
    const s = (raw || '').trim();
    if (s.startsWith('TREX1-')) {
      let b = s.slice(6).replace(/-/g,'+').replace(/_/g,'/');
      while (b.length % 4) b += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b))));
    }
    throw new Error('Usa un código válido (TREX1-...) de otro jugador o reta al Bot.');
  }

  function runDuel(target, mode) {
    const me = myCard();
    const mkBot = (refLv, role) => ({
      name: `🤖 Bot ${role} ${D.HELPER_NAMES[Math.floor(Math.random()*D.HELPER_NAMES.length)]}`,
      lv: Math.max(1, refLv + Math.floor(Math.random()*3)-1),
      atk: Math.max(6, Math.round(refLv*2.1 + 8 + Math.random()*8)),
      df: Math.max(3, Math.round(refLv*1.4 + 4 + Math.random()*6)),
      hp: Math.max(60, Math.round(80 + refLv*12 + Math.random()*30)),
      maxHp: 0, crit: 0.12
    });
    let rivalCard = null;
    if (target === 'bot') {
      const b = mkBot(me.lv, 'Rival');
      rivalCard = { n: b.name, lv: b.lv, atk: b.atk, df: b.df, hp: b.hp, fer: 2 };
    } else if (typeof target === 'string') {
      try { rivalCard = parseCode(target); }
      catch (err) { say(`✖ ${err.message}`, 4); return; }
      if (rivalCard.n && rivalCard.n !== me.n) S.amigos[rivalCard.n] = rivalCard;
    } else {
      rivalCard = target;
    }

    const toFighter = (c, lbl) => ({
      name: lbl, lv: c.lv || 1, atk: c.atk || 10, df: c.df || 6,
      hp: c.hp || 90, maxHp: c.hp || 90, crit: Math.min(0.45, 0.08 + (c.fer||0)*0.015)
    });
    const teamA = [toFighter(me, `🦖 ${me.n} (Tú)`)];
    const teamB = [toFighter(rivalCard, `🦖 ${rivalCard.n || 'Rival'}`)];
    if (mode === '2v2') {
      const a2 = mkBot(me.lv, 'Aliado'); a2.maxHp = a2.hp;
      const b2 = mkBot(rivalCard.lv || me.lv, 'Rival'); b2.maxHp = b2.hp;
      teamA.push(a2); teamB.push(b2);
    }

    const log = [];
    for (let turn = 1; turn <= 12; turn++) {
      const aAlive = teamA.filter(f => f.hp > 0), bAlive = teamB.filter(f => f.hp > 0);
      if (!aAlive.length || !bAlive.length) break;
      aAlive.forEach(f => {
        const tgt = bAlive.filter(x=>x.hp>0)[Math.floor(Math.random()*bAlive.filter(x=>x.hp>0).length)];
        if (!tgt) return;
        const crit = Math.random() < f.crit;
        let dmg = Math.max(4, Math.round((f.atk*(0.9+Math.random()*0.25) - tgt.df*0.42) * (crit?1.65:1)));
        tgt.hp = Math.max(0, tgt.hp - dmg);
        log.push(`T${turn}: ${f.name} → ${tgt.name} (-${dmg} HP${crit?' 💥':''})`);
      });
      bAlive.filter(x=>x.hp>0).forEach(f => {
        const tgt = aAlive.filter(x=>x.hp>0)[Math.floor(Math.random()*aAlive.filter(x=>x.hp>0).length)];
        if (!tgt) return;
        const crit = Math.random() < f.crit;
        let dmg = Math.max(4, Math.round((f.atk*(0.9+Math.random()*0.25) - tgt.df*0.42) * (crit?1.65:1)));
        tgt.hp = Math.max(0, tgt.hp - dmg);
        log.push(`T${turn}: ${f.name} → ${tgt.name} (-${dmg} HP${crit?' 💥':''})`);
      });
    }
    const aSum = teamA.reduce((s,f)=>s+f.hp,0), bSum = teamB.reduce((s,f)=>s+f.hp,0);
    const win = aSum > bSum ? 'yo' : (bSum > aSum ? 'rival' : 'empate');
    S.stats.duelos_jugados = (S.stats.duelos_jugados || 0) + 1;
    let resTxt = '🤝 Empate técnico.';
    if (win === 'yo') {
      S.stats.duelos_ganados = (S.stats.duelos_ganados || 0) + 1;
      S.monedas += 10; addXpRaw(10, true);
      snd('reto'); window.AudioFX.vibrate(45);
      resTxt = '🏆 ¡Victoria! Ganaste +10 monedas y +10 XP.';
      if (Object.keys(S.amigos || {}).length >= 5) unlock('cinco_amigos');
    } else if (win === 'rival') { snd('susto'); resTxt = `💀 Derrota frente a ${rivalCard.n}.`; }

    S.ultimo_duelo = { mode, rival: rivalCard.n, winner: win, reward: resTxt, log: log.slice(-10) };
    saveState(); updateHeader(); renderPanel();
  }

  // UI Tab Routing & Rendering
  const TABS = [
    ['botin', '🎒 Botín'],
    ['mazmorra', '⚔ Mazmorra'],
    ['historia', '📖 Historia'],
    ['juegos', '🎮 Juegos'],
    ['tienda', '🛒 Tienda'],
    ['taller', '🔧 Taller'],
    ['logros', '🏆 Logros'],
    ['album', '📔 Álbum'],
    ['amigos', '🤝 Duelo'],
    ['ajustes', '⚙ Ajustes'],
  ];

  function renderTabs() {
    const bar = document.getElementById('tab-bar');
    bar.innerHTML = TABS.map(([id, lbl]) =>
      `<button class="tab-btn ${curTab===id?'active':''}" onclick="App.setTab('${id}')">${lbl}</button>`
    ).join('');
  }

  function setTab(id) {
    curTab = id;
    visitedTabs.add(id);
    if (visitedTabs.size >= 6) unlock('exp_app_browser');
    if (id === 'ajustes') unlock('ajustes');
    renderTabs();
    renderPanel();
  }

  function setSub(tab, sub) { curSub[tab] = sub; renderPanel(); }

  function renderPanel() {
    const el = document.getElementById('panel-content');
    const busy = checkBusy();
    const { atk, df, bon, lv } = combatStats();

    if (curTab === 'botin') {
      const c = S.consumibles;
      const counts = {};
      S.botin.forEach(it => counts[it.t] = (counts[it.t] || 0) + 1);
      el.innerHTML = `
        <div class="card">
          <div class="card-title">🍖 Cuidados y Consumibles</div>
          <div class="card-line">Galletas: <b>${c.galleta||0}</b> · Medicina: <b>${c.medicina||0}</b> · Sobres de Cromos: <b>${c.sobre||0}</b></div>
          <div class="card-line acc">🧪 Pociones XP 4h (+60%): <b>${c.pocion_4h||0}</b> · 📜 Pergaminos Atajo: <b>${c.pergamino||0}</b></div>
          <div class="btn-row">
            <button class="btn" onclick="App.useItem('pocion_4h')">🧪 Tomar Poción 4h</button>
            <button class="btn sec" onclick="App.useItem('sobre')">🃏 Abrir Sobre</button>
            <button class="btn gold" onclick="App.useItem('pergamino')">📜 Usar Atajo (50%)</button>
          </div>
        </div>
        <div class="card">
          <div class="card-title">💎 Botín Recolectado (${S.botin.length} objetos)</div>
          <div class="card-line dim">Bronce: ${counts.bronce||0} · Plata: ${counts.plata||0} · Oro: ${counts.oro||0} · Platino: ${counts.platino||0}</div>
          <div class="btn-row">
            <button class="btn gold" onclick="App.sellAllLoot()" ${S.botin.length?'':'disabled'}>🪙 Vender todo el botín</button>
          </div>
          ${S.botin.slice(-15).reverse().map(it=>`<div class="card-line">• [${it.t.toUpperCase()}] ${it.n}</div>`).join('')}
        </div>`;
      return;
    }

    if (curTab === 'mazmorra') {
      const sub = curSub.mazmorra || 'expedicion';
      const subHtml = `<div class="subtabs">
        ${[['expedicion','🗺 Exp.'],['equipo','⚔ Equipo'],['atributos','🧬 Atrib.'],['talentos','🌟 Talentos'],['raid','🛡 Raid'],['bestiario','📕 Bestiario']]
          .map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('mazmorra','${k}')">${t}</button>`).join('')}
      </div>`;

      if (sub === 'expedicion') {
        const durs = D.MAZMORRA.DURACIONES;
        const order = ['rapida_30m', 'corta', 'media', 'larga', 'abismal_8h'];
        el.innerHTML = subHtml + `
          <div class="note">ATQ ${fmt(atk)} · DEF ${fmt(df)} · Piso ${S.stats.piso || 1}/18 · Audiencia ${fmt(S.stats.audiencia || 0)}</div>
          ${order.filter(k=>durs[k]).map(k => {
            const d = durs[k];
            const extra = k==='rapida_30m' ? 'Al volver cuenta un chiste, trae comida y tiene premio difícil.' : (k==='abismal_8h' ? 'Expedición larga de 8 horas con botín masivo.' : `Expedición clásica de ${d[0]} min.`);
            return `<div class="card ${k==='rapida_30m'||k==='abismal_8h'?'gold':''}">
              <div class="card-title">${d[1]} (${d[0]} min)</div>
              <div class="card-line">${extra}</div>
              <div class="card-line acc">Recompensa base: ${d[3][0]}-${d[3][1]} 🪙 · +${d[4]} XP</div>
              <div class="btn-row"><button class="btn" onclick="App.startExp('${k}')" ${busy?'disabled':''}>🗺 Iniciar</button></div>
            </div>`;
          }).join('')}`;
        return;
      }

      if (sub === 'equipo') {
        const slotNames = { arma:'⚔ Arma', armadura:'🛡 Armadura', amuleto:'📿 Amuleto', accesorio:'💍 Accesorio' };
        el.innerHTML = subHtml + D.HUECOS.map(slot => {
          const curId = S.equipo[slot], cur = curId && D.EQUIPO[curId];
          const owned = S.arsenal.filter(id => D.EQUIPO[id] && D.EQUIPO[id][1] === slot);
          return `<div class="card">
            <div class="card-title">${slotNames[slot]}: ${cur ? cur[0] : 'Vacío'}</div>
            <div class="card-line dim">${cur ? `+${cur[2]} ATQ · +${cur[3]} DEF · ${cur[7]}` : 'Sin equipar en esta ranura.'}</div>
            <div class="btn-row">
              ${owned.map(id=>`<button class="btn ${id===curId?'':'sec'}" onclick="App.equip('${slot}','${id}')">${D.EQUIPO[id][0]}</button>`).join('')}
            </div>
          </div>`;
        }).join('');
        return;
      }

      if (sub === 'atributos') {
        el.innerHTML = subHtml + `<div class="note">10 Atributos MMO · ATQ ${fmt(atk)} · DEF ${fmt(df)} · HP ${fmt(bon.hp_raid)} · +${Math.round(bon.xp*100)}% XP</div>` +
          Object.entries(D.ATRIBUTOS_DEF).map(([k, [nm, ic, desc, baseC]]) => {
            const lvl = S.atributos[k] || 0;
            const c1 = Math.round(baseC * Math.pow(1.25, lvl));
            let c5 = 0; for (let i=0;i<5;i++) c5 += Math.round(baseC * Math.pow(1.25, lvl+i));
            return `<div class="card">
              <div class="card-title">${ic} ${nm} · Nivel ${lvl}</div>
              <div class="card-line">${desc}</div>
              <div class="btn-row">
                <button class="btn" onclick="App.upAttr('${k}',1)" ${S.monedas>=c1?'':'disabled'}>+1 (${fmt(c1)} 🪙)</button>
                <button class="btn gold" onclick="App.upAttr('${k}',5)" ${S.monedas>=c5?'':'disabled'}>+5 (${fmt(c5)} 🪙)</button>
              </div>
            </div>`;
          }).join('');
        return;
      }

      if (sub === 'talentos') {
        el.innerHTML = subHtml + Object.entries(D.TALENTOS).map(([tid, [nm, desc, maxL, baseC]]) => {
          const lvT = S.talentos[tid] || 0;
          const cost = lvT >= maxL ? 0 : Math.round(baseC * (D.TALENT_MULT[lvT] || 10));
          return `<div class="card">
            <div class="card-title">🌟 ${nm} (${lvT}/${maxL})</div>
            <div class="card-line">${desc}</div>
            <div class="btn-row">${lvT<maxL ? `<button class="btn" onclick="App.upTalent('${tid}')" ${S.monedas>=cost?'':'disabled'}>Mejorar (${fmt(cost)} 🪙)</button>` : '<span class="card-line acc">✔ Nivel máximo</span>'}</div>
          </div>`;
        }).join('');
        return;
      }

      if (sub === 'raid') {
        const h = S.raid_helper || genHelper();
        el.innerHTML = subHtml + `
          <div class="card">
            <div class="card-title">🤝 Ayudante actual: ${h.nombre}</div>
            <div class="card-line acc">💪 FUE ${h.atributos.fuerza} · 🏃 DES ${h.atributos.destreza} · 🧠 INT ${h.atributos.inteligencia} · ❤ SAL ${h.atributos.salud}</div>
            ${h.habilidades.map(sid=>`<div class="card-line">✦ ${D.HELPER_SKILLS[sid][0]}: ${D.HELPER_SKILLS[sid][1]}</div>`).join('')}
            <div class="btn-row"><button class="btn sec" onclick="App.rerollHelper()" ${busy?'disabled':''}>🎲 Cambiar ayudante</button></div>
          </div>` +
          Object.entries(D.RAID_TIERS).map(([tid, r]) => `
            <div class="card gold">
              <div class="card-title">🛡 ${r[0]} · ${r[1]/60} h (Jefe: ${r[8]})</div>
              <div class="card-line acc">Botín: ${r[6]} objetos, ${r[5]} materiales, ${r[3][0]}-${r[3][1]} 🪙, +${r[4]} XP</div>
              <div class="btn-row"><button class="btn" onclick="App.startRaid('${tid}')" ${busy?'disabled':''}>⚔ ¡Iniciar Raid!</button></div>
            </div>`).join('');
        return;
      }

      if (sub === 'bestiario') {
        el.innerHTML = subHtml + `<div class="note">Piso máximo alcanzado: ${S.stats.piso || 1} / 18 · Expediciones completadas: ${S.stats.exp_ok || 0}</div>`;
        return;
      }
    }

    if (curTab === 'historia') {
      const doneCap = S.historia_cap || 0;
      const nextCapNum = doneCap + 1;
      const expOn = !!S.historia_expansion_unlocked || doneCap >= 20;
      const shownCaps = D.HISTORIA.CAPITULOS.filter(c => c[0] <= (expOn ? 50 : 20));
      el.innerHTML = `
        <div class="note">📖 Modo Historia · Progreso: <b>${doneCap} / 50</b> capítulos (4 horas por viaje)${expOn ? '<br><span style="color:var(--gold)">🔥 EXPANSIÓN DEL MUNDO PERDIDO DESBLOQUEADA (Cap. 21-50)</span>' : '<br>Completa los 20 capítulos para desbloquear la Expansión de +30 capítulos.'}</div>
        ${expOn ? `<div class="card gold"><div class="card-title">🌋 Prólogo de la Expansión</div><div class="card-line">${D.HISTORIA.PROLOGO_EXPANSION}</div></div>` : ''}
        ${shownCaps.map(c => {
          const [num, tit, intro, , , mRw, xpRw, matRw] = c;
          const isDone = num <= doneCap, isNext = num === nextCapNum;
          return `<div class="card ${isDone?'acc':(isNext?'gold':'dim')}">
            <div class="card-title">${isDone?'✔':(isNext?'▶':'🔒')} Capítulo ${num}: ${tit}</div>
            <div class="card-line">${intro}</div>
            <div class="card-line acc">Recompensa: ${mRw} 🪙 · ${xpRw} XP · ${matRw} materiales · 1 cromo</div>
            ${isNext ? `<div class="btn-row"><button class="btn" onclick="App.startHistoria(${num})" ${busy?'disabled':''}>🚀 Emprender capítulo (4 h)</button></div>` : ''}
          </div>`;
        }).join('')}`;
      return;
    }

    if (curTab === 'juegos') {
      const classics = [
        ['atrapa', '🪙 Atrapa Botín', 'Toca los tesoros que caen por la pantalla. Da monedas y botín.', 'atrapa', 'Récord'],
        ['trampa', '🦴 ¿Trampa o Tesoro?', 'Tres reliquias fósiles, una es trampa. Plántate a tiempo.', 'trampa', 'Mejor bote'],
      ];
      const allG = [...D.GAMES.CARDS, ...classics];
      el.innerHTML = allG.map(([kind, title, desc, rkey, rlbl]) => `
        <div class="card">
          <div class="card-title">${title}</div>
          <div class="card-line">${desc}</div>
          <div class="card-line acc">${rlbl}: ${fmt(S.records[kind] || 0)}</div>
          <div class="btn-row"><button class="btn" onclick="App.launchGame('${kind}', '${title.replace(/'/g,"\\'")}')">▶ Jugar</button></div>
        </div>`).join('');
      return;
    }

    if (curTab === 'tienda') {
      const sub = curSub.tienda || 'items';
      const subHtml = `<div class="subtabs">
        ${[['items','🛍 Tienda'],['armeria','⚔ Armería T-Rex'],['packs','💬 Packs Frases'],['banco','🏦 Banco']]
          .map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('tienda','${k}')">${t}</button>`).join('')}
      </div>`;

      if (sub === 'items') {
        el.innerHTML = subHtml + D.TIENDA.ITEMS.map(([id, nm, price, typ, val, desc]) => `
          <div class="card">
            <div class="card-title">${nm} · ${fmt(price)} 🪙</div>
            <div class="card-line">${desc}</div>
            <div class="btn-row"><button class="btn" onclick="App.buyItem('${id}')" ${S.monedas>=price?'':'disabled'}>Comprar</button></div>
          </div>`).join('');
        return;
      }

      if (sub === 'armeria') {
        const secs = [['arma','⚔ Armas T-Rex'],['armadura','🛡 Armaduras T-Rex'],['amuleto','📿 Amuletos T-Rex'],['accesorio','💍 Accesorios T-Rex']];
        el.innerHTML = subHtml + secs.map(([sk, st]) => {
          const items = D.ARSENAL_IDS.filter(id => D.EQUIPO[id][1] === sk);
          return `<div class="note">${st}</div>` + items.map(id => {
            const eq = D.EQUIPO[id], owned = S.arsenal.includes(id), price = eq[5] || 0;
            return `<div class="card ${owned?'acc':''}">
              <div class="card-title">${eq[0]} (${eq[4].toUpperCase()})</div>
              <div class="card-line">+${eq[2]} ATQ · +${eq[3]} DEF · ${eq[7]}</div>
              <div class="btn-row">${owned ? '<span class="card-line acc">✔ Ya en tu Arsenal</span>' : (price>0 ? `<button class="btn" onclick="App.buyGear('${id}')" ${S.monedas>=price?'':'disabled'}>Comprar (${fmt(price)} 🪙)</button>` : '<span class="card-line gold">🌟 Exclusivo de Mazmorra/Historia</span>')}</div>
            </div>`;
          }).join('');
        }).join('');
        return;
      }

      if (sub === 'packs') {
        el.innerHTML = subHtml + Object.entries(D.PHRASES.PACKS).map(([pk, [tit, price, desc]]) => {
          const owned = S.packs.includes(pk);
          return `<div class="card">
            <div class="card-title">${tit} · ${owned?'✔ Comprado':`${fmt(price)} 🪙`}</div>
            <div class="card-line">${desc}</div>
            ${owned?'':`<div class="btn-row"><button class="btn" onclick="App.buyPack('${pk}')" ${S.monedas>=price?'':'disabled'}>Comprar</button></div>`}
          </div>`;
        }).join('');
        return;
      }

      if (sub === 'banco') {
        el.innerHTML = subHtml + `
          <div class="card gold">
            <div class="card-title">🏦 Banco del Cretácico</div>
            <div class="card-line acc">Saldo guardado: ${fmt(S.banco)} 🪙 · Interés semanal base: ${Math.round(D.TIENDA.INTERES*100)}%</div>
            <div class="btn-row">
              <button class="btn" onclick="App.bankMove(100)" ${S.monedas>=100?'':'disabled'}>+100 🪙</button>
              <button class="btn" onclick="App.bankMove(1000)" ${S.monedas>=1000?'':'disabled'}>+1.000 🪙</button>
              <button class="btn sec" onclick="App.bankMove(-100)" ${S.banco>=100?'':'disabled'}>Retirar 100</button>
              <button class="btn gold" onclick="App.bankMove(-S.banco)" ${S.banco>0?'':'disabled'}>Retirar todo</button>
            </div>
          </div>`;
        return;
      }
    }

    if (curTab === 'taller') {
      const mats = S.materiales || {};
      el.innerHTML = `
        <div class="card">
          <div class="card-title">🪨 Tus Materiales</div>
          <div class="card-line">${Object.entries(D.TALLER.MATERIALES).map(([mk, m])=>`${m[1]} ${m[0]}: <b>${mats[mk]||0}</b>`).join(' · ')}</div>
          <div class="btn-row"><button class="btn gold" onclick="App.salvageAllLoot()" ${S.botin.length?'':'disabled'}>🔨 Desguazar todo el botín</button></div>
        </div>` +
        Object.entries(D.TALLER.RECETAS).slice(0, 18).map(([rid, r]) => {
          const [rtype, rtarget, reqMats, cost] = r;
          const canMat = Object.entries(reqMats).every(([mk,q])=>(mats[mk]||0)>=q);
          const name = rtype === 'equipo' ? (D.EQUIPO[rtarget[1]]?.[0] || rid) : (D.TALLER.OBJETOS[rid]?.[0] || rid);
          const reqStr = Object.entries(reqMats).map(([mk,q])=>`${q} ${D.TALLER.MATERIALES[mk]?.[0]||mk}`).join(', ');
          return `<div class="card">
            <div class="card-title">🔧 ${name}</div>
            <div class="card-line dim">Coste: ${reqStr} + ${cost} 🪙</div>
            <div class="btn-row"><button class="btn" onclick="App.craft('${rid}')" ${canMat&&S.monedas>=cost?'':'disabled'}>Forjar</button></div>
          </div>`;
        }).join('');
      return;
    }

    if (curTab === 'logros') {
      const sub = curSub.logros || 'todos';
      const unl = S.unlocked;
      const list = D.LOGROS.filter(x => sub==='todos' || (sub==='ok' ? unl[x[0]] : !unl[x[0]]));
      el.innerHTML = `<div class="subtabs">
        ${[['todos',`Todos (${D.LOGROS.length})`],['ok',`Desbloqueados (${Object.keys(unl).length})`],['lock',`Pendientes (${D.LOGROS.length-Object.keys(unl).length})`]]
          .map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('logros','${k}')">${t}</button>`).join('')}
      </div>` +
      list.slice(0, 120).map(([lid, tier, tit, desc, flav]) => {
        const ok = !!unl[lid];
        return `<div class="card ${ok?'acc':'dim'}">
          <div class="card-title">${ok?'🏆':'🔒'} ${tit} [${tier.toUpperCase()}]</div>
          <div class="card-line">${ok ? desc : 'Logro pendiente — sigue jugando y cuidando a Tamagtrex.'}</div>
          ${ok ? `<div class="card-line dim">${flav}</div>` : ''}
        </div>`;
      }).join('') + (list.length>120 ? `<div class="note">Mostrando los primeros 120 resultados de ${list.length}. Usa los filtros de arriba.</div>` : '');
      return;
    }

    if (curTab === 'album') {
      const crEntries = Object.entries(D.ALBUM.CROMOS);
      const gotCount = crEntries.filter(([k])=>(S.cromos[k]||0)>0).length;
      el.innerHTML = `
        <div class="card">
          <div class="card-title">📝 Notas Jurásicas (${S.notas.length})</div>
          <input id="note-in" class="input" placeholder="Escribe un recordatorio rápido..." />
          <div class="btn-row"><button class="btn" onclick="App.addNote()">💾 Guardar nota</button></div>
          ${S.notas.map((n,i)=>`<div class="card-line" style="display:flex;justify-content:space-between;margin-top:6px"><span>• ${n}</span><button class="btn red" style="padding:2px 8px" onclick="App.delNote(${i})">✖</button></div>`).join('')}
        </div>
        <div class="note">🃏 Álbum de Cromos (${gotCount}/${crEntries.length})</div>` +
        crEntries.map(([id, [nm, rar, , desc]]) => {
          const cnt = S.cromos[id] || 0;
          return `<div class="card ${cnt>0?'gold':'dim'}">
            <div class="card-title">${cnt>0?'★':'❓'} ${cnt>0?nm:'Cromo oculto'} (${rar}) ${cnt>1?`×${cnt}`:''}</div>
            <div class="card-line">${cnt>0?desc:'Consíguelo en Sobres de Tienda, Mazmorra o Modo Historia.'}</div>
          </div>`;
        }).join('');
      return;
    }

    if (curTab === 'amigos') {
      const me = myCard(), code = makeCode();
      const du = S.ultimo_duelo;
      el.innerHTML = `
        <div class="card">
          <div class="card-title">🦖 Tu T-Rex: ${me.n} (Nv.${me.lv})</div>
          <div class="card-line acc">⚔ ATQ ${me.atk} · 🛡 DEF ${me.df} · ❤ HP ${me.hp} · 🔥 FER ${me.fer} · 🏆 ${me.l} logros</div>
          <div class="card-line dim" style="word-break:break-all;margin-top:6px">Código: ${code.slice(0, 48)}...</div>
          <div class="btn-row"><button class="btn" onclick="App.copyCode()">📋 Copiar mi código</button></div>
        </div>
        <div class="card gold">
          <div class="card-title">⚔ Modo Duelo T-Rex (1v1 o 2v2 + Bots)</div>
          <div class="card-line">El vencedor gana <b>+10 monedas</b> y <b>+10 XP</b>. Pega el código de un amigo o reta al Bot:</div>
          <textarea id="duel-in" rows="2" class="textarea" placeholder="Pega código TREX1-... aquí"></textarea>
          <div class="btn-row">
            <button class="btn sec" onclick="App.pasteDuel()">📥 Pegar</button>
            <button class="btn" onclick="App.runDuelCode('1v1')">⚔ 1 vs 1</button>
            <button class="btn gold" onclick="App.runDuelCode('2v2')">⚔⚔ 2 vs 2</button>
          </div>
          <div class="btn-row" style="margin-top:6px">
            <button class="btn sec" onclick="App.runDuel('bot','1v1')">🤖 Bot 1 vs 1</button>
            <button class="btn sec" onclick="App.runDuel('bot','2v2')">🤖🤖 Bot 2 vs 2</button>
          </div>
        </div>
        ${du ? `<div class="card ${du.winner==='yo'?'acc':'red'}">
          <div class="card-title">🏟 Último Duelo (${du.mode}) vs ${du.rival}</div>
          <div class="card-line acc">${du.reward}</div>
          ${du.log.map(l=>`<div class="card-line dim">${l}</div>`).join('')}
        </div>` : ''}`;
      return;
    }

    if (curTab === 'ajustes') {
      el.innerHTML = `
        <div class="card">
          <div class="card-title">🪪 Nombre de cazador</div>
          <input id="alias-in" class="input" value="${S.alias || 'Cazador'}" />
          <div class="btn-row"><button class="btn" onclick="App.saveAlias()">Guardar</button></div>
        </div>
        <div class="card">
          <div class="card-title">📏 Tamaño de T-Rex</div>
          <div class="btn-row">
            ${[[1,'Pequeño'],[2,'Mediano'],[3,'Grande']].map(([v,lbl])=>`<button class="btn ${S.escala===v?'':'sec'}" onclick="App.setScale(${v})">${lbl}</button>`).join('')}
          </div>
        </div>
        <div class="card">
          <div class="card-title">🔊 Volumen retro (${S.volumen}%)</div>
          <input type="range" min="0" max="100" value="${S.volumen}" style="width:100%" onchange="App.setVol(this.value)" />
          <div class="btn-row" style="margin-top:8px">
            <button class="btn sec" onclick="App.toggleWalk()">${S.pasear?'🏃 Paseando (Toca para quieto)':'🧍 Quieto (Toca para pasear)'}</button>
          </div>
        </div>
        <div class="card">
          <div class="card-title">💾 Partida y Copia de Seguridad</div>
          <div class="btn-row">
            <button class="btn" onclick="App.exportBackup()">📤 Exportar JSON</button>
            <button class="btn sec" onclick="App.importBackup()">📥 Importar JSON</button>
          </div>
        </div>
        <div class="card">
          <div class="btn-row" style="margin-top:0">
            <button class="btn" onclick="App.checkUpdates()">🔄 Buscar actualización</button>
          </div>
          <div id="upd-msg" class="card-line dim" style="margin-top:6px"></div>
        </div>
        <div class="footer-credits">
          <div style="font-style:italic;margin-bottom:6px">✨ Agradecimientos a @Nat y su inspiración de "Mordisquitos", porque sin él, no hubiese sido posible mi alocada idea de crear TamaGT-Rex.</div>
          <div style="font-weight:900;font-size:14px">🦖 TamaGT-rex by Plodi · V1.0.0</div>
        </div>`;
    }
  }

  // Public Action Handlers
  return {
    init() {
      loadState();
      renderTabs();
      renderPanel();
      updateHeader();
      document.getElementById('pet-canvas').onclick = petCanvasClick;
      requestAnimationFrame(renderPetFrame);
      setInterval(tick, 2000);
      say('🦖 ¡TamaGT-Rex Android listo! Tócame para jugar o ver frases retro.', 5);
    },
    setTab, setSub, feedQuick, washDino, brushDino, mudBath, cleanPoops, launchGame, closeModal, snd,
    runDuel,
    useItem(id) {
      if ((S.consumibles[id] || 0) <= 0) { say(`No te queda ese objeto. Cómpralo en Tienda.`, 4); return; }
      if (id === 'pocion_4h') {
        S.consumibles.pocion_4h--;
        S.xp_boost_fin = Math.max(nowSec(), S.xp_boost_fin || 0) + 4 * 3600;
        snd('leyenda'); say('🧪 ¡Poción de 4h activada! (+60% XP en Historia, Mazmorras, Raids y Juegos)', 6);
      } else if (id === 'sobre') {
        S.consumibles.sobre--;
        const got = [giveCromo(), giveCromo(), giveCromo()];
        snd('oro'); say(`🃏 Sobre abierto: ${got.join(', ')}`, 5);
      } else if (id === 'pergamino') {
        const act = S.expedicion || S.raid_activa || S.historia_activa;
        if (!act) { say('Solo se usa cuando tienes una aventura en marcha.', 4); return; }
        S.consumibles.pergamino--;
        const rem = Math.max(2, act.fin - nowSec());
        act.fin = nowSec() + Math.floor(rem / 2);
        snd('reto'); say('📜 ¡Pergamino usado! Tiempo restante reducido a la mitad.', 5);
      }
      saveState(); updateHeader(); renderPanel();
    },
    sellAllLoot() {
      let tot = 0;
      S.botin.forEach(it => tot += (D.TALLER.VENTA_BOTIN[it.t] || 4));
      S.botin = []; S.monedas += tot; snd('moneda');
      say(`🪙 Vendido todo el botín por +${fmt(tot)} monedas.`, 4);
      saveState(); updateHeader(); renderPanel();
    },
    startExp(tipo) {
      if (checkBusy()) return;
      const mins = (D.MAZMORRA.DURACIONES[tipo]?.[0]) || 30;
      S.expedicion = { tipo, inicio: nowSec(), fin: nowSec() + mins * 60 };
      snd('nota3'); saveState(); updateHeader(); renderPanel();
    },
    startRaid(tid) {
      if (checkBusy()) return;
      const mins = D.RAID_TIERS[tid][1];
      S.raid_activa = { tipo: tid, helper: S.raid_helper || genHelper(), inicio: nowSec(), fin: nowSec() + mins * 60 };
      snd('nota4'); saveState(); updateHeader(); renderPanel();
    },
    rerollHelper() { S.raid_helper = genHelper(); snd('pop'); saveState(); renderPanel(); },
    startHistoria(num) {
      if (checkBusy()) return;
      S.historia_activa = { cap: num, inicio: nowSec(), fin: nowSec() + D.HISTORIA.STORY_MINUTES * 60 };
      snd('reto'); saveState(); updateHeader(); renderPanel();
    },
    equip(slot, id) { S.equipo[slot] = id; unlock('equipar'); unlock('equipo_1'); if (D.HUECOS.every(h=>S.equipo[h])) unlock('equipo_completo'); snd('nota2'); saveState(); renderPanel(); },
    upAttr(k, steps) {
      const baseC = D.ATRIBUTOS_DEF[k][3], lv = S.atributos[k] || 0;
      let cost = 0; for (let i=0;i<steps;i++) cost += Math.round(baseC * Math.pow(1.25, lv+i));
      if (S.monedas < cost) return;
      S.monedas -= cost; S.atributos[k] = lv + steps;
      unlock('exp_attr_1');
      if (S.atributos[k] >= 10) unlock('exp_attr_10');
      if (S.atributos[k] >= 25) unlock('exp_attr_25');
      snd('oro'); saveState(); updateHeader(); renderPanel();
    },
    upTalent(tid) {
      const t = D.TALENTOS[tid], lv = S.talentos[tid] || 0;
      const cost = Math.round(t[3] * (D.TALENT_MULT[lv] || 10));
      if (S.monedas < cost || lv >= t[2]) return;
      S.monedas -= cost; S.talentos[tid] = lv + 1; snd('oro'); saveState(); updateHeader(); renderPanel();
    },
    buyItem(id) {
      const it = D.TIENDA.ITEMS.find(x=>x[0]===id); if (!it || S.monedas < it[2]) return;
      S.monedas -= it[2]; unlock('compra_1');
      if (it[3] === 'comida') { S.comida = Math.min(100, S.comida + it[4]); snd('comer'); }
      else if (it[3] === 'xp') { addXpRaw(it[4], false); snd('reto'); }
      else if (it[3] === 'medicina') { S.enfermo = false; S.consumibles.medicina = (S.consumibles.medicina||0)+1; snd('comer'); }
      else { S.consumibles[id] = (S.consumibles[id]||0) + 1; snd('moneda'); }
      saveState(); updateHeader(); renderPanel();
    },
    buyGear(id) {
      const eq = D.EQUIPO[id]; if (!eq || S.monedas < eq[5] || S.arsenal.includes(id)) return;
      S.monedas -= eq[5]; S.arsenal.push(id); snd('oro'); saveState(); updateHeader(); renderPanel();
    },
    buyPack(pk) {
      const p = D.PHRASES.PACKS[pk]; if (!p || S.monedas < p[1] || S.packs.includes(pk)) return;
      S.monedas -= p[1]; S.packs.push(pk); unlock('pack_1'); if (S.packs.length >= 4) unlock('pack_todos');
      snd('oro'); saveState(); updateHeader(); renderPanel();
    },
    bankMove(amt) {
      if (amt > 0 && S.monedas >= amt) { S.monedas -= amt; S.banco += amt; unlock('banco_1'); if (S.banco>=10000) unlock('banco_10k'); }
      else if (amt < 0 && S.banco >= -amt) { S.banco += amt; S.monedas -= amt; }
      snd('moneda'); saveState(); updateHeader(); renderPanel();
    },
    salvageAllLoot() {
      S.botin.forEach(it => {
        const drop = D.TALLER.DESGUACE_BOTIN[it.t] || { tornillos: 1 };
        Object.entries(drop).forEach(([mk, q]) => S.materiales[mk] = (S.materiales[mk]||0)+q);
      });
      S.botin = []; snd('nota2'); saveState(); renderPanel();
    },
    craft(rid) {
      const r = D.TALLER.RECETAS[rid]; if (!r) return;
      const [rtype, rtarget, reqMats, cost] = r;
      if (S.monedas < cost || !Object.entries(reqMats).every(([mk,q])=>(S.materiales[mk]||0)>=q)) return;
      S.monedas -= cost;
      Object.entries(reqMats).forEach(([mk,q])=>S.materiales[mk] -= q);
      if (rtype === 'equipo' && !S.arsenal.includes(rtarget[1])) S.arsenal.push(rtarget[1]);
      unlock('taller_1'); snd('oro'); saveState(); updateHeader(); renderPanel();
    },
    addNote() {
      const inp = document.getElementById('note-in'), txt = (inp?.value || '').trim();
      if (!txt) return;
      S.notas.push(txt); S.stats.notas_creadas = (S.stats.notas_creadas||0)+1;
      unlock('nota_1'); if (S.stats.notas_creadas >= 3) unlock('exp_app_notepad');
      if (S.notas.length >= 10) unlock('exp_nota_10');
      snd('nota1'); saveState(); renderPanel();
    },
    delNote(i) { S.notas.splice(i, 1); saveState(); renderPanel(); },
    copyCode() {
      const code = makeCode();
      try {
        if (window.AndroidBridge && window.AndroidBridge.copyText) window.AndroidBridge.copyText(code);
        else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).catch(() => {});
        else {
          const ta = document.createElement('textarea');
          ta.value = code; document.body.appendChild(ta); ta.select();
          document.execCommand('copy'); document.body.removeChild(ta);
        }
      } catch (_) {}
      unlock('exp_app_discord');
      snd('moneda'); say('📋 Código de amigo copiado al portapapeles.', 4);
    },
    async pasteDuel() {
      let t = '';
      try {
        if (window.AndroidBridge && window.AndroidBridge.readClipboard) t = window.AndroidBridge.readClipboard();
        else if (navigator.clipboard && navigator.clipboard.readText) t = await navigator.clipboard.readText();
      } catch (_) {}
      if (!t) t = prompt('Pega aquí el código TREX1-... de tu amigo:') || '';
      const box = document.getElementById('duel-in');
      if (box && t) box.value = t;
    },
    runDuelCode(mode) {
      const val = document.getElementById('duel-in')?.value || '';
      runDuel(val, mode);
    },
    saveAlias() {
      const val = (document.getElementById('alias-in')?.value || '').trim().slice(0, 24);
      if (val) { S.alias = val; unlock('exp_alias_cambio'); snd('nota2'); saveState(); renderPanel(); }
    },
    setScale(v) { S.escala = v; unlock('exp_tamano_cambio'); unlock('exp_app_paint'); snd('pop'); saveState(); renderPanel(); },
    setVol(v) { S.volumen = +v; unlock('exp_app_spotify'); snd('nota2'); saveState(); renderPanel(); },
    toggleWalk() { S.pasear = !S.pasear; unlock('exp_pasear_toggle'); saveState(); renderPanel(); },
    exportBackup() {
      unlock('exportar'); unlock('exp_app_explorer');
      const json = JSON.stringify(S, null, 2);
      if (window.AndroidBridge && window.AndroidBridge.exportBackup) {
        window.AndroidBridge.exportBackup(json);
      } else {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'Tamagtrex_partida.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        snd('reto');
        say('📤 Archivo Tamagtrex_partida.json descargado.', 4);
      }
    },
    importBackup() {
      if (window.AndroidBridge && window.AndroidBridge.importBackup) {
        window.AndroidBridge.importBackup();
        return;
      }
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.onchange = (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const parsed = JSON.parse(String(rd.result || ''));
            if (parsed && typeof parsed.xp === 'number') {
              localStorage.setItem(KEY, JSON.stringify(parsed));
              unlock('importar');
              snd('reto');
              location.reload();
            } else {
              snd('susto'); say('✖ El archivo no es una partida válida.', 4);
            }
          } catch (_) { snd('susto'); say('✖ Error leyendo el JSON.', 4); }
        };
        rd.readAsText(file);
      };
      inp.click();
    },
    async checkUpdates() {
      const msg = document.getElementById('upd-msg');
      if (msg) msg.textContent = 'Buscando en GitHub (laretrocueva/TamaGT-Rex)...';
      if (window.AndroidBridge && window.AndroidBridge.checkUpdates) {
        window.__onUpdateResult = (ok, err, b64) => {
          if (!ok) { if (msg) msg.textContent = `No se pudo comprobar (${err}).`; return; }
          try {
            const rel = JSON.parse(decodeURIComponent(escape(atob(b64))));
            const tag = rel.tag_name || 'V1.0.0';
            if (msg) msg.innerHTML = `Último release encontrado: <b>${tag}</b>. <button class="btn sec" style="padding:3px 8px" onclick="window.AndroidBridge.openUrl('${rel.html_url}')">Ver en GitHub</button>`;
          } catch (_) { if (msg) msg.textContent = 'Respuesta recibida correctamente.'; }
        };
        window.AndroidBridge.checkUpdates();
        return;
      }
      try {
        const resp = await fetch('https://api.github.com/repos/laretrocueva/TamaGT-Rex/releases/latest');
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const rel = await resp.json();
        const tag = rel.tag_name || 'V1.0.0';
        if (msg) msg.innerHTML = `Último release publicado: <b>${tag}</b> · <a href="${rel.html_url}" target="_blank" style="color:var(--acc)">Abrir en GitHub</a>`;
      } catch (e) {
        if (msg) msg.textContent = 'No se pudo conectar con GitHub (prueba con conexión activa).';
      }
    }
  };
})();

window.__onBackupExported = (ok) => { window.App.snd(ok ? 'reto' : 'susto'); };
window.__onBackupImported = (b64) => {
  try {
    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed.xp === 'number') {
      localStorage.setItem('tamagtrex_android_v1', json);
      if (window.AndroidBridge && window.AndroidBridge.saveState) window.AndroidBridge.saveState(json);
      location.reload();
    }
  } catch (_) {}
};

window.addEventListener('DOMContentLoaded', () => window.App.init());
