// 3D-Bühne und Effekte der öffentlichen Startseite. Reines CSS-3D, keine Bibliothek.
// Jede Ansicht hat drei gedämpfte Federn: gier (links/rechts drehen), nick (kippen) und weg (0 = steht auf der Bühne,
// 1 = wartet hinten rechts, -1 = vorne links hinausgeflogen). Ein Wechsel setzt nur neue Ziele. Darum enden auch schnelle
// Klicks mitten in der Bewegung immer richtig. Es gibt eine einzige Bildschleife; sie stoppt, sobald alles ruht.

const held = document.querySelector(".v-held");
const ruhig = matchMedia("(prefers-reduced-motion: reduce)");
const mitMaus = matchMedia("(hover: hover) and (pointer: fine)");
const begrenzt = (x, von, bis) => Math.min(bis, Math.max(von, x));

// ---------------------------------------------------------------- Feder
class Feder {
  constructor(wert, haerte, daempfung = 1) { Object.assign(this, { wert, ziel: wert, tempo: 0, haerte, daempfung }); }
  schritt(dt) {
    const w = this.haerte;
    this.tempo += (w * w * (this.ziel - this.wert) - 2 * this.daempfung * w * this.tempo) * dt;
    this.wert += this.tempo * dt;
  }
  ruht(genau) { return Math.abs(this.ziel - this.wert) < genau && Math.abs(this.tempo) < genau * 8; }
  sofort(wert = this.ziel) { this.wert = wert; this.ziel = wert; this.tempo = 0; }
}

// ---------------------------------------------------------------- Kanten der Geräte
// Jede Platte bekommt ringsum Wände: vier gerade Stücke und je Ecke mehrere schmale. So hat das Gerät auch genau
// von der Seite gesehen eine echte Dicke. Die Helligkeit richtet sich danach, wohin das Stück zeigt (Licht von links oben).
function wandFarbe(winkel, licht) {
  const h = (0.5 + 0.5 * Math.cos(((winkel - licht) * Math.PI) / 180)) ** 1.3;
  const ton = (f) => `rgb(${[[34, 172], [46, 192], [60, 210]].map(([a, b]) => Math.round(Math.min(255, (a + (b - a) * h) * f))).join(",")})`;
  return `linear-gradient(180deg, ${ton(0.6)}, ${ton(0.92)} 14%, ${ton(1)} 50%, ${ton(0.86)} 82%, ${ton(1.35)} 95%, ${ton(1.1)})`;
}

function kantenBauen(platte) {
  const stil = getComputedStyle(platte);
  const mass = (n) => parseFloat(stil.getPropertyValue(n));
  const w = mass("--w"), h = mass("--h"), d = mass("--d"), r = mass("--r"), licht = mass("--licht") || 325;
  const wand = (x, y, laenge, winkel) => {
    const el = document.createElement("i");
    el.className = "v-wand";
    const l = laenge + 0.03;   // winzige Überlappung, damit zwischen den Stücken kein Spalt blitzt
    el.style.width = `calc(var(--e) * ${l.toFixed(3)})`;
    el.style.height = `calc(var(--e) * ${d + 0.04})`;
    el.style.transform = `translate(-50%, -50%) translate3d(calc(var(--e) * ${x.toFixed(3)}), calc(var(--e) * ${y.toFixed(3)}), 0) rotateZ(${winkel}deg) rotateX(90deg)`;
    el.style.background = wandFarbe(winkel, licht);
    return el;
  };
  const teile = document.createDocumentFragment();
  // Füllung innen: verhindert, dass durch feine Ritzen Licht fällt
  for (const z of [-0.3, 0, 0.3]) {
    const f = document.createElement("i");
    f.className = "v-fuellung";
    f.style.transform = `translateZ(calc(var(--e) * ${(z * d).toFixed(3)}))`;
    teile.append(f);
  }
  teile.append(wand(0, -h / 2, w - 2 * r, 0), wand(w / 2, 0, h - 2 * r, 90), wand(0, h / 2, w - 2 * r, 180), wand(-w / 2, 0, h - 2 * r, 270));
  const n = r > 2 ? 8 : 5, schritt = 90 / n, halb = (schritt / 2) * (Math.PI / 180);
  const ecken = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  ecken.forEach(([sx, sy], ecke) => {
    for (let i = 0; i < n; i++) {
      const winkel = ecke * 90 + (i + 0.5) * schritt, a = (winkel * Math.PI) / 180, abstand = r * Math.cos(halb);
      teile.append(wand(sx * (w / 2 - r) + abstand * Math.sin(a), sy * (h / 2 - r) - abstand * Math.cos(a), 2 * r * Math.sin(halb), winkel));
    }
  });
  platte.prepend(teile);
}

// ---------------------------------------------------------------- Bühne
function buehneStarten() {
  const $ = (sel) => held.querySelector(sel);
  const innen = $(".v-held-innen"), szene = $(".v-szene"), auswahl = $(".v-auswahl"), steuerung = $(".v-steuerung"), text = $(".v-held-text");
  const tabs = [...held.querySelectorAll(".v-wahl")];
  const ansichten = [...held.querySelectorAll(".v-ansicht")].map((el, i) => {
    el.querySelectorAll(".v-platte").forEach(kantenBauen);
    el.querySelectorAll(".v-hinten").forEach((h) => { const r = document.createElement("i"); r.className = "v-reflex"; h.append(r); });
    const stil = getComputedStyle(el), zahl = (n) => parseFloat(stil.getPropertyValue(n));
    const ruheGier = zahl("--gier"), ruheNick = zahl("--nick");
    return {
      el, ruheGier, ruheNick, breite: zahl("--bw"), hoehe: zahl("--bh"), faktor: zahl("--faktor") || 1,
      flug: el.querySelector(".v-flug"), dreh: el.querySelector(".v-dreh"), reflexe: [...el.querySelectorAll(".v-reflex")],
      hinweise: [...el.querySelectorAll(".v-hinweise li")], bild: el.querySelector(".v-schirm img"),
      gier: new Feder(ruheGier, 8, 0.82), nick: new Feder(ruheNick, 8, 0.9), weg: new Feder(i === 0 ? 0 : 1, 6.4, 0.94),
    };
  });
  const maus = { x: new Feder(0, 7), y: new Feder(0, 7) };
  const drei = new Feder(0, 7, 0.95);        // 0 = normale Bühne, 1 = 3D-Ansicht
  let aktiv = 0, gewaehlt = 0, ist3d = false, dunkel = null, sichtbar = true, laeuft = 0, zuletzt = 0;
  const NORMAL = { x: 0, y: 0, gross: 1 };   // Verschiebung und Vergrößerung in der 3D-Ansicht, je Ansicht
  ansichten.forEach((a) => { a.mitte = NORMAL; });
  let wechsel = Promise.resolve();           // läuft, solange das Bild der gewählten Ansicht noch lädt

  // ---------- Zeichnen
  function zeichnen(a) {
    const q = a.weg.wert, weite = szene.clientWidth, m = drei.wert, { mitte } = a;
    const x = q * weite * (q > 0 ? 0.62 : 0.5);
    const z = q > 0 ? -q * 900 : -q * 620;
    const s = (1 + (mitte.gross - 1) * m) / mitte.gross;
    const gier = a.gier.wert + maus.x.wert * 7 + q * (q > 0 ? 150 : 95), nick = a.nick.wert - maus.y.wert * 4;
    // Nach links fliegt es Richtung Text: dort früh ausblenden, damit der Text lesbar bleibt
    a.el.style.opacity = begrenzt(q < 0 ? 1.1 + q * 3.2 : 1.28 - q * 1.6, 0, 1).toFixed(3);
    a.el.style.transform = m && mitte !== NORMAL ? `translate(${(mitte.x * m).toFixed(1)}px, ${(mitte.y * m).toFixed(1)}px)` : "";
    a.flug.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) scale3d(${s}, ${s}, ${s})`;
    a.dreh.style.transform = `rotateX(${nick.toFixed(2)}deg) rotateY(${gier.toFixed(2)}deg)`;
    const licht = begrenzt(Math.sin(((gier + 22) * Math.PI) / 180) * 48, -50, 50) + maus.y.wert * 4;
    a.reflexe.forEach((r) => { r.style.transform = `translateX(${(licht * 0.55).toFixed(2)}%)`; });
    a.hinweise.forEach((h, i) => {
      const tiefe = i ? 26 : 18;
      h.style.transform = `translate(${(maus.x.wert * tiefe).toFixed(1)}px, ${(maus.y.wert * tiefe * 0.6).toFixed(1)}px)`;
    });
  }

  function bild(zeit) {
    laeuft = 0;
    const vergangen = Math.min(0.05, (zeit - zuletzt) / 1000 || 0.016);
    zuletzt = zeit;
    let ruht = true;
    const federn = [[maus.x, 0.002], [maus.y, 0.002], [drei, 0.001]];
    for (const a of ansichten) if (!a.el.hidden) federn.push([a.gier, 0.03], [a.nick, 0.03], [a.weg, 0.002]);
    for (const [f, genau] of federn) {
      if (ruhig.matches) f.sofort();
      else for (let i = 0; i < 4; i++) f.schritt(vergangen / 4);
      if (f.ruht(genau)) f.sofort(); else ruht = false;
    }
    for (const a of ansichten) {
      if (a.el.hidden) continue;
      zeichnen(a);
      if (a !== ansichten[aktiv] && Math.abs(a.weg.wert) > 0.82) { a.el.hidden = true; a.weg.sofort(); }
    }
    if (!ist3d && drei.wert === 0) {
      ansichten.filter((a) => a.mitte !== NORMAL).forEach((a) => { a.mitte = NORMAL; a.el.style.removeProperty("--gross"); zeichnen(a); });
    }
    if (!ruht) weiter();
  }
  function weiter() { if (!laeuft && sichtbar) laeuft = requestAnimationFrame(bild); }
  function starten() { if (!laeuft) { zuletzt = performance.now(); weiter(); } }

  // ---------- Bilder: erst laden, wenn sie gebraucht werden
  function farbeSetzen(a) {
    if (dunkel === null) return;             // folgt noch dem Gerät (prefers-color-scheme im <picture>)
    a.bild.parentElement.querySelectorAll('source[srcset*="-dunkel"]').forEach((q) => { q.media = dunkel ? "all" : "not all"; });
  }
  function bildBereit(a) {
    farbeSetzen(a);
    a.bild.loading = "eager";
    const spaetestens = new Promise((r) => setTimeout(r, 1200));   // ein Ladefehler darf den Wechsel nicht aufhalten
    return Promise.race([a.bild.decode().catch(() => {}), spaetestens]);
  }

  // ---------- Ansicht wechseln
  function tabsZeigen() {
    tabs.forEach((t, i) => { t.setAttribute("aria-selected", String(i === gewaehlt)); t.tabIndex = i === gewaehlt ? 0 : -1; });
  }
  function waehlen(nr, richtung) { if (!ist3d) wechsel = wechseln(nr, richtung); }
  async function wechseln(nr, richtung) {
    nr = (nr + ansichten.length) % ansichten.length;
    if (nr === gewaehlt) return;
    richtung = richtung || Math.sign(nr - gewaehlt);
    gewaehlt = nr;
    tabsZeigen();
    await bildBereit(ansichten[nr]);
    if (gewaehlt !== nr || aktiv === nr) return;     // inzwischen wurde etwas anderes gewählt
    const alt = ansichten[aktiv], neu = ansichten[nr];
    alt.el.classList.add("v-geht", "v-offen");
    alt.el.inert = true;
    alt.weg.ziel = -richtung;
    if (neu.el.hidden) {
      neu.weg.sofort(richtung);
      neu.gier.sofort(neu.ruheGier); neu.nick.sofort(neu.ruheNick);
      neu.el.hidden = false;
      neu.el.classList.add("v-geht");
      void neu.el.offsetWidth;                       // damit Titel und Hinweise weich hereinkommen
    }
    neu.weg.ziel = 0;
    neu.el.inert = false;
    neu.el.classList.remove("v-geht");
    aktiv = nr;
    if (ruhig.matches) { bild(performance.now()); return; }
    zeichnen(neu);
    starten();
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => waehlen(i));
    t.addEventListener("pointerenter", () => bildBereit(ansichten[i]));
  });
  $(".v-wahlen").addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;  // Tasten des Browsers, z. B. Alt + Pfeil für „Zurück“
    const ziel = { ArrowRight: gewaehlt + 1, ArrowDown: gewaehlt + 1, ArrowLeft: gewaehlt - 1, ArrowUp: gewaehlt - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (ziel === undefined) return;
    e.preventDefault();
    waehlen(ziel, { Home: -1, End: 1 }[e.key] || Math.sign(ziel - gewaehlt));
    tabs[gewaehlt].focus();
  });
  $("#ansicht-zurueck").addEventListener("click", () => waehlen(gewaehlt - 1, -1));
  $("#ansicht-weiter").addEventListener("click", () => waehlen(gewaehlt + 1, 1));

  // ---------- Neigung zur Maus
  held.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || ruhig.matches || zug) return;
    const r = held.getBoundingClientRect();
    maus.x.ziel = begrenzt(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    maus.y.ziel = begrenzt(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    starten();
  });
  held.addEventListener("pointerleave", () => { maus.x.ziel = 0; maus.y.ziel = 0; starten(); });

  // ---------- Ziehen mit Maus oder Finger, mit Nachlauf
  let zug = null, heimkehr = 0;
  function heimdrehen(a) {                           // auf kürzestem Weg zurück in die Ruhelage
    a.gier.ziel = a.ruheGier + 360 * Math.round((a.gier.wert - a.ruheGier) / 360);
    a.nick.ziel = a.ruheNick;
    starten();
  }
  function heimkehrPlanen(a) {                       // in der normalen Ansicht soll der Bildschirm nicht verdreht stehen bleiben
    clearTimeout(heimkehr);
    if (!ist3d) heimkehr = setTimeout(() => { if (!ist3d && !zug) heimdrehen(a); }, 2500);
  }
  innen.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) { if (zug) heimkehrPlanen(zug.a); zug = null; szene.classList.remove("v-zieht"); return; }   // zweiter Finger: vergrößern, nicht drehen
    if (e.button || e.target.closest("button, a") || !(ist3d || e.target.closest(".v-szene"))) return;
    clearTimeout(heimkehr);
    const a = ansichten[aktiv];
    zug = { id: e.pointerId, x: e.clientX, y: e.clientY, gier: a.gier.wert, nick: a.nick.wert, a, spur: [[e.timeStamp, e.clientX]] };
  });
  innen.addEventListener("pointermove", (e) => {
    if (!zug || e.pointerId !== zug.id) return;
    if (!e.buttons) { loslassen(e); return; }        // außerhalb losgelassen: das Ende kam nie an
    const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
    if (!zug.zieht) {
      if (Math.hypot(dx, dy) < 5) return;
      zug.zieht = true;
      szene.classList.add("v-zieht");
      try { innen.setPointerCapture(e.pointerId); } catch { /* Zeiger ist schon wieder weg */ }
    }
    zug.spur.push([e.timeStamp, e.clientX]);
    if (zug.spur.length > 6) zug.spur.shift();
    zug.a.gier.sofort(zug.gier + dx * 0.42);
    if (ist3d || e.pointerType === "mouse") zug.a.nick.sofort(begrenzt(zug.nick - dy * 0.22, -52, 14));
    starten();
  });
  const loslassen = (e) => {
    if (!zug || e.pointerId !== zug.id) return;
    const [t0, x0] = zug.spur[0], [t1, x1] = zug.spur[zug.spur.length - 1];
    const steht = e.timeStamp - t1 > 90;             // vor dem Loslassen angehalten: kein Nachlauf
    if (zug.zieht && !ruhig.matches && !steht && t1 > t0) zug.a.gier.ziel += begrenzt(((x1 - x0) / (t1 - t0)) * 110, -200, 200);
    heimkehrPlanen(zug.a);
    zug = null;
    szene.classList.remove("v-zieht");
    starten();
  };
  innen.addEventListener("pointerup", loslassen);
  innen.addEventListener("pointercancel", loslassen);

  // ---------- 3D-Ansicht
  // Solange sie offen ist, steht die Seite still und die Bühne füllt das Fenster. Gemessen wird darum immer das Sichtbare.
  function ausmessen() {
    const tiefste = Math.max(0, held.offsetTop + held.offsetHeight - innerHeight);
    if (scrollY > tiefste) scrollTo({ top: tiefste, behavior: "instant" });
    steuerung.style.bottom = `${Math.max(0, innerHeight - held.getBoundingClientRect().bottom)}px`;
    const a = ansichten[aktiv], h = held.getBoundingClientRect(), s = szene.getBoundingClientRect();
    const platte = a.el.querySelector(".v-platte");
    const e = platte.offsetWidth / parseFloat(getComputedStyle(platte).getPropertyValue("--w")) / a.mitte.gross;
    // Frei ist der Platz zwischen der festen Leiste und den Knöpfen, soweit er gerade zu sehen ist
    const oben = Math.max(h.top, 0) + 88, unten = steuerung.getBoundingClientRect().top;
    const geraet = a.el.querySelector(".v-geraet");
    const gross = begrenzt(Math.min((h.width * 0.94) / (a.breite * e), ((unten - oben) * 0.94) / (a.hoehe * e)), 0.2, 1.7);
    a.mitte = { x: h.left + h.width / 2 - (s.left + geraet.offsetLeft), y: (oben + unten) / 2 - (s.top + geraet.offsetTop), gross };
    a.el.style.setProperty("--gross", gross.toFixed(4));
  }
  let wunschNr = 0;
  async function dreiD(an, fokus = true) {
    const wunsch = ++wunschNr;
    for (let w; an && w !== wechsel;) { w = wechsel; await w; }   // auch auf einen Wechsel warten, der inzwischen dazukam
    if (an === ist3d || wunsch !== wunschNr) return;              // inzwischen abgebrochen
    ist3d = an;
    clearTimeout(heimkehr);
    document.body.classList.toggle("v-fest", an);
    held.classList.toggle("v-ist-3d", an);
    steuerung.hidden = !an;
    if (an) { ausmessen(); schirmKnopf(); }
    for (const el of [text, auswahl, ansichten[aktiv].el.querySelector(".v-ansicht-text")]) el.inert = an;
    if (!an) heimdrehen(ansichten[aktiv]);
    drei.ziel = an ? 1 : 0;
    if (fokus) $(an ? "#drei-d-schliessen" : "#drei-d-oeffnen").focus({ preventScroll: true });
    starten();
  }
  const drehen = (grad) => { ansichten[aktiv].gier.ziel += grad; starten(); };
  const istDunkel = () => dunkel ?? matchMedia("(prefers-color-scheme: dark)").matches;
  function schirmKnopf() { $("#schirm-farbe > span").textContent = istDunkel() ? "Bildschirm hell" : "Bildschirm dunkel"; }
  $("#drei-d-oeffnen").addEventListener("click", () => dreiD(true));
  $("#drei-d-schliessen").addEventListener("click", () => dreiD(false));
  $("#drehen-links").addEventListener("click", () => drehen(-45));
  $("#drehen-rechts").addEventListener("click", () => drehen(45));
  $("#schirm-farbe").addEventListener("click", () => {
    dunkel = !istDunkel();
    ansichten.forEach(farbeSetzen);
    schirmKnopf();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") wunschNr++;             // auch ein Öffnen abbrechen, das noch auf ein Bild wartet
    if (!ist3d || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("#demo-dialog")?.open) return;
    if (e.key === "Escape") dreiD(false);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); drehen(e.key === "ArrowLeft" ? -15 : 15); }
  });
  // Wer oben auf das Logo oder einen Abschnitt tippt, verlässt die 3D-Ansicht
  document.addEventListener("click", (e) => {
    if (e.target.closest(".v-leiste a, .v-sprung, [data-demo]")) wunschNr++;
    if (ist3d && e.target.closest(".v-leiste a:not([data-demo]), .v-sprung")) dreiD(false, false);
  });
  addEventListener("beforeprint", () => { if (ist3d) { dreiD(false, false); drei.sofort(); bild(performance.now()); } });
  addEventListener("resize", () => { if (ist3d) ausmessen(); ansichten.filter((a) => !a.el.hidden).forEach(zeichnen); });

  new IntersectionObserver((e) => {
    sichtbar = e[e.length - 1].isIntersecting;
    if (sichtbar) starten(); else if (ist3d) dreiD(false, false);
  }).observe(held);
  ansichten[0].el.querySelector(".v-deckel").addEventListener("animationend", () => ansichten[0].el.classList.add("v-offen"));
  zeichnen(ansichten[0]);
}

// ---------------------------------------------------------------- Effekte beim Scrollen
function scrollEffekte() {
  if (ruhig.matches || !("IntersectionObserver" in window)) return;
  const teile = [...document.querySelectorAll(".v-band, .v-abschnitt > .v-zeile, .v-abschnitt > h2, .v-einleitung, .v-raster > .v-karte, .v-zeigen-text, .v-zeigen-bild, .v-schritte > li, .v-aufruf, .v-fragen details")]
    .filter((el) => el.getBoundingClientRect().top > innerHeight);   // was schon zu sehen ist, bleibt, wie es ist
  const zeigen = (el) => {
    el.classList.remove("v-kommt", "v-strich-kommt");
    setTimeout(() => { el.classList.remove("v-bewegt"); el.style.removeProperty("--nr"); }, 1800);
  };
  const blick = new IntersectionObserver((e) => e.forEach((x) => {
    if (!x.isIntersecting && x.boundingClientRect.top > 0) return;  // auch zeigen, was beim Springen übersprungen wurde
    blick.unobserve(x.target);
    zeigen(x.target);
  }), { rootMargin: "0px 0px -8% 0px" });
  for (const el of teile) {
    if (el.matches(".v-raster > *, .v-schritte > li")) el.style.setProperty("--nr", String([...el.parentElement.children].indexOf(el) % 4));
    el.classList.add("v-kommt");
    if (el.matches(".v-schritte > li")) el.classList.add("v-strich-kommt");
    void el.offsetWidth;
    el.classList.add("v-bewegt");
    blick.observe(el);
  }
}

function kartenLicht() {
  if (ruhig.matches || !mitMaus.matches) return;
  document.querySelectorAll(".v-karte").forEach((karte) => {
    const schein = document.createElement("i");
    schein.className = "v-schein";
    schein.setAttribute("aria-hidden", "true");
    karte.prepend(schein);
    karte.addEventListener("pointermove", (e) => {
      if (karte.classList.contains("v-bewegt")) return;
      const r = karte.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      karte.classList.add("v-neigt");
      schein.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
      karte.style.transform = `perspective(900px) rotateX(${((0.5 - y / r.height) * 4).toFixed(2)}deg) rotateY(${((x / r.width - 0.5) * 4).toFixed(2)}deg)`;
    });
    karte.addEventListener("pointerleave", () => {
      karte.style.transform = "";
      setTimeout(() => { if (!karte.matches(":hover")) karte.classList.remove("v-neigt"); }, 200);
    });
  });
}

if (held) buehneStarten();
scrollEffekte();
kartenLicht();
