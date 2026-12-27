'use strict';
const $ = s => document.querySelector(s), h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem('meteo-' + k)) ?? d; } catch { return d; } }, garder = (k, v) => { try { localStorage.setItem('meteo-' + k, JSON.stringify(v)); } catch {} };
const nb = (x, d = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: d }), hh = x => (x % 24) + ' h';

// sec = heures sans pluie après le passage ; hr = [limite, idéal] ; t = [mini, idéal]
const TYPES = {
  feuille: { nom: 'Désherbage de feuille, fongicide', expl: 'Produits qui entrent par la feuille et circulent dans la plante. Il faut de l’humidité et une plante qui pousse.', hr: [60, 70], t: [5, 8], sec: 3 },
  hormone: { nom: 'Hormones (chardons, rumex…)', expl: 'Il faut au moins 12 °C et de l’humidité.', hr: [60, 70], t: [10, 12], sec: 4 },
  racine: { nom: 'Désherbage au sol', expl: 'Produits pris par les racines. Le vent compte le plus, et un sol frais aide.', hr: [0, 0], t: [0, 3], sec: 1 },
  contact: { nom: 'Contact', expl: 'Produits qui brûlent ou protègent là où ils touchent. Il faut bien couvrir, sans vent ni pluie.', hr: [50, 60], t: [5, 8], sec: 3 },
  engrais: { nom: 'Ammonitrate', expl: 'Le vent fausse la largeur d’épandage. Une petite pluie après est utile, un gros orage non.', engrais: 1, t: [0, 1], sec: 0 }
};
const LIM = { ventOk: 10, ventMax: 19 };
let type = lire('type', 'feuille'), lim = lire('lim', {}), opt = lire('opt', {}), data = lire('data', null), lieu = lire('lieu', null), jour = 0, heure = null, etatErr = '';
if (!TYPES[type]) type = 'feuille';
const reglage = () => { const T = TYPES[type], l = lim[type] || {}; return { ...LIM, hrOk: T.hr?.[1] || 0, tOk: T.t[1], sec: T.sec, ...l }; };

function maintenant() { // heure locale du lieu, au format de la prévision
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-CA', { timeZone: data?.timezone || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:00`;
}
const heureDec = s => +s.slice(11, 13) + +s.slice(14, 16) / 60;

// Une case i va de l'heure i à l'heure i+1. Pluie, risque et rafales sont donnés pour l'heure qui précède : on lit donc i+1.
function juger(i) {
  const H = data.hourly, T = TYPES[type], R = reglage(), j = i + 1, n = H.time.length; if (j >= n) return null;
  const d = data.daily.time.indexOf(H.time[i].slice(0, 10)), hr0 = +H.time[i].slice(11, 13), lev = heureDec(data.daily.sunrise[d]), cou = heureDec(data.daily.sunset[d]);
  const v = Math.max(H.wind_speed_10m[i], H.wind_speed_10m[j]), raf = H.wind_gusts_10m[j], hr = Math.min(H.relative_humidity_2m[i], H.relative_humidity_2m[j]), tn = Math.min(H.temperature_2m[i], H.temperature_2m[j]), tx = Math.max(H.temperature_2m[i], H.temperature_2m[j]), pl = H.precipitation[j], pr = H.precipitation_probability?.[j] ?? null;
  if ([v, raf, hr, tn, pl].some(x => x == null || Number.isNaN(x))) return null;
  const non = [], moy = [], som = (a, b) => { let s = 0; for (let k = a; k < Math.min(b, n); k++) s += H.precipitation[k] || 0; return s; };
  if (v > R.ventMax) non.push(`Vent de ${nb(v)} km/h${!T.engrais && v > 19 ? ', au-dessus de la limite légale de 19' : ', trop fort'}`); else if (v > R.ventOk) moy.push(`Vent de ${nb(v)} km/h, l’idéal est sous ${nb(R.ventOk)}`);
  if (raf > R.ventMax * 2) non.push(`Rafales à ${nb(raf)} km/h`); else if (raf > R.ventMax * 1.4) moy.push(`Rafales à ${nb(raf)} km/h`);
  if (T.engrais) {
    if (pl >= 1) non.push(`Pluie pendant l’heure, ${nb(pl, 1)} mm`); else if (pl >= .2) moy.push(`Petite pluie, ${nb(pl, 1)} mm`);
    if (tn <= 0) non.push('Gel : pas d’engrais sur un sol gelé'); else if (tx > 10) moy.push(`${nb(tx)} °C : un peu plus de pertes dans l’air au-dessus de 10 °C`);
    const s = som(j + 1, j + 25); if (s >= 15) non.push(`${nb(s)} mm annoncés dans les 24 h : risque de lessivage`); else if (s >= 10) moy.push(`${nb(s)} mm annoncés dans les 24 h`);
  } else {
    if (pl >= .2) non.push(`Pluie pendant l’heure, ${nb(pl, 1)} mm`);
    else if (pl > 0) moy.push('Quelques gouttes possibles');
    const s = som(j + 1, j + 1 + R.sec); if (s >= .5) non.push(`${nb(s, 1)} mm de pluie dans les ${R.sec} h qui suivent`); else if (s >= .1) moy.push(`Un peu de pluie possible dans les ${R.sec} h qui suivent`);
    const q = Math.max(0, ...(H.precipitation_probability || []).slice(j, j + 1 + R.sec).filter(x => x != null)); if (q >= 50 && pl < .2 && s < .1) moy.push(`Risque de pluie de ${nb(q)} %`);
    const hrm = R.hrOk ? R.hrOk - 10 : 0; if (hr < hrm) non.push(`Air trop sec, ${nb(hr)} % d’humidité`); else if (hr < R.hrOk) moy.push(`${nb(hr)} % d’humidité, l’idéal est au-dessus de ${nb(R.hrOk)} %`);
    const tm = R.tOk - (T.t[1] - T.t[0]); if (tn < tm || tn <= 0) non.push(`Trop froid, ${nb(tn)} °C`); else if (tn < R.tOk) moy.push(`${nb(tn)} °C, mieux au-dessus de ${nb(R.tOk)} °C`);
    if (tx > 28) non.push(`Trop chaud, ${nb(tx)} °C`); else if (tx > 25) moy.push(`${nb(tx)} °C, il commence à faire chaud`);
    if (type !== 'racine') {
      const g = Math.min(...H.temperature_2m.slice(j, j + 13).filter(x => x != null)); if (g < 0 && tn > 0) moy.push(`Gel annoncé dans les 12 h, jusqu’à ${nb(g)} °C`);
      const l = H.temperature_2m.filter((x, k) => x != null && H.time[k].slice(0, 10) === H.time[i].slice(0, 10)); if (Math.max(...l) - Math.min(...l) > 20) moy.push('Plus de 20 °C d’écart dans la journée');
    }
    const s24 = som(j + 1, j + 25); if (type === 'racine' && s24 >= 15) moy.push(`${nb(s24)} mm annoncés dans les 24 h : risque de lessivage`);
  }
  let nuit = hr0 < Math.floor(lev) || hr0 + 1 > Math.ceil(cou);
  if (opt.fleur && !T.engrais) { nuit = false; if (hr0 < cou - 2 || hr0 + 1 > cou + 3) non.push(`En fleur : seulement de ${hm(cou - 2)} à ${hm(cou + 3)}`); }
  const k = nuit && !opt.nuit ? 'nuit' : non.length ? 'non' : moy.length ? 'moy' : 'ok';
  return { i, h: hr0, t: H.time[i], k, brut: non.length ? 'non' : moy.length ? 'moy' : 'ok', non, moy, v, raf, hr, tn, pl, pr };
}
const hm = x => { const m = Math.round(x * 60); return `${Math.floor(m / 60) % 24} h ${String(m % 60).padStart(2, '0')}`; };
function plages(l, k) { const r = []; for (const x of l) if (x.k === k) { const d = r[r.length - 1]; d && d[1] === x.h ? d[1]++ : r.push([x.h, x.h + 1]); } return r; }
const txt = r => r.map(([a, b]) => `${hh(a)} à ${b === 24 ? 'minuit' : hh(b)}`).join(' et de ');

function phrase(l, nom, passe) {
  const f = l.filter(x => !passe(x)), v = plages(f, 'ok'), o = plages(f, 'moy');
  if (v.length) return `${nom}, vas-y de ${txt(v)}.`;
  if (o.length) return `${nom}, limite de ${txt(o)}. Pas d’heure idéale.`;
  if (!f.some(x => x.k !== 'nuit')) return `${nom}, la journée est finie.`;
  const c = {}; for (const x of f) if (x.k === 'non') for (const m of x.non) { const q = /Vent|Rafales/.test(m) ? 'le vent' : /[Pp]luie|mm/.test(m) ? 'la pluie' : /froid|Gel/.test(m) ? 'le froid' : /sec/.test(m) ? 'l’air trop sec' : /chaud/.test(m) ? 'la chaleur' : 'la floraison'; c[q] = (c[q] || 0) + 1; }
  const p = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return `${nom}, ne sors pas${p ? ' : c’est ' + p[0] + ' qui bloque' : ''}.`;
}
function rendre() {
  $('#types').innerHTML = Object.entries(TYPES).map(([k, t]) => `<button data-t="${k}" aria-pressed="${k === type}">${t.nom}</button>`).join('');
  $('#expl').textContent = TYPES[type].expl; $('#lf').hidden = !!TYPES[type].engrais; $('#fleur').checked = !!opt.fleur; $('#nuit').checked = !!opt.nuit;
  $('#lieu').textContent = lieu ? lieu.nom + ', changer' : 'Choisir le lieu'; $('#choix').hidden = !!lieu && !$('#choix').dataset.ouvert; $('#maj').hidden = !lieu;
  const R = reglage(), T = TYPES[type];
  $('#reg').innerHTML = [['ventOk', 'Vent idéal, sous (km/h)', 1, 25], ['ventMax', 'Vent maxi (km/h)', 5, T.engrais ? 40 : 19], ...(T.engrais ? [] : [...(T.hr[1] ? [['hrOk', 'Humidité idéale, dès (%)', 30, 95]] : []), ['tOk', 'Température idéale, dès (°C)', 1, 20], ['sec', 'Heures sans pluie après', 0, 24]])].map(([k, l, a, b]) => `<label>${l}<input type="number" inputmode="numeric" data-r="${k}" min="${a}" max="${b}" value="${R[k]}"></label>`).join('');
  const now = maintenant(), age = data ? (Date.now() - data.recu) / 36e5 : 0;
  const quand = data ? new Date(data.recu).toLocaleString('fr-FR', { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  $('#avis').textContent = etatErr ? etatErr + (data ? ` Ce que tu vois date de ${quand}.` : '') : data && age > 6 ? `Cette météo date de ${quand}. Actualise avant de sortir.` : ''; $('#avis').hidden = !$('#avis').textContent;
  const ok = data && lieu && data.cle === lieu.lat + ',' + lieu.lon, js = ok ? data.daily.time.filter(d => d >= now.slice(0, 10)).slice(0, 5) : [];
  $('#jours').hidden = $('#jour').hidden = !js.length; if (!js.length) return;
  jour = Math.min(jour, js.length - 1);
  const cases = js.map(d => data.hourly.time.map((t, i) => t.startsWith(d) ? juger(i) : null).filter(Boolean)), passe = x => x.t < now;
  const nomJ = (d, k) => k === 0 ? 'Aujourd’hui' : k === 1 ? 'Demain' : new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long' }).replace(/^./, c => c.toUpperCase());
  $('#jours').innerHTML = js.map((d, k) => { const n = cases[k].filter(x => x.k === 'ok' && !passe(x)).length; return `<button data-j="${k}" aria-pressed="${k === jour}">${nomJ(d, k)}<small>${n ? n + ' h bonne' + (n > 1 ? 's' : '') : 'aucune bonne'}</small><span class="mini" aria-hidden="true">${cases[k].map(x => `<i class="${x.k}${passe(x) ? ' pass' : ''}"></i>`).join('')}</span></button>`; }).join('');
  const l = cases[jour]; $('#best').textContent = phrase(l, nomJ(js[jour], jour), passe);
  if (!l.some(x => x.h === heure)) heure = null;
  const vus = l.filter(x => !passe(x)), sel = l.find(x => x.h === heure) || vus.find(x => x.k === 'ok') || vus.find(x => x.k === 'moy') || vus[0] || l[0];
  const NOM = { ok: 'Vas-y', moy: 'Limite', non: 'Non', nuit: 'Nuit' };
  $('#bar').innerHTML = l.map(x => `<button data-h="${x.h}" style="grid-column:${x.h + 1}" class="${passe(x) ? 'pass' : ''}" aria-pressed="${x === sel}" aria-label="${hh(x.h)} : ${NOM[x.k]}"><i class="${x.k}"></i></button>`).join('');
  $('#axe').innerHTML = [0, 6, 9, 12, 15, 18, 21].map(x => `<span style="grid-column:${x + 1}">${x} h</span>`).join('');
  const m = sel.non.map(x => `<li class="r">${h(x)}</li>`).concat(sel.moy.map(x => `<li class="o">${h(x)}</li>`));
  $('#det').innerHTML = `<h2>${hh(sel.h)} à ${sel.h === 23 ? 'minuit' : hh(sel.h + 1)} : ${sel.k === 'nuit' ? 'il fait nuit' : NOM[sel.k].toLowerCase()}</h2><div class="val"><div><b>${nb(sel.v)} km/h</b><small>vent</small></div><div><b>${nb(sel.raf)} km/h</b><small>rafales</small></div><div><b>${nb(sel.hr)} %</b><small>humidité</small></div><div><b>${nb(sel.tn)} °C</b><small>température</small></div><div><b>${nb(sel.pl, 1)} mm</b><small>pluie${sel.pr != null ? ', risque ' + nb(sel.pr) + ' %' : ''}</small></div></div>${m.length ? `<ul>${m.join('')}</ul>` : '<p>Rien ne bloque.</p>'}${sol(sel.i)}`;
  $('#tab').innerHTML = `<table><thead><tr><th>Heure</th><th>Vent</th><th>Rafales</th><th>Humidité</th><th>Temp.</th><th>Pluie</th></tr></thead><tbody>${l.map(x => `<tr class="${passe(x) ? 'pass' : ''}"><td><i class="p" style="background:var(--${x.k === 'nuit' ? 'line' : x.k})"></i>${hh(x.h)}</td><td>${nb(x.v)}</td><td>${nb(x.raf)}</td><td>${nb(x.hr)} %</td><td>${nb(x.tn)}°</td><td>${nb(x.pl, 1)}</td></tr>`).join('')}</tbody></table>`;
}
function sol(i) {
  const P = data.hourly.precipitation, s = (a, b) => P.slice(Math.max(0, a), b).reduce((x, y) => x + (y || 0), 0);
  if (type === 'racine') return `<p class="mut">Il est tombé ${nb(s(i - 119, i + 1))} mm sur les 5 jours d’avant.</p>`;
  if (type === 'engrais') { const n = P.length - i - 2; return `<p class="mut">${nb(s(i + 2, P.length))} mm annoncés sur les ${nb(n / 24)} jours qui suivent. Il en faut 15 dans les 15 jours pour que l’azote serve.</p>`; }
  return '';
}
let tour = 0;
async function charger() {
  if (!lieu) return; const moi = ++tour, L = lieu; $('#maj').disabled = true; $('#maj').textContent = 'Un instant…';
  try {
    const u = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: L.lat, longitude: L.lon, hourly: 'temperature_2m,relative_humidity_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m', daily: 'sunrise,sunset', timezone: 'Europe/Paris', wind_speed_unit: 'kmh', past_days: 5, forecast_days: 7 });
    const c = new AbortController(), m = setTimeout(() => c.abort(), 15000), r = await fetch(u, { signal: c.signal }).finally(() => clearTimeout(m)); if (!r.ok) throw 0; const d = await r.json();
    if (!d.hourly?.time?.length || !d.daily?.sunrise) throw 0; if (moi !== tour) return;
    data = { hourly: d.hourly, daily: d.daily, timezone: 'Europe/Paris', recu: Date.now(), cle: L.lat + ',' + L.lon }; garder('data', data); etatErr = '';
  } catch { if (moi !== tour) return; etatErr = 'La météo n’a pas pu être chargée. Vérifie le réseau, ou réessaie un peu plus tard avec Actualiser.'; if (data && data.cle !== L.lat + ',' + L.lon) data = null; }
  $('#maj').disabled = false; $('#maj').textContent = 'Actualiser'; rendre();
}
function placer(nom, lat, lon) { lieu = { nom, lat: +(+lat).toFixed(2), lon: +(+lon).toFixed(2) }; garder('lieu', lieu); delete $('#choix').dataset.ouvert; $('#res').innerHTML = ''; heure = null; rendre(); charger(); }
async function chercher(q, seul) {
  $('#res').textContent = 'Je cherche…';
  try {
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: q, count: 6, language: 'fr', countryCode: 'FR' })); if (!r.ok) throw 0; const l = (await r.json()).results || [];
    if (seul && l.length) return placer(l[0].name, l[0].latitude, l[0].longitude);
    $('#res').innerHTML = l.map(x => `<button data-lieu="${h(JSON.stringify([x.name, x.latitude, x.longitude]))}">${h(x.name)}${x.admin2 ? ', ' + h(x.admin2) : ''}</button>`).join('') || 'Aucune commune trouvée. Vérifie l’orthographe.';
  } catch { $('#res').textContent = 'La recherche n’a pas répondu. Vérifie le réseau, ou utilise ta position.'; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.t) { type = b.dataset.t; garder('type', type); heure = null; rendre(); $(`[data-t=${type}]`).focus(); }
  else if (b.dataset.j) { jour = +b.dataset.j; heure = null; rendre(); $(`[data-j="${jour}"]`)?.focus(); }
  else if (b.dataset.h) { heure = +b.dataset.h; rendre(); $(`[data-h="${heure}"]`)?.focus(); }
  else if (b.dataset.lieu) placer(...JSON.parse(b.dataset.lieu));
  else if (b.id === 'lieu') { $('#choix').dataset.ouvert ? delete $('#choix').dataset.ouvert : $('#choix').dataset.ouvert = 1; rendre(); }
  else if (b.id === 'maj') charger();
  else if (b.id === 'raz') { delete lim[type]; garder('lim', lim); rendre(); }
  else if (b.id === 'gps') { if (!navigator.geolocation) return void ($('#res').textContent = 'La position n’est pas disponible ici.'); $('#res').textContent = 'Je cherche ta position…'; navigator.geolocation.getCurrentPosition(p => placer('Ma position', p.coords.latitude, p.coords.longitude), () => { $('#res').textContent = 'Position refusée ou introuvable. Tape ta commune.'; }, { timeout: 15000, maximumAge: 6e5 }); }
});
$('#fl').addEventListener('submit', e => { e.preventDefault(); chercher($('#com').value.trim()); });
$('#fleur').addEventListener('change', e => { opt.fleur = e.target.checked; garder('opt', opt); rendre(); });
$('#nuit').addEventListener('change', e => { opt.nuit = e.target.checked; garder('opt', opt); rendre(); });
$('#reg').addEventListener('submit', e => e.preventDefault());
$('#reg').addEventListener('change', e => { const x = e.target, v = +x.value; if (x.value === '' || Number.isNaN(v)) return rendre(); (lim[type] ||= {})[x.dataset.r] = Math.min(+x.max, Math.max(+x.min, v)); garder('lim', lim); rendre(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && lieu && (!data || Date.now() - data.recu > 36e5)) charger(); else if (!document.hidden) rendre(); });
rendre();
// le bouton du tableau de bord peut passer la commune après le dièse : elle n'est pas envoyée au serveur de la page
const veut = new URLSearchParams(location.hash.slice(1)).get('commune');
if (lieu) charger(); else if (veut) chercher(veut, true);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
