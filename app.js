window.App = (function () {
  const D = window.TAMAG_DATA;
  const PA = window.PixelArt;
  const KEY = 'tamagtrex_android_v1';
  let S = null;
  let curTab = 'botin';
  let curSub = { mazmorra: 'expedicion', tienda: 'items', logros: 'todos', amigos: 'duelo' };
  let speechTimer = null;
  let toastTimer = null;
  let modalOpen = false;
  let visitedTabs = new Set(['botin']);

  // Pet Canvas & interactive scene state
  let petX = 160, petDir = 1, walkStep = 0, blinkT = 0, happyUntil = 0, eatUntil = 0;
  let particles = [];
  let showerUntil = 0;
  let toyObj = null;       // { kind, x, y, vx, vy, end }
  let surpriseObj = null;  // { kind, x, y, end }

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
      monedas: 500,
      banco: 0,
      comida: 100,
      higiene: 100,
      animo: 70,
      carino: 65,
      tema: 'matrix',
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
      cosmeticos: [],
      ropa_puesta: [],
      equipo: { arma: null, armadura: null, amuleto: null, accesorio: null },
      atributos: attrs,
      talentos: {},
      materiales: {},
      cromos: {},
      album_premios: [],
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
      rpg: null,
      rpg_zelda: null,
      rpg_undertale: null,
      rpg_tactics: null,
      records: {},
      stats: {
        clics_mascota: 0, toques_pantalla: 0, comidas: 0, banos: 0, cepillados: 0,
        banos_barro: 0, cacas_limpiadas: 0, curas: 0, exp_ok: 0, raids_ganadas: 0,
        duelos_jugados: 0, duelos_ganados: 0, chistes_vistos: 0, juegos_pc_seg: 0,
        sesiones_cargando: 0, juegos_distintos: [], notas_creadas: 0, backups: 0,
        primer_inicio: nowSec(), ultimo_tick: nowSec(), dias: 1, ultimo_dia: new Date().toISOString().slice(0, 10),
        piso: 1, audiencia: 0, retos_hoy: {}, reto_fecha: new Date().toISOString().slice(0, 10),
        monedas_gastadas: 0, monedas_ganadas: 0, sobre_abiertos: 0,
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
        if (!Array.isArray(S.cosmeticos)) S.cosmeticos = [];
        if (!Array.isArray(S.ropa_puesta)) S.ropa_puesta = [];
        if (!Array.isArray(S.album_premios)) S.album_premios = [];
      } catch (_) { S = def; }
    } else {
      S = def;
    }
    if (!S.tema || !PA.THEMES[S.tema]) S.tema = 'matrix';
    PA.applyTheme(S.tema);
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
    const ic = PA.imgTag('medal_trofeo', { px: 28, pal: null });
    box.innerHTML = `<div style="display:flex;gap:8px;align-items:center">${ic}<div><div style="font-weight:800;color:var(--acc);font-size:13px">Logro (${tier}): ${title}</div><div style="font-size:11px;color:var(--fg);margin-top:2px">${desc}</div></div></div>`;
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

  function getAlbumFrame() {
    const cr = S.cromos || {};
    const pags = D.ALBUM.PAGINAS || {};
    let done = 0;
    Object.values(pags).forEach(arr => {
      if (Array.isArray(arr) && arr.length && arr.every(k => (cr[k] || 0) > 0)) done++;
    });
    const n = Math.max(done, (S.album_premios || []).length);
    if (n >= 5) return ['👑 Marco Dorado Supremo', '#ffd24c', n];
    if (n >= 3) return ['💎 Marco Cromo Esmeralda', '#00e5ff', n];
    if (n >= 1) return ['🥉 Marco Coleccionista', '#ff9d3b', n];
    return ['Marco Estándar', '#28c755', 0];
  }

  function tick() {
    const now = nowSec();
    const dt = Math.min(3600 * 12, Math.max(0, now - (S.stats.ultimo_tick || now)));
    S.stats.ultimo_tick = now;

    const today = new Date().toISOString().slice(0, 10);
    if (S.stats.ultimo_dia !== today) {
      S.stats.ultimo_dia = today;
      S.stats.dias = (S.stats.dias || 1) + 1;
      if (S.stats.dias >= 30) unlock('frieren');
      if (S.banco > 0) {
        const rate = (D.TIENDA.INTERES || 0.06) + ((S.talentos.banquero || 0) * 0.01);
        const cap = (D.TIENDA.TOPE_INTERES || 500000) + ((S.talentos.banquero || 0) * 250000);
        S.banco += Math.min(cap, Math.round(S.banco * rate / 7));
      }
    }

    const bon = combatStats().bon;
    const red = Math.max(0.25, 1.0 - bon.decay);
    S.comida = Math.max(0, S.comida - (dt * 0.0032 * red));
    S.higiene = Math.max(0, S.higiene - (dt * 0.0014 * red));
    S.animo = Math.max(10, Math.min(100, (S.animo ?? 70) - (dt * 0.0011 * red)));
    S.carino = Math.max(10, Math.min(100, (S.carino ?? 65) - (dt * 0.0009 * red)));
    if (S.comida <= 0) unlock('hambre_cero');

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
        if (dc.charging) { unlock('exp_xbox'); if (S.unlocked.exp_steam) unlock('exp_steam_xbox_combo'); }
      }
    } catch (_) {}

    if (S.expedicion && now >= S.expedicion.fin) finishExpedition();
    if (S.raid_activa && now >= S.raid_activa.fin) finishRaid();
    if (S.historia_activa && now >= S.historia_activa.fin) finishHistoria();

    updateHeader();
    saveState();
  }

  function finishExpedition() {
    const exp = S.expedicion; S.expedicion = null;
    const { bon } = combatStats();
    const isFast = exp.tipo === 'rapida_30m', is8h = exp.tipo === 'abismal_8h';
    const durInfo = D.MAZMORRA.DURACIONES[exp.tipo] || [45, 'Expedición', 3, [80, 160], 45];
    const [lo, hi] = durInfo[3];
    const coins = Math.round((lo + Math.random()*(hi-lo)) * (1 + bon.monedas));
    const xp = Math.round((durInfo[4] || 40) * (1 + bon.xp));
    S.monedas += coins; addXpRaw(xp, false);
    S.stats.exp_ok = (S.stats.exp_ok || 0) + 1;
    S.higiene = Math.max(0, S.higiene - (isFast ? 8 : 16));
    S.stats.audiencia = (S.stats.audiencia || 0) + (is8h ? 900 : 120);
    if (S.stats.audiencia >= 1000) unlock('audiencia_1k');
    if (S.stats.audiencia >= 2000) unlock('exp_app_obs');
    if (S.stats.audiencia >= 50000) unlock('audiencia_50k');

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
      say(`⚡ Caza 30m: +${coins} 🪙 y +2 galletas. 😂 ${joke}`, 8);
    } else {
      say(`🗺 ¡Expedición completada! +${coins} 🪙, +${xp} XP y ${lootCnt} objetos.`, 6);
    }
    unlock('expedicion_1');
    if (S.stats.exp_ok >= 10) unlock('expedicion_10');
    if (S.stats.exp_ok >= 50) unlock('expedicion_50');
    S.stats.piso = Math.min(18, (S.stats.piso || 1) + (is8h ? 2 : 1));
    if (S.stats.piso >= 5) unlock('piso_5');
    if (S.stats.piso >= 10) unlock('piso_10');
    if (S.stats.piso >= 18) { unlock('piso_18'); unlock('jefe_final'); }
    snd('oro');
    if (curTab === 'mazmorra') renderPanel();
  }

  function finishRaid() {
    const r = S.raid_activa; S.raid_activa = null;
    const tier = D.RAID_TIERS[r.tipo] || D.RAID_TIERS.raid_1h;
    const { bon } = combatStats();
    let multCoins = 1 + bon.monedas, multXp = 1 + bon.xp;
    (r.helper?.habilidades || []).forEach(sid => {
      const sk = D.HELPER_SKILLS[sid];
      if (sk && sk[2]) { if (sk[2].monedas_mult) multCoins += sk[2].monedas_mult; if (sk[2].xp_mult) multXp += sk[2].xp_mult; }
    });
    const coins = Math.round((tier[3][0] + Math.random()*(tier[3][1]-tier[3][0])) * multCoins);
    const xp = Math.round(tier[4] * multXp);
    S.monedas += coins; addXpRaw(xp, false);
    const matKeys = Object.keys(D.TALLER.MATERIALES);
    for (let i = 0; i < tier[5]; i++) { const mk = matKeys[Math.floor(Math.random()*matKeys.length)]; S.materiales[mk] = (S.materiales[mk] || 0) + 1; }
    for (let i = 0; i < tier[6]; i++) giveLootItem('oro');
    S.stats.raids_ganadas = (S.stats.raids_ganadas || 0) + 1;
    S.higiene = Math.max(0, S.higiene - 18);
    S.raid_helper = genHelper();
    snd('leyenda');
    say(`🛡 ¡Raid ${tier[0]} ganada con ${r.helper.nombre}! +${coins} 🪙 y +${xp} XP.`, 7);
    if (curTab === 'mazmorra') renderPanel();
  }

  function finishHistoria() {
    const h = S.historia_activa; S.historia_activa = null;
    const cap = D.HISTORIA.CAPITULOS.find(c => c[0] === h.cap);
    if (!cap) return;
    S.historia_cap = Math.max(S.historia_cap || 0, cap[0]);
    const { bon } = combatStats();
    const coins = Math.round(cap[5] * (1 + bon.monedas)), xp = Math.round(cap[6] * (1 + bon.xp));
    S.monedas += coins; addXpRaw(xp, false);
    const matKeys = Object.keys(D.TALLER.MATERIALES);
    for (let i = 0; i < cap[7]; i++) { const mk = matKeys[Math.floor(Math.random()*matKeys.length)]; S.materiales[mk] = (S.materiales[mk] || 0) + 1; }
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
  const FUJI_PAL = { K: '#101812', W: '#f5f9ff', C: '#b8cde8', R: '#ff6b57', M: '#2b4434', D: '#192920', G: '#28c755', g: '#174d28', E: '#4cff7a' };

  function renderPetFrame(ts) {
    const cv = document.getElementById('pet-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const th = PA.THEMES[S.tema] || PA.THEMES.matrix;
    ctx.fillStyle = th.bg || '#0b120d';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = th.bg2 || '#15291a';
    ctx.fillRect(0, cv.height - 16, cv.width, 16);
    ctx.fillStyle = th.accent || '#28c755';
    ctx.fillRect(0, cv.height - 16, cv.width, 2);

    const scalePx = (S.escala === 1 ? 3 : (S.escala === 3 ? 5 : 4));

    if (checkBusy()) {
      // Dynamic Mount Fuji + stars/weather
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#c8e6ff' : th.accent;
        const sx = 25 + ((i * 53 + Math.floor(ts / 600)) % (cv.width - 50));
        const sy = 14 + (i * 19) % 40;
        ctx.fillRect(sx, sy, 2, 2);
      }
      const fW = 22 * scalePx, fH = FUJI_ART.length * scalePx;
      const fx = Math.round((cv.width - fW) / 2), fy = Math.round(cv.height - 16 - fH);
      for (let r = 0; r < FUJI_ART.length; r++) for (let c = 0; c < 22; c++) {
        const ch = FUJI_ART[r][c];
        if (ch !== '.' && FUJI_PAL[ch]) { ctx.fillStyle = FUJI_PAL[ch]; ctx.fillRect(fx + c * scalePx, fy + r * scalePx, scalePx, scalePx); }
      }
      ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = th.accent; ctx.textAlign = 'center';
      const act = S.historia_activa || S.raid_activa || S.expedicion;
      const tag = S.historia_activa ? 'HISTORIA' : (S.raid_activa ? 'RAID' : 'EXPEDICIÓN');
      const finD = act?.fin ? new Date(act.fin * 1000) : null;
      const hhmm = finD ? `${String(finD.getHours()).padStart(2,'0')}:${String(finD.getMinutes()).padStart(2,'0')}` : '';
      ctx.fillText(`🗻 ${tag} ${hhmm}`, cv.width / 2, Math.max(14, fy - 4));
      requestAnimationFrame(renderPetFrame);
      return;
    }

    const lv = lvlFromXp(S.xp), stIdx = stageForLevel(lv);
    const pal = S.shiny ? D.SPRITES.SHINY[stIdx] : D.SPRITES.STAGES[stIdx][2];
    const gridTmpl = stIdx <= 0 ? D.SPRITES.EGG_CLOSED : (stIdx === 1 ? D.SPRITES.BABY_CLOSED : (stIdx === 2 ? D.SPRITES.RAPTOR_CLOSED : (stIdx <= 5 ? D.SPRITES.TREX_BASE : D.SPRITES.TREX_SPINED)));

    blinkT = (blinkT + 1) % 95;
    const eyesKey = (Date.now() < happyUntil) ? 'happy' : (blinkT > 90 ? 'closed' : 'open');
    const ep = D.SPRITES.EYE_PATCH[eyesKey] || D.SPRITES.EYE_PATCH.open;
    const mouthOpen = Date.now() < eatUntil || Date.now() < happyUntil;
    const mt = mouthOpen ? (stIdx >= 3 ? 'TTTT' : 'RRRR') : (stIdx >= 3 ? 'KKKK' : 'bbbb');
    const mt2 = mouthOpen ? (stIdx >= 3 ? 'RLLR' : 'LLLL') : 'BBBB';

    if (toyObj && Date.now() < toyObj.end) {
      petDir = toyObj.x >= petX ? 1 : -1;
      petX += petDir * 1.8;
      toyObj.x += toyObj.vx; toyObj.y += toyObj.vy; toyObj.vy += 0.35;
      if (toyObj.x < 18 || toyObj.x > cv.width - 18) toyObj.vx = -toyObj.vx;
      if (toyObj.y > cv.height - 24) { toyObj.y = cv.height - 24; toyObj.vy = -Math.abs(toyObj.vy) * 0.72; }
    } else {
      toyObj = null;
      if (S.pasear) {
        petX += petDir * 0.7;
        if (petX > 250) petDir = -1;
        if (petX < 70) petDir = 1;
        walkStep = (walkStep + 1) % 24;
      }
    }
    const f0 = walkStep < 12 ? 'KKK' : '.KK', f1 = walkStep < 12 ? '.KK' : 'KKK';
    const rows = gridTmpl.map(line => line.replace('{EL}', ep[0]).replace('{EL2}', ep[1]).replace('{ER}', ep[0]).replace('{ER2}', ep[1]).replace('{MT}', mt).replace('{MT2}', mt2).replace('{F0}', f0).replace('{F1}', f1).padEnd(22, '.').slice(0, 22));
    const spriteW = 22 * scalePx, spriteH = rows.length * scalePx;
    const bounce = (Date.now() < happyUntil) ? Math.abs(Math.sin(ts / 90)) * 8 : (walkStep < 12 ? 0 : 1);
    const ox = Math.round(petX - spriteW / 2), oy = Math.round(cv.height - 16 - spriteH - bounce);

    const CMAP = { K: '#121216', W: '#ffffff', P: '#192a1e', T: '#fff9e6', R: '#d94848', L: '#8a2323', B: pal.B, b: pal.b, H: pal.H, G: pal.G, g: pal.g };
    ctx.save();
    if (petDir < 0) { ctx.translate(ox + spriteW / 2, 0); ctx.scale(-1, 1); ctx.translate(-(ox + spriteW / 2), 0); }
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < 22; c++) {
      const ch = rows[r][c]; if (ch !== '.' && CMAP[ch]) { ctx.fillStyle = CMAP[ch]; ctx.fillRect(ox + c * scalePx, oy + r * scalePx, scalePx, scalePx); }
    }
    ctx.restore();

    // Draw equipped pixel wearables on the dino!
    (S.ropa_puesta || []).forEach(wid => PA.drawWearable(ctx, wid, ox, oy, scalePx, petDir));

    if (toyObj) PA.drawSpriteCanvas(ctx, toyObj.kind === 'pelota' ? 'trex' : 'raptor', toyObj.x, toyObj.y, 1.4, false);

    if (surpriseObj && Date.now() < surpriseObj.end) {
      surpriseObj.y = Math.min(cv.height - 34, surpriseObj.y + 0.6);
      ctx.font = '20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(surpriseObj.kind === 'meteorito' ? '☄' : '🎁', surpriseObj.x, surpriseObj.y);
    } else surpriseObj = null;

    if (Date.now() < showerUntil) {
      ctx.fillStyle = '#00e5ff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🧼 ¡Desliza el dedo para enjabonar!', cv.width / 2, 16);
    }

    if (S.shiny || D.SPRITES.SPARKS[stIdx]) {
      const spCol = S.shiny ? '#ffd56b' : D.SPRITES.SPARKS[stIdx]; ctx.fillStyle = spCol;
      for (let i = 0; i < 3; i++) ctx.fillRect(ox + ((Math.sin(ts/400+i*2.1)*0.5+0.5)*spriteW), oy + ((Math.cos(ts/350+i*1.7)*0.5+0.5)*spriteH), 3, 3);
    }
    for (let i = 0; i < Math.min(4, S.cacas || 0); i++) { ctx.font = '16px sans-serif'; ctx.fillText('💩', 24 + i * 24, cv.height - 20); }

    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => { p.y -= 0.8; p.life--; ctx.font = '13px sans-serif'; ctx.fillStyle = th.accent; ctx.fillText(p.t, p.x, p.y); });
    requestAnimationFrame(renderPetFrame);
  }

  function updateHeader() {
    const lv = lvlFromXp(S.xp), stIdx = stageForLevel(lv), stName = D.SPRITES.STAGES[stIdx][1];
    const pXp = xpForPrev(lv), nXp = xpForNext(lv);
    const xpPct = Math.min(100, Math.max(0, Math.round(((S.xp - pXp) / Math.max(1, nXp - pXp)) * 100)));
    const logo = document.getElementById('hdr-logo');
    if (logo && !logo.dataset.set) { logo.src = PA.iconUrl('rpg:trex', { scale: 2 }); logo.dataset.set = '1'; }

    document.getElementById('hdr-coins').textContent = `${fmt(S.monedas)} 🪙`;
    document.getElementById('hdr-lv').textContent = `Nv.${lv}`;
    document.getElementById('lbl-food').textContent = `${Math.round(S.comida)}%`;
    document.getElementById('bar-food').style.width = `${Math.round(S.comida)}%`;
    document.getElementById('lbl-hig').textContent = `${Math.round(S.higiene)}%`;
    document.getElementById('bar-hig').style.width = `${Math.round(S.higiene)}%`;
    document.getElementById('lbl-mood').textContent = `${Math.round(S.animo ?? 70)}%`;
    document.getElementById('bar-mood').style.width = `${Math.round(S.animo ?? 70)}%`;
    document.getElementById('lbl-love').textContent = `${Math.round(S.carino ?? 65)}%`;
    document.getElementById('bar-love').style.width = `${Math.round(S.carino ?? 65)}%`;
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

  // Care actions & interactive scenes
  function feedQuick() {
    if ((S.consumibles.galleta || 0) > 0) { S.consumibles.galleta--; S.comida = Math.min(100, S.comida + 20); }
    else if (S.monedas >= 30) { S.monedas -= 30; S.comida = Math.min(100, S.comida + 20); }
    else { say('No te quedan galletas ni 30 🪙.', 4); return; }
    S.stats.comidas = (S.stats.comidas || 0) + 1; S.animo = Math.min(100, (S.animo??70)+4);
    eatUntil = Date.now() + 1800; happyUntil = Date.now() + 1800;
    if (Math.random() < 0.25) S.cacas = (S.cacas || 0) + 1;
    snd('comer'); window.AudioFX.vibrate(25);
    particles.push({ x: petX, y: 70, t: '🍖 +20', life: 45 });
    unlock('primera_comida');
    if (S.stats.comidas >= 10) unlock('pacman');
    if (S.stats.comidas >= 50) unlock('tamagotchi');
    say(D.PHRASES.FRASES_COMER[Math.floor(Math.random()*D.PHRASES.FRASES_COMER.length)], 4);
    updateHeader(); saveState(); if (curTab === 'botin') renderPanel();
  }

  function startShower() {
    showerUntil = Date.now() + 8000;
    washDino();
    say('🧼 ¡Ducha interactiva! Desliza el dedo por el dinosaurio para sacar más espuma.', 5);
  }

  function washDino() {
    S.higiene = Math.min(100, S.higiene + 45); S.stats.banos = (S.stats.banos || 0) + 1;
    S.animo = Math.min(100, (S.animo??70)+6); addXpRaw(5, false); happyUntil = Date.now() + 2000;
    snd('comer'); window.AudioFX.vibrate(25);
    particles.push({ x: petX, y: 70, t: '🫧 +45%', life: 45 });
    unlock('exp_banos_1'); if (S.higiene >= 99.5) unlock('exp_hig_100');
    updateHeader(); saveState(); if (curTab === 'botin') renderPanel();
  }

  function brushDino() {
    S.higiene = Math.min(100, S.higiene + 28); S.stats.cepillados = (S.stats.cepillados || 0) + 1;
    S.carino = Math.min(100, (S.carino??65)+5); addXpRaw(4, false); happyUntil = Date.now() + 1800;
    snd('nota2'); particles.push({ x: petX, y: 70, t: '🪥 +28%', life: 45 });
    unlock('exp_cepillo_1'); say('🪥 ¡Brillan las escamas del T-Rex! (+28% Higiene)', 4);
    updateHeader(); saveState();
  }

  function mudBath() {
    S.higiene = Math.min(100, S.higiene + 18); S.stats.banos_barro = (S.stats.banos_barro || 0) + 1;
    addXpRaw(15, false); happyUntil = Date.now() + 2000; snd('nota3');
    particles.push({ x: petX, y: 70, t: '🌋 +15 XP', life: 45 });
    unlock('exp_barro_1'); say('🌋 ¡Baño termal! (+15 XP y +18% Higiene)', 4);
    updateHeader(); saveState();
  }

  function cleanPoops() {
    if ((S.cacas || 0) <= 0) { say('¡Todo limpio!', 3); return; }
    S.stats.cacas_limpiadas = (S.stats.cacas_limpiadas || 0) + S.cacas; S.cacas = 0;
    S.higiene = Math.min(100, S.higiene + 15); S.monedas += 8; snd('moneda');
    unlock('exp_caca_rapida'); say('🧹 ¡Todo recogido! +8 🪙.', 4); updateHeader(); saveState();
  }

  function throwToy(kind) {
    toyObj = { kind, x: 40 + Math.random() * 240, y: 30, vx: (Math.random() < 0.5 ? -3 : 3), vy: 1, end: Date.now() + 6500 };
    S.animo = Math.min(100, (S.animo ?? 70) + 8); S.carino = Math.min(100, (S.carino ?? 65) + 5);
    addXpRaw(6, false); snd('salto');
    say(kind === 'pelota' ? '⚽ ¡Tamagtrex persigue la pelota!' : '🦴 ¡Tamagtrex atrapa el hueso!', 4);
    updateHeader(); saveState();
  }

  function triggerSurprise() {
    const kind = Math.random() < 0.5 ? 'meteorito' : 'sobre';
    surpriseObj = { kind, x: 50 + Math.random() * 220, y: 18, end: Date.now() + 9000 };
    snd('nota4');
    say(kind === 'meteorito' ? '☄ ¡Meteorito de regalos! Toca encima en el escenario.' : '🎁 ¡Entrega especial cayendo! Tócalo en el escenario.', 5);
  }

  function petCanvasTouch(ev, isDrag) {
    const cv = document.getElementById('pet-canvas');
    if (cv && (ev.clientX !== undefined || ev.touches)) {
      const pt = ev.touches ? ev.touches[0] : ev;
      const r = cv.getBoundingClientRect();
      const cx = (pt.clientX - r.left) * (cv.width / r.width), cy = (pt.clientY - r.top) * (cv.height / r.height);
      if (Date.now() < showerUntil) {
        S.higiene = Math.min(100, S.higiene + 2);
        particles.push({ x: cx, y: cy, t: '🫧', life: 25 });
        if (!isDrag) snd('pop');
        updateHeader(); return;
      }
      if (!isDrag && surpriseObj && Math.hypot(cx - surpriseObj.x, cy - surpriseObj.y) < 34) {
        surpriseObj = null; S.monedas += 45; const cr = giveCromo(); addXpRaw(18, false); snd('leyenda');
        say(`🎁 ¡Sorpresa atrapada! +45 🪙, +18 XP y cromo «${cr}»!`, 6); updateHeader(); saveState(); return;
      }
    }
    if (isDrag) return;
    S.stats.clics_mascota = (S.stats.clics_mascota || 0) + 1;
    S.carino = Math.min(100, (S.carino ?? 65) + 3);
    happyUntil = Date.now() + 1400; snd('pop'); window.AudioFX.vibrate(15);
    particles.push({ x: petX + (Math.random()*30 - 15), y: 65, t: '💚', life: 40 });
    if (S.stats.clics_mascota >= 50) unlock('clics_mascota_50');
    if (Math.random() < 0.65) {
      const pool = [...D.PHRASES.FRASES_FRIKIS, ...D.PHRASES.FRASES_CARINO, ...D.PHRASES.FRASES_BURLA];
      say(pool[Math.floor(Math.random()*pool.length)], 6);
    }
    updateHeader(); saveState();
  }

  // Modals, Minigames & 4 RPGs
  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
    modalOpen = true;
  }
  function closeModal() {
    if (window.TamagGames) window.TamagGames.stopActive();
    if (window.TamagRPG) window.TamagRPG.stopActive();
    document.getElementById('modal-overlay').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
    modalOpen = false;
    saveState(); updateHeader(); renderPanel();
  }
  window.__handleBack = function () { if (modalOpen) { closeModal(); return true; } return false; };

  function launchGame(kind, title) {
    openModal(title, '<div id="game-host"></div>');
    const host = document.getElementById('game-host');
    if (kind.startsWith('rpg')) {
      window.TamagRPG.launch(kind, S, D, { snd, addXp: (n) => addXpRaw(n, false) }, host, () => { saveState(); updateHeader(); });
      return;
    }
    if (!S.stats.juegos_distintos.includes(kind)) S.stats.juegos_distintos.push(kind);
    window.TamagGames.launch(kind, { snd }, host, (k, sc, ex) => {
      closeModal();
      S.records[k] = Math.max(S.records[k] || 0, sc || 0);
      let gain = 15, xpGain = 10;
      if (k === 'trampa') { gain = Math.max(0, sc); xpGain = Math.max(5, Math.floor(sc / 10)); }
      else if (k === 'atrapa') { gain = sc * 8; xpGain = sc * 3; unlock('minijuego'); }
      else if (sc > 0) { gain = Math.min(450, 20 + sc * (k === 'g2048' || k === 'snake' ? 1 : 28)); xpGain = Math.min(180, 12 + sc * 10); }
      const { bon } = combatStats(); gain = Math.round(gain * (1 + bon.monedas));
      S.monedas += gain; addXpRaw(xpGain, false); S.animo = Math.min(100, (S.animo??70)+5);
      snd('moneda'); say(`🎮 ${title}: +${gain} 🪙 y +${xpGain} XP ganados!`, 5);
      saveState(); updateHeader(); renderPanel();
    });
  }

  // Friend Code & Modo Duelo
  function myCard() {
    const { atk, df, bon, lv } = combatStats(), at = S.atributos || {};
    return { n: S.alias || 'Tamagtrex', lv, e: stageForLevel(lv), l: Object.keys(S.unlocked).length, p: S.stats.piso || 1, atk: Math.round(atk), df: Math.round(df), hp: Math.round(bon.hp_raid), fer: at.ferocidad || 0 };
  }
  function makeCode() {
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(myCard())))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return 'TREX1-' + b64;
  }
  function parseCode(raw) {
    const s = (raw || '').trim();
    if (s.startsWith('TREX1-')) {
      let b = s.slice(6).replace(/-/g,'+').replace(/_/g,'/'); while (b.length % 4) b += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b))));
    }
    throw new Error('Usa un código válido (TREX1-...).');
  }
  function runDuel(target, mode) {
    const me = myCard();
    const mkBot = (refLv, role) => ({ name: `🤖 Bot ${role}`, lv: refLv, atk: Math.round(refLv*2.1 + 10), df: Math.round(refLv*1.4 + 5), hp: Math.round(80 + refLv*12), crit: 0.12 });
    let rivalCard = target === 'bot' ? mkBot(me.lv, 'Rival') : null;
    if (target !== 'bot' && typeof target === 'string') {
      try { rivalCard = parseCode(target); } catch (err) { say(`✖ ${err.message}`, 4); return; }
      if (rivalCard.n && rivalCard.n !== me.n) S.amigos[rivalCard.n] = rivalCard;
    }
    const toF = (c, l) => ({ name: l, atk: c.atk || 10, df: c.df || 6, hp: c.hp || 90, crit: 0.14 });
    const teamA = [toF(me, `🦖 ${me.n}`)], teamB = [toF(rivalCard, `🦖 ${rivalCard.n || 'Rival'}`)];
    if (mode === '2v2') { teamA.push(mkBot(me.lv, 'Aliado')); teamB.push(mkBot(me.lv, 'Rival')); }
    const log = [];
    for (let t = 1; t <= 12; t++) {
      const aA = teamA.filter(f=>f.hp>0), bA = teamB.filter(f=>f.hp>0); if (!aA.length||!bA.length) break;
      aA.forEach(f=>{ const tg=bA[0]; const d=Math.max(4,Math.round(f.atk-tg.df*0.42)); tg.hp=Math.max(0,tg.hp-d); log.push(`T${t}: ${f.name} → ${tg.name} (-${d})`); });
      bA.filter(x=>x.hp>0).forEach(f=>{ const tg=aA[0]; const d=Math.max(4,Math.round(f.atk-tg.df*0.42)); tg.hp=Math.max(0,tg.hp-d); log.push(`T${t}: ${f.name} → ${tg.name} (-${d})`); });
    }
    const win = teamA.reduce((s,f)=>s+f.hp,0) >= teamB.reduce((s,f)=>s+f.hp,0) ? 'yo' : 'rival';
    let resTxt = '💀 Derrota.'; if (win === 'yo') { S.monedas += 10; addXpRaw(10, true); snd('reto'); resTxt = '🏆 ¡Victoria! +10 monedas y +10 XP.'; } else snd('susto');
    S.ultimo_duelo = { mode, rival: rivalCard.n || 'Rival', winner: win, reward: resTxt, log: log.slice(-10) };
    saveState(); updateHeader(); renderPanel();
  }

  // Unified Pixel-Art Card Builder across ALL menus!
  function cardHtml(cls, title, bodyHtml, iconOpt) {
    const o = iconOpt || {};
    const spec = o.key ? { key: o.key, pal: o.pal, slot: o.slot, cat: o.cat } : PA.resolveCardKey(curTab, title, o.tier);
    const img = PA.imgTag(spec.key, { px: 32, scale: 3, slot: spec.slot, cat: spec.cat, pal: spec.pal });
    return `<div class="card ${cls || ''}">
      <div class="card-flex">
        <div class="card-icon-wrap">${img}</div>
        <div class="card-body">
          <div class="card-title">${title}</div>
          ${bodyHtml}
        </div>
      </div>
    </div>`;
  }

  const TABS = [
    ['botin', '🎒 Botín'],
    ['mazmorra', '⚔ Mazmorra'],
    ['historia', '📖 Historia'],
    ['juegos', '🌌 Juegos & RPG'],
    ['tienda', '🛒 Tienda'],
    ['taller', '🔧 Taller'],
    ['logros', '🏆 Logros'],
    ['album', '🃏 Álbum'],
    ['notas', '📝 Notas'],
    ['datos', '📊 Datos'],
    ['amigos', '🤝 Duelo'],
    ['ajustes', '⚙ Ajustes'],
  ];

  function renderTabs() {
    document.getElementById('tab-bar').innerHTML = TABS.map(([id, lbl]) =>
      `<button class="tab-btn ${curTab===id?'active':''}" onclick="App.setTab('${id}')">${lbl}</button>`
    ).join('');
  }
  function setTab(id) {
    curTab = id; visitedTabs.add(id); if (visitedTabs.size >= 6) unlock('exp_app_browser');
    if (id === 'ajustes') unlock('ajustes');
    renderTabs(); renderPanel();
  }
  function setSub(tab, sub) { curSub[tab] = sub; renderPanel(); }

  function renderPanel() {
    const el = document.getElementById('panel-content');
    const busy = checkBusy();
    const { atk, df, bon } = combatStats();

    if (curTab === 'botin') {
      const c = S.consumibles, counts = {};
      S.botin.forEach(it => counts[it.t] = (counts[it.t] || 0) + 1);
      const cosmeticsOwned = S.cosmeticos || [];
      el.innerHTML =
        cardHtml('acc', `🛁 Higiene y Escenario (${Math.round(S.higiene)}%)`,
          `<div class="card-line">Usa la ducha táctil deslizando el dedo por el dino o lánzale juguetes.</div>
           <div class="btn-row">
             <button class="btn" onclick="App.startShower()">🧼 Ducha táctil</button>
             <button class="btn gold" onclick="App.throwToy('hueso')">🦴 Hueso</button>
             <button class="btn gold" onclick="App.throwToy('pelota')">⚽ Pelota</button>
           </div>`, { key: 'ducha' }) +
        (cosmeticsOwned.length ? cardHtml('gold', `🎩 Cosméticos T-Rex (${(S.ropa_puesta||[]).length} puestos)`,
          `<div class="btn-row">${PA.COSMETIC_ITEMS.filter(([id])=>cosmeticsOwned.includes(id)).map(([id, nm])=>{
            const on = (S.ropa_puesta||[]).includes(id);
            return `<button class="btn ${on?'':'sec'}" onclick="App.toggleCosmetic('${id}')">${on?'✔ ':''}${nm}</button>`;
          }).join('')}</div>`, { key: 'ropa' }) : '') +
        cardHtml('', '🍖 Consumibles y Boosts',
          `<div class="card-line">Galletas: <b>${c.galleta||0}</b> · Medicina: <b>${c.medicina||0}</b> · Sobres: <b>${c.sobre||0}</b></div>
           <div class="card-line acc">🧪 Pociones XP 4h: <b>${c.pocion_4h||0}</b> · 📜 Atajos: <b>${c.pergamino||0}</b></div>
           <div class="btn-row">
             <button class="btn" onclick="App.useItem('pocion_4h')">🧪 Poción 4h</button>
             <button class="btn sec" onclick="App.useItem('sobre')">🃏 Abrir Sobre</button>
             <button class="btn gold" onclick="App.useItem('pergamino')">📜 Atajo (50%)</button>
           </div>`, { key: 'pocion_4h' }) +
        cardHtml('gold', `💎 Botín Recolectado (${S.botin.length})`,
          `<div class="card-line dim">Bronce: ${counts.bronce||0} · Plata: ${counts.plata||0} · Oro: ${counts.oro||0}</div>
           <div class="btn-row"><button class="btn gold" onclick="App.sellAllLoot()" ${S.botin.length?'':'disabled'}>🪙 Vender todo</button></div>
           ${S.botin.slice(-10).reverse().map(it=>`<div class="card-line">• [${it.t.toUpperCase()}] ${it.n}</div>`).join('')}`, { key: 'caja' });
      return;
    }

    if (curTab === 'mazmorra') {
      const sub = curSub.mazmorra || 'expedicion';
      const subHtml = `<div class="subtabs">${[['expedicion','🗺 Exp.'],['equipo','⚔ Equipo'],['atributos','🧬 Atrib.'],['talentos','🌟 Talentos'],['raid','🛡 Raid'],['bestiario','📕 Bestiario']].map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('mazmorra','${k}')">${t}</button>`).join('')}</div>`;
      if (sub === 'expedicion') {
        const order = ['rapida_30m', 'corta', 'media', 'larga', 'abismal_8h'];
        el.innerHTML = subHtml + `<div class="note">ATQ ${fmt(atk)} · DEF ${fmt(df)} · Piso ${S.stats.piso||1}/18</div>` +
          order.filter(k=>D.MAZMORRA.DURACIONES[k]).map(k => {
            const d = D.MAZMORRA.DURACIONES[k];
            return cardHtml(k==='rapida_30m'||k==='abismal_8h'?'gold':'', `${d[1]} (${d[0]} min)`,
              `<div class="card-line acc">Premio: ${d[3][0]}-${d[3][1]} 🪙 · +${d[4]} XP</div>
               <div class="btn-row"><button class="btn" onclick="App.startExp('${k}')" ${busy?'disabled':''}>🗺 Iniciar</button></div>`);
          }).join('');
        return;
      }
      if (sub === 'equipo') {
        el.innerHTML = subHtml + D.HUECOS.map(slot => {
          const curId = S.equipo[slot], cur = curId && D.EQUIPO[curId];
          const owned = S.arsenal.filter(id => D.EQUIPO[id]?.[1] === slot);
          return cardHtml(cur?'acc':'', `${slot.toUpperCase()}: ${cur ? cur[0] : 'Vacío'}`,
            `<div class="card-line dim">${cur ? `+${cur[2]} ATQ · +${cur[3]} DEF · ${cur[7]}` : 'Sin equipar.'}</div>
             <div class="btn-row">${owned.map(id=>`<button class="btn ${id===curId?'':'sec'}" onclick="App.equip('${slot}','${id}')">${D.EQUIPO[id][0]}</button>`).join('')}</div>`,
            { key: curId || slot, slot });
        }).join('');
        return;
      }
      if (sub === 'atributos') {
        el.innerHTML = subHtml + Object.entries(D.ATRIBUTOS_DEF).map(([k, [nm, ic, desc, baseC]]) => {
          const lvA = S.atributos[k] || 0, c1 = Math.round(baseC * Math.pow(1.25, lvA));
          let c5 = 0; for(let i=0;i<5;i++) c5 += Math.round(baseC * Math.pow(1.25, lvA+i));
          return cardHtml('', `${ic} ${nm} · Nivel ${lvA}`, `<div class="card-line">${desc}</div>
            <div class="btn-row"><button class="btn" onclick="App.upAttr('${k}',1)" ${S.monedas>=c1?'':'disabled'}>+1 (${fmt(c1)} 🪙)</button><button class="btn gold" onclick="App.upAttr('${k}',5)" ${S.monedas>=c5?'':'disabled'}>+5 (${fmt(c5)} 🪙)</button></div>`);
        }).join('');
        return;
      }
      if (sub === 'talentos') {
        el.innerHTML = subHtml + Object.entries(D.TALENTOS).map(([tid, [nm, desc, maxL, baseC]]) => {
          const lvT = S.talentos[tid] || 0, cost = lvT >= maxL ? 0 : Math.round(baseC * (D.TALENT_MULT[lvT] || 10));
          return cardHtml('', `🌟 ${nm} (${lvT}/${maxL})`, `<div class="card-line">${desc}</div>
            <div class="btn-row">${lvT<maxL?`<button class="btn" onclick="App.upTalent('${tid}')" ${S.monedas>=cost?'':'disabled'}>Subir (${fmt(cost)} 🪙)</button>`:'<span class="card-line acc">✔ Máximo</span>'}</div>`);
        }).join('');
        return;
      }
      if (sub === 'raid') {
        const h = S.raid_helper || genHelper();
        el.innerHTML = subHtml +
          cardHtml('', `🤝 Ayudante actual: ${h.nombre}`,
            `<div class="card-line acc">FUE ${h.atributos.fuerza} · DES ${h.atributos.destreza} · INT ${h.atributos.inteligencia} · SAL ${h.atributos.salud}</div>
             ${h.habilidades.map(sid=>`<div class="card-line">✦ ${D.HELPER_SKILLS[sid][0]}: ${D.HELPER_SKILLS[sid][1]}</div>`).join('')}
             <div class="btn-row"><button class="btn sec" onclick="App.rerollHelper()" ${busy?'disabled':''}>🎲 Nuevo ayudante</button></div>`) +
          Object.entries(D.RAID_TIERS).map(([tid, r]) => cardHtml('gold', `🛡 ${r[0]} · ${r[1]/60} h (${r[8]})`,
            `<div class="card-line acc">Botín: ${r[6]} obj · ${r[5]} mat · ${r[3][0]}-${r[3][1]} 🪙 · +${r[4]} XP</div>
             <div class="btn-row"><button class="btn" onclick="App.startRaid('${tid}')" ${busy?'disabled':''}>⚔ ¡Iniciar Raid!</button></div>`)).join('');
        return;
      }
      el.innerHTML = subHtml + cardHtml('', `📕 Bestiario Jurásico`, `<div class="card-line">Piso máximo: ${S.stats.piso||1} / 18 · Expediciones: ${S.stats.exp_ok||0}</div>`);
      return;
    }

    if (curTab === 'historia') {
      const doneCap = S.historia_cap || 0, nextCap = doneCap + 1, expOn = !!S.historia_expansion_unlocked || doneCap >= 20;
      const caps = D.HISTORIA.CAPITULOS.filter(c => c[0] <= (expOn ? 50 : 20));
      el.innerHTML = `<div class="note">📖 Historia: <b>${doneCap}/50</b> capítulos (4 h c/u)${expOn ? '<br><span style="color:var(--gold)">🔥 EXPANSIÓN DESBLOQUEADA (Cap. 21-50)</span>' : ''}</div>` +
        (expOn ? cardHtml('gold', '🌋 Prólogo de la Expansión', `<div class="card-line">${D.HISTORIA.PROLOGO_EXPANSION}</div>`) : '') +
        caps.map(([num, tit, intro, , , mRw, xpRw, matRw]) => {
          const isD = num <= doneCap, isN = num === nextCap;
          return cardHtml(isD?'acc':(isN?'gold':'dim'), `${isD?'✔':(isN?'▶':'🔒')} Cap. ${num}: ${tit}`,
            `<div class="card-line">${intro}</div><div class="card-line acc">${mRw}🪙 · ${xpRw} XP · ${matRw} mat · 1 cromo</div>
             ${isN?`<div class="btn-row"><button class="btn" onclick="App.startHistoria(${num})" ${busy?'disabled':''}>🚀 Iniciar (4h)</button></div>`:''}`);
        }).join('');
      return;
    }

    if (curTab === 'juegos') {
      const rpgCards = [
        ['rpg', 'gold', '🌌⚔ Crónicas de Sauria (RPG Pokémon + FF)', '6 mapas, recluta 8 dinos aliados, Dinodex y combate elemental contra TERRA-X y O.M.E.G.A.', `Jefes: ${(S.rpg?.bosses_defeated||[]).length}/6 · Dinodex: ${(S.rpg?.dinodex||['t']).length}/9`],
        ['rpg_zelda', 'acc', '🗡🌌 La Leyenda de Sauria (RPG Zelda)', '4 regiones con Espada Fósil, Arco, Bombas, Llave, Ocarina Jurásica y Ganon-Bot.', `Corazones: ${Math.floor((S.rpg_zelda?.max_hearts||6)/2)} · Ganon-Bot: ${S.rpg_zelda?.ganon_defeated?'✔':'Activo'}`],
        ['rpg_undertale', '', '🖤💀 SAURIA-TALE (RPG Undertale Moral)', '⚔ LUCHAR o 💬 ACTUAR + 💛 PERDONAR + caja de esquiva ♥ + juicio de Sans-Raptor.', `Perdonados: ${S.rpg_undertale?.spared||0} · Final: ${S.rpg_undertale?.ending||'En curso'}`],
        ['rpg_tactics', 'gold', '🛡🔥 T-Rex Emblem (RPG Táctico)', 'Tablero 12×8, 5 eras, Triángulo de Armas, Combo Chrono y Fogatas Estus.', `Era: ${(S.rpg_tactics?.stage||0)+1}/5 · Victorias: ${S.rpg_tactics?.wins||0}`],
      ];
      const classics = [['atrapa', '🪙 Atrapa Botín', 'Toca los tesoros que caen.', 'atrapa', 'Récord'], ['trampa', '🦴 ¿Huevo o Trampa?', 'Tres huevos fósiles, uno muerde.', 'trampa', 'Racha']];
      el.innerHTML =
        `<div class="note">🌌 4 Juegos RPG Completos + ${D.GAMES.CARDS.length + 2} Minijuegos</div>` +
        rpgCards.map(([k, cls, tit, desc, prog]) => cardHtml(cls, tit, `<div class="card-line">${desc}</div><div class="card-line acc">${prog}</div><div class="btn-row"><button class="btn gold" onclick="App.launchGame('${k}','${tit.replace(/'/g,"\\'")}')">▶ Jugar RPG</button></div>`)).join('') +
        [...D.GAMES.CARDS, ...classics].map(([k, tit, desc, , rl]) => cardHtml('', tit, `<div class="card-line">${desc}</div><div class="card-line acc">${rl}: ${fmt(S.records[k]||0)}</div><div class="btn-row"><button class="btn" onclick="App.launchGame('${k}','${tit.replace(/'/g,"\\'")}')">▶ Jugar</button></div>`)).join('');
      return;
    }

    if (curTab === 'tienda') {
      const sub = curSub.tienda || 'items';
      const subHtml = `<div class="subtabs">${[['items','🛍 Tienda'],['ropa','🎩 Cosméticos'],['armeria','⚔ Armería'],['packs','💬 Frases'],['banco','🏦 Banco']].map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('tienda','${k}')">${t}</button>`).join('')}</div>`;
      if (sub === 'items') {
        el.innerHTML = subHtml + D.TIENDA.ITEMS.map(([id, nm, price, typ, val, desc]) =>
          cardHtml('', `${nm} · ${fmt(price)} 🪙`, `<div class="card-line">${desc}</div><div class="btn-row"><button class="btn" onclick="App.buyItem('${id}')" ${S.monedas>=price?'':'disabled'}>Comprar</button></div>`, { key: id, cat: typ })
        ).join('');
        return;
      }
      if (sub === 'ropa') {
        el.innerHTML = subHtml + PA.COSMETIC_ITEMS.map(([id, nm, price, , , desc]) => {
          const own = (S.cosmeticos||[]).includes(id), put = (S.ropa_puesta||[]).includes(id);
          return cardHtml(own?'acc':'', `${nm} · ${own?(put?'Puesto ✔':'En armario'):`${price} 🪙`}`,
            `<div class="card-line">${desc}</div><div class="btn-row">${own?`<button class="btn" onclick="App.toggleCosmetic('${id}')">${put?'Quitar':'Equipar'}</button>`:`<button class="btn gold" onclick="App.buyCosmetic('${id}',${price})" ${S.monedas>=price?'':'disabled'}>Comprar (${price}🪙)</button>`}</div>`,
            { key: 'ropa', cat: 'ropa' });
        }).join('');
        return;
      }
      if (sub === 'armeria') {
        const secs = [['arma','⚔ Armas T-Rex'],['armadura','🛡 Armaduras T-Rex'],['amuleto','📿 Amuletos T-Rex'],['accesorio','💍 Accesorios T-Rex']];
        el.innerHTML = subHtml + secs.map(([sk, st]) => `<div class="note">${st}</div>` + D.ARSENAL_IDS.filter(id=>D.EQUIPO[id][1]===sk).map(id => {
          const eq = D.EQUIPO[id], own = S.arsenal.includes(id), p = eq[5] || 0;
          return cardHtml(own?'acc':'', `${eq[0]} (${eq[4].toUpperCase()})`,
            `<div class="card-line">+${eq[2]} ATQ · +${eq[3]} DEF · ${eq[7]}</div><div class="btn-row">${own?'<span class="card-line acc">✔ En Arsenal</span>':(p>0?`<button class="btn" onclick="App.buyGear('${id}')" ${S.monedas>=p?'':'disabled'}>Comprar (${fmt(p)} 🪙)</button>`:'<span class="card-line gold">🌟 Solo Mazmorra</span>')}</div>`,
            { key: id, slot: sk });
        }).join('')).join('');
        return;
      }
      if (sub === 'packs') {
        el.innerHTML = subHtml + Object.entries(D.PHRASES.PACKS).map(([pk, [tit, p, desc]]) => {
          const own = S.packs.includes(pk);
          return cardHtml(own?'acc':'', `${tit} · ${own?'✔':`${fmt(p)} 🪙`}`, `<div class="card-line">${desc}</div>${own?'':`<div class="btn-row"><button class="btn" onclick="App.buyPack('${pk}')" ${S.monedas>=p?'':'disabled'}>Comprar</button></div>`}`, { key: 'pergamino' });
        }).join('');
        return;
      }
      el.innerHTML = subHtml + cardHtml('gold', '🏦 Banco del Cretácico',
        `<div class="card-line acc">Saldo: ${fmt(S.banco)} 🪙 · Interés: ${Math.round(D.TIENDA.INTERES*100)}%</div>
         <div class="btn-row"><button class="btn" onclick="App.bankMove(100)" ${S.monedas>=100?'':'disabled'}>+100</button><button class="btn" onclick="App.bankMove(1000)" ${S.monedas>=1000?'':'disabled'}>+1.000</button><button class="btn sec" onclick="App.bankMove(-100)" ${S.banco>=100?'':'disabled'}>-100</button><button class="btn gold" onclick="App.bankMove(-S.banco)" ${S.banco>0?'':'disabled'}>Sacar todo</button></div>`);
      return;
    }

    if (curTab === 'taller') {
      const mats = S.materiales || {};
      const matGrid = `<div class="mat-grid">${Object.entries(D.TALLER.MATERIALES).map(([mk, m]) =>
        `<div class="mat-chip">${PA.imgTag(mk, { px: 22, scale: 2 })}<span><b>${m[0]}</b>: ${mats[mk]||0}</span></div>`
      ).join('')}</div>`;
      el.innerHTML =
        cardHtml('acc', '🧰 El Taller y Tus Materiales', `${matGrid}<div class="btn-row"><button class="btn gold" onclick="App.salvageAllLoot()" ${S.botin.length?'':'disabled'}>🔨 Desguazar botín</button></div>`, { key: 'mat_engranaje' }) +
        Object.entries(D.TALLER.RECETAS).slice(0, 20).map(([rid, r]) => {
          const [rtype, rtarget, reqMats, cost] = r, canM = Object.entries(reqMats).every(([mk,q])=>(mats[mk]||0)>=q);
          const nm = rtype==='equipo' ? (D.EQUIPO[rtarget[1]]?.[0]||rid) : (D.TALLER.OBJETOS[rid]?.[0]||rid);
          const rStr = Object.entries(reqMats).map(([mk,q])=>`${q} ${D.TALLER.MATERIALES[mk]?.[0]||mk}`).join(', ');
          return cardHtml('', `🔧 ${nm}`, `<div class="card-line dim">Coste: ${rStr} + ${cost} 🪙</div><div class="btn-row"><button class="btn" onclick="App.craft('${rid}')" ${canM&&S.monedas>=cost?'':'disabled'}>Forjar</button></div>`, { key: rid, slot: rtype==='equipo'?D.EQUIPO[rtarget[1]]?.[1]:null });
        }).join('');
      return;
    }

    if (curTab === 'logros') {
      const sub = curSub.logros || 'todos', unl = S.unlocked;
      const list = D.LOGROS.filter(x => sub==='todos' || (sub==='ok' ? unl[x[0]] : !unl[x[0]]));
      el.innerHTML = `<div class="subtabs">${[['todos',`Todos (${D.LOGROS.length})`],['ok',`Desbloqueados (${Object.keys(unl).length})`],['lock',`Pendientes (${D.LOGROS.length-Object.keys(unl).length})`]].map(([k,t])=>`<button class="sub-btn ${sub===k?'active':''}" onclick="App.setSub('logros','${k}')">${t}</button>`).join('')}</div>` +
        list.slice(0, 120).map(([lid, tier, tit, desc, flav]) => {
          const ok = !!unl[lid];
          return cardHtml(ok?'acc':'dim', `${ok?'★':'🔒'} ${tit} [${tier.toUpperCase()}]`,
            `<div class="card-line">${ok ? desc : 'Logro pendiente — sigue jugando y cuidando a Tamagtrex.'}</div>${ok?`<div class="card-line dim">${flav}</div>`:''}`,
            { key: ok ? 'medal_trofeo' : 'medal_locked', tier: ok ? tier : '' });
        }).join('') + (list.length>120?`<div class="note">Mostrando 120 de ${list.length}. Usa los filtros de arriba.</div>`:'');
      return;
    }

    if (curTab === 'album') {
      const crEntries = Object.entries(D.ALBUM.CROMOS), gotCount = crEntries.filter(([k])=>(S.cromos[k]||0)>0).length;
      const dups = crEntries.reduce((s, [k]) => s + Math.max(0, (S.cromos[k]||0) - 1), 0);
      const [frLbl, frCol] = getAlbumFrame();
      el.innerHTML =
        cardHtml('gold', `🃏 Álbum Pixel Art (${gotCount}/${crEntries.length})`,
          `<div class="card-line" style="color:${frCol};font-weight:800">${frLbl}</div>
           <div class="btn-row">
             <button class="btn" onclick="App.buySobreAlbum()" ${S.monedas>=180?'':'disabled'}>🃏 Abrir Sobre (180 🪙)</button>
             <button class="btn gold" onclick="App.sellDuplicateCromos()" ${dups>0?'':'disabled'}>🪙 Vender ${dups} repes (+${dups*35}🪙)</button>
           </div>`, { key: 'sobre' }) +
        `<div class="album-grid">${crEntries.map(([id, [nm, rar]]) => {
          const cnt = S.cromos[id] || 0, unl = cnt > 0;
          return `<div class="album-card ${unl?'got':'locked'}" style="border-color:${unl?frCol:'var(--border)'}">
            <img class="px-icon" src="${PA.cromoUrl(id, unl, 4)}" width="48" height="48" alt="" />
            <div style="font-size:10px;font-weight:800;color:${unl?'var(--fg)':'var(--dim)'}">${unl?nm:'???'}</div>
            <div style="font-size:9px;color:var(--dim)">${rar}${cnt>1?` ×${cnt}`:''}</div>
          </div>`;
        }).join('')}</div>`;
      return;
    }

    if (curTab === 'notas') {
      el.innerHTML = cardHtml('', `📝 Notas Jurásicas (${S.notas.length})`,
        `<input id="note-in" class="input" placeholder="Escribe un recordatorio rápido..." />
         <div class="btn-row"><button class="btn" onclick="App.addNote()">💾 Guardar nota</button></div>`) +
        S.notas.map((n, i) => cardHtml('', `Nota #${i+1}`, `<div class="card-line">${n}</div><div class="btn-row"><button class="btn red" onclick="App.delNote(${i})">🗑 Borrar</button></div>`, { key: 'ui_nota' })).join('');
      return;
    }

    if (curTab === 'datos') {
      const [frLbl] = getAlbumFrame();
      el.innerHTML = cardHtml('acc', `📊 Perfil y Estadísticas · ${frLbl}`,
        `<div class="card-line">Comida: <b>${Math.round(S.comida)}%</b> · Higiene: <b>${Math.round(S.higiene)}%</b> · Ánimo: <b>${Math.round(S.animo??70)}%</b> · Cariño: <b>${Math.round(S.carino??65)}%</b></div>
         <div class="card-line">Logros: <b>${Object.keys(S.unlocked).length}/${D.LOGROS.length}</b> · Días: <b>${S.stats.dias||1}</b> · Expediciones: <b>${S.stats.exp_ok||0}</b> · Raids: <b>${S.stats.raids_ganadas||0}</b></div>
         <div class="card-line acc">Tema actual: <b>${(PA.THEMES[S.tema]||PA.THEMES.matrix).label}</b></div>`) +
        Object.entries(D.ATRIBUTOS_DEF).map(([k, [nm, ic]]) => {
          const v = S.atributos[k] || 0, pct = Math.min(100, v * 5);
          return cardHtml('', `${ic} ${nm}: Nv.${v}`, `<div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>`);
        }).join('');
      return;
    }

    if (curTab === 'amigos') {
      const me = myCard(), code = makeCode(), du = S.ultimo_duelo;
      el.innerHTML =
        cardHtml('', `🦖 Tu T-Rex: ${me.n} (Nv.${me.lv})`,
          `<div class="card-line acc">⚔ ATQ ${me.atk} · 🛡 DEF ${me.df} · ❤ HP ${me.hp} · 🏆 ${me.l} logros</div>
           <div class="btn-row"><button class="btn" onclick="App.copyCode()">📋 Copiar código</button></div>`) +
        cardHtml('gold', '⚔ Modo Duelo T-Rex (1v1 / 2v2 + Bots)',
          `<textarea id="duel-in" rows="2" class="textarea" placeholder="Pega código TREX1-..."></textarea>
           <div class="btn-row">
             <button class="btn sec" onclick="App.pasteDuel()">📥 Pegar</button>
             <button class="btn" onclick="App.runDuelCode('1v1')">⚔ 1v1</button>
             <button class="btn gold" onclick="App.runDuelCode('2v2')">⚔⚔ 2v2</button>
             <button class="btn sec" onclick="App.runDuel('bot','1v1')">🤖 Bot 1v1</button>
             <button class="btn sec" onclick="App.runDuel('bot','2v2')">🤖 Bot 2v2</button>
           </div>`) +
        (du ? cardHtml(du.winner==='yo'?'acc':'red', `🏟 Último Duelo vs ${du.rival}`, `<div class="card-line acc">${du.reward}</div>${du.log.map(l=>`<div class="card-line dim">${l}</div>`).join('')}`) : '');
      return;
    }

    if (curTab === 'ajustes') {
      const curT = S.tema || 'matrix';
      el.innerHTML =
        cardHtml('acc', `🎨 Temas de Color (${Object.keys(PA.THEMES).length} estilos)`,
          `<div class="theme-grid">${Object.entries(PA.THEMES).map(([tid, td]) =>
            `<button class="theme-btn" style="background:${td.accent};color:${td.bg}" onclick="App.setTheme('${tid}')">${td.label.split(' (')[0]}${tid===curT?' ✔':''}</button>`
          ).join('')}</div>`, { key: 'ui_paleta' }) +
        cardHtml('', '🪪 Nombre de cazador', `<input id="alias-in" class="input" value="${S.alias||'Cazador'}" /><div class="btn-row"><button class="btn" onclick="App.saveAlias()">Guardar</button></div>`) +
        cardHtml('', '📏 Tamaño de T-Rex', `<div class="btn-row">${[[1,'Pequeño'],[2,'Mediano'],[3,'Grande']].map(([v,l])=>`<button class="btn ${S.escala===v?'':'sec'}" onclick="App.setScale(${v})">${l}</button>`).join('')}</div>`) +
        cardHtml('', `🔊 Volumen retro (${S.volumen}%)`, `<input type="range" min="0" max="100" value="${S.volumen}" style="width:100%" onchange="App.setVol(this.value)" /><div class="btn-row"><button class="btn sec" onclick="App.toggleWalk()">${S.pasear?'🏃 Paseando':'🧍 Quieto'}</button></div>`) +
        cardHtml('', '💾 Partida y Copia de Seguridad', `<div class="btn-row"><button class="btn" onclick="App.exportBackup()">📤 Exportar JSON</button><button class="btn sec" onclick="App.importBackup()">📥 Importar JSON</button></div>`) +
        cardHtml('', '🔄 Actualizaciones', `<div class="btn-row" style="margin-top:0"><button class="btn" onclick="App.checkUpdates()">Buscar actualización</button></div><div id="upd-msg" class="card-line dim" style="margin-top:6px"></div>`) +
        `<div class="footer-credits">
          <div style="font-style:italic;margin-bottom:6px">✨ Agradecimientos a @Nat y su inspiración de "Mordisquitos", porque sin él, no hubiese sido posible mi alocada idea de crear TamaGT-Rex.</div>
          <div style="font-weight:900;font-size:14px">${PA.imgTag('rpg:trex',{px:20})} TamaGT-rex by Plodi · V2.1.0</div>
        </div>`;
    }
  }

  return {
    init() {
      loadState(); renderTabs(); renderPanel(); updateHeader();
      const cv = document.getElementById('pet-canvas');
      cv.onclick = (e) => petCanvasTouch(e, false);
      cv.ontouchmove = (e) => petCanvasTouch(e, true);
      cv.onmousemove = (e) => { if (e.buttons === 1 || Date.now() < showerUntil) petCanvasTouch(e, true); };
      requestAnimationFrame(renderPetFrame);
      setInterval(tick, 2000);
      say('🦖 ¡TamaGT-Rex Web V2.1.0 listo con 4 RPGs, 16 temas y pixel art total!', 5);
    },
    setTab, setSub, feedQuick, startShower, washDino, brushDino, mudBath, cleanPoops, throwToy, triggerSurprise,
    launchGame, closeModal, snd, runDuel,
    setTheme(tid) { S.tema = tid; PA.applyTheme(tid); saveState(); updateHeader(); renderPanel(); },
    buyCosmetic(id, price) { if (S.monedas < price || S.cosmeticos.includes(id)) return; S.monedas -= price; S.cosmeticos.push(id); S.ropa_puesta.push(id); snd('oro'); saveState(); updateHeader(); renderPanel(); },
    toggleCosmetic(id) { if (!S.cosmeticos.includes(id)) return; const idx = S.ropa_puesta.indexOf(id); if (idx>=0) S.ropa_puesta.splice(idx,1); else S.ropa_puesta.push(id); snd('pop'); saveState(); renderPanel(); },
    buySobreAlbum() { if (S.monedas < 180) { say('Necesitas 180 🪙 para abrir un sobre.', 4); return; } S.monedas -= 180; const got = [giveCromo(), giveCromo(), giveCromo()]; snd('oro'); say(`🃏 Sobre abierto (-180 🪙): ${got.join(', ')}`, 5); saveState(); updateHeader(); renderPanel(); },
    sellDuplicateCromos() { let c = 0; Object.keys(S.cromos).forEach(k => { if (S.cromos[k]>1) { const d = S.cromos[k]-1; c += d; S.cromos[k] = 1; } }); if (!c) return; S.monedas += c * 35; snd('moneda'); say(`🪙 Vendidos ${c} cromos repetidos por +${c*35} 🪙.`, 4); saveState(); updateHeader(); renderPanel(); },
    useItem(id) {
      if ((S.consumibles[id] || 0) <= 0) { say('No te queda ese objeto.', 4); return; }
      if (id === 'pocion_4h') { S.consumibles.pocion_4h--; S.xp_boost_fin = Math.max(nowSec(), S.xp_boost_fin||0) + 4*3600; snd('leyenda'); say('🧪 ¡Poción XP 4h activa (+60% XP)!', 5); }
      else if (id === 'sobre') { S.consumibles.sobre--; const got = [giveCromo(), giveCromo(), giveCromo()]; snd('oro'); say(`🃏 Sobre: ${got.join(', ')}`, 5); }
      else if (id === 'pergamino') { const act = S.expedicion || S.raid_activa || S.historia_activa; if (!act) { say('Solo sirve con una aventura activa.', 4); return; } S.consumibles.pergamino--; act.fin = nowSec() + Math.floor(Math.max(2, act.fin - nowSec()) / 2); snd('reto'); say('📜 ¡Tiempo reducido a la mitad!', 5); }
      saveState(); updateHeader(); renderPanel();
    },
    sellAllLoot() { let tot = 0; S.botin.forEach(it => tot += (D.TALLER.VENTA_BOTIN[it.t] || 4)); S.botin = []; S.monedas += tot; snd('moneda'); saveState(); updateHeader(); renderPanel(); },
    startExp(tipo) { if (checkBusy()) return; S.expedicion = { tipo, inicio: nowSec(), fin: nowSec() + ((D.MAZMORRA.DURACIONES[tipo]?.[0])||30)*60 }; snd('nota3'); saveState(); updateHeader(); renderPanel(); },
    startRaid(tid) { if (checkBusy()) return; S.raid_activa = { tipo: tid, helper: S.raid_helper||genHelper(), inicio: nowSec(), fin: nowSec() + D.RAID_TIERS[tid][1]*60 }; snd('nota4'); saveState(); updateHeader(); renderPanel(); },
    rerollHelper() { S.raid_helper = genHelper(); snd('pop'); saveState(); renderPanel(); },
    startHistoria(num) { if (checkBusy()) return; S.historia_activa = { cap: num, inicio: nowSec(), fin: nowSec() + D.HISTORIA.STORY_MINUTES*60 }; snd('reto'); saveState(); updateHeader(); renderPanel(); },
    equip(slot, id) { S.equipo[slot] = id; unlock('equipar'); unlock('equipo_1'); if (D.HUECOS.every(h=>S.equipo[h])) unlock('equipo_completo'); snd('nota2'); saveState(); renderPanel(); },
    upAttr(k, steps) { const b=D.ATRIBUTOS_DEF[k][3], lv=S.atributos[k]||0; let c=0; for(let i=0;i<steps;i++) c+=Math.round(b*Math.pow(1.25,lv+i)); if(S.monedas<c)return; S.monedas-=c; S.atributos[k]=lv+steps; snd('oro'); saveState(); updateHeader(); renderPanel(); },
    upTalent(tid) { const t=D.TALENTOS[tid], lv=S.talentos[tid]||0, c=Math.round(t[3]*(D.TALENT_MULT[lv]||10)); if(S.monedas<c||lv>=t[2])return; S.monedas-=c; S.talentos[tid]=lv+1; snd('oro'); saveState(); updateHeader(); renderPanel(); },
    buyItem(id) { const it=D.TIENDA.ITEMS.find(x=>x[0]===id); if(!it||S.monedas<it[2])return; S.monedas-=it[2]; unlock('compra_1'); if(it[3]==='comida'){S.comida=Math.min(100,S.comida+it[4]);snd('comer');} else if(it[3]==='xp'){addXpRaw(it[4],false);snd('reto');} else if(it[3]==='medicina'){S.enfermo=false;S.consumibles.medicina=(S.consumibles.medicina||0)+1;snd('comer');} else{S.consumibles[id]=(S.consumibles[id]||0)+1;snd('moneda');} saveState(); updateHeader(); renderPanel(); },
    buyGear(id) { const eq=D.EQUIPO[id]; if(!eq||S.monedas<eq[5]||S.arsenal.includes(id))return; S.monedas-=eq[5]; S.arsenal.push(id); snd('oro'); saveState(); updateHeader(); renderPanel(); },
    buyPack(pk) { const p=D.PHRASES.PACKS[pk]; if(!p||S.monedas<p[1]||S.packs.includes(pk))return; S.monedas-=p[1]; S.packs.push(pk); snd('oro'); saveState(); updateHeader(); renderPanel(); },
    bankMove(amt) { if(amt>0&&S.monedas>=amt){S.monedas-=amt;S.banco+=amt;}else if(amt<0&&S.banco>=-amt){S.banco+=amt;S.monedas-=amt;} snd('moneda'); saveState(); updateHeader(); renderPanel(); },
    salvageAllLoot() { S.botin.forEach(it=>{ const dr=D.TALLER.DESGUACE_BOTIN[it.t]||{tornillos:1}; Object.entries(dr).forEach(([mk,q])=>S.materiales[mk]=(S.materiales[mk]||0)+q); }); S.botin=[]; snd('nota2'); saveState(); renderPanel(); },
    craft(rid) { const r=D.TALLER.RECETAS[rid]; if(!r)return; const [rt,rg,rm,c]=r; if(S.monedas<c||!Object.entries(rm).every(([mk,q])=>(S.materiales[mk]||0)>=q))return; S.monedas-=c; Object.entries(rm).forEach(([mk,q])=>S.materiales[mk]-=q); if(rt==='equipo'&&!S.arsenal.includes(rg[1]))S.arsenal.push(rg[1]); snd('oro'); saveState(); updateHeader(); renderPanel(); },
    addNote() { const txt=(document.getElementById('note-in')?.value||'').trim(); if(!txt)return; S.notas.push(txt); S.stats.notas_creadas=(S.stats.notas_creadas||0)+1; unlock('nota_1'); snd('nota1'); saveState(); renderPanel(); },
    delNote(i) { S.notas.splice(i,1); saveState(); renderPanel(); },
    copyCode() {
      const code = makeCode();
      try {
        if (window.AndroidBridge?.copyText) window.AndroidBridge.copyText(code);
        else if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).catch(() => {});
        else { const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); }
      } catch (_) {}
      snd('moneda'); say('📋 Código copiado.', 4);
    },
    async pasteDuel() {
      let t = '';
      try {
        if (window.AndroidBridge?.readClipboard) t = window.AndroidBridge.readClipboard();
        else if (navigator.clipboard?.readText) t = await navigator.clipboard.readText();
      } catch (_) {}
      if (!t) t = prompt('Pega aquí el código TREX1-... de tu amigo:') || '';
      const b = document.getElementById('duel-in'); if (b && t) b.value = t;
    },
    runDuelCode(m) { runDuel(document.getElementById('duel-in')?.value||'', m); },
    saveAlias() { const v=(document.getElementById('alias-in')?.value||'').trim().slice(0,24); if(v){ S.alias=v; snd('nota2'); saveState(); renderPanel(); } },
    setScale(v) { S.escala=v; snd('pop'); saveState(); renderPanel(); },
    setVol(v) { S.volumen=+v; snd('nota2'); saveState(); renderPanel(); },
    toggleWalk() { S.pasear=!S.pasear; saveState(); renderPanel(); },
    exportBackup() {
      const j = JSON.stringify(S, null, 2);
      if (window.AndroidBridge?.exportBackup) { window.AndroidBridge.exportBackup(j); return; }
      const blob = new Blob([j], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'Tamagtrex_partida.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      snd('reto'); say('📤 Archivo Tamagtrex_partida.json descargado.', 4);
    },
    importBackup() {
      if (window.AndroidBridge?.importBackup) { window.AndroidBridge.importBackup(); return; }
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = (ev) => {
        const file = ev.target.files?.[0]; if (!file) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const parsed = JSON.parse(String(rd.result || ''));
            if (parsed && typeof parsed.xp === 'number') { localStorage.setItem(KEY, JSON.stringify(parsed)); snd('reto'); location.reload(); }
            else { snd('susto'); say('✖ El archivo no es una partida válida.', 4); }
          } catch (_) { snd('susto'); say('✖ Error leyendo el JSON.', 4); }
        };
        rd.readAsText(file);
      };
      inp.click();
    },
    async checkUpdates() {
      const msg = document.getElementById('upd-msg'); if (msg) msg.textContent = 'Buscando en GitHub (laretrocueva/TamaGT-Rex)...';
      if (window.AndroidBridge?.checkUpdates) {
        window.__onUpdateResult = (ok, err, b64) => { if (!ok) { if (msg) msg.textContent = `Error (${err})`; return; } try { const rel = JSON.parse(decodeURIComponent(escape(atob(b64)))); if (msg) msg.innerHTML = `Última release: <b>${rel.tag_name || 'V2.1.0'}</b>`; } catch (_) {} };
        window.AndroidBridge.checkUpdates(); return;
      }
      try {
        const resp = await fetch('https://api.github.com/repos/laretrocueva/TamaGT-Rex/releases/latest');
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const rel = await resp.json();
        if (msg) msg.innerHTML = `Último release publicado: <b>${rel.tag_name || 'V2.1.0'}</b> · <a href="${rel.html_url}" target="_blank" style="color:var(--acc)">Abrir en GitHub</a>`;
      } catch (_) { if (msg) msg.textContent = 'No se pudo conectar con GitHub (prueba con conexión activa).'; }
    }
  };
})();

window.__onBackupExported = (ok) => { window.App.snd(ok ? 'reto' : 'susto'); };
window.__onBackupImported = (b64) => {
  try {
    const json = decodeURIComponent(escape(atob(b64))), parsed = JSON.parse(json);
    if (parsed && typeof parsed.xp === 'number') {
      localStorage.setItem('tamagtrex_android_v1', json);
      if (window.AndroidBridge?.saveState) window.AndroidBridge.saveState(json);
      location.reload();
    }
  } catch (_) {}
};
window.addEventListener('DOMContentLoaded', () => window.App.init());
