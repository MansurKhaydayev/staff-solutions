// Schnelle Suche: Mitarbeiter von jeder Seite aus finden (Seitenleiste, Strg+K oder „/“).
// Der reine Teil (normalisieren, sucheTreffer) wird mit Node getestet.

// Klein, ohne Akzente (é → e, ü → u), ß → ss, ohne Leerzeichen am Rand
export function normalisieren(text) {
  return String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss").toLowerCase().trim();
}

const name = (z) => `${z.person?.vorname || ""} ${z.person?.nachname || ""}`;

// Jedes Wort der Eingabe muss im Vor- oder Nachnamen vorkommen. Aktive zuerst, darin nach Nachname, Vorname.
export function sucheTreffer(liste, eingabe, aktiv, max = 8) {
  const woerter = normalisieren(eingabe).split(/\s+/).filter(Boolean);
  if (!woerter.length) return [];
  const sortName = (z) => `${z.person?.nachname || ""} ${z.person?.vorname || ""}`;
  return liste
    .filter((z) => { const n = normalisieren(name(z)); return woerter.every((w) => n.includes(w)); })
    .sort((a, b) => (Number(aktiv(b)) - Number(aktiv(a))) || sortName(a).localeCompare(sortName(b), "de"))
    .slice(0, max);
}

// ------------------------------------------------------------------ Oberfläche (Seitenleiste)
// optionen = { liste: () => Zeile[], laden: () => Promise, aktiv: (z) => boolean,
//              beschreiben: (z) => string, oeffnen: (id) => void }
let eingerichtet = false;

export function sucheEinrichten(optionen) {
  const feld = document.getElementById("schnellsuche");
  const box = document.getElementById("schnellsuche-treffer");
  if (!feld || !box || eingerichtet) return;
  eingerichtet = true;
  let treffer = [];
  let aktiv = -1;
  let laedt = null;

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const markieren = (n) => {
    aktiv = n;
    box.querySelectorAll("[role=option]").forEach((o, i) => o.setAttribute("aria-selected", String(i === n)));
    if (n >= 0) feld.setAttribute("aria-activedescendant", `schnellsuche-${n}`);
    else feld.removeAttribute("aria-activedescendant");
  };
  const zeigen = () => {
    const eingabe = feld.value;
    treffer = sucheTreffer(optionen.liste(), eingabe, optionen.aktiv);
    if (!eingabe.trim()) box.innerHTML = "";
    else if (!treffer.length) box.innerHTML = '<li class="schnellsuche-leer" role="presentation">Niemand gefunden</li>';
    else {
      box.innerHTML = treffer.map((z, i) => `<li role="option" id="schnellsuche-${i}" aria-selected="false" data-id="${esc(z.id)}">
        <span class="schnellsuche-name">${esc(`${z.person?.nachname || ""} ${z.person?.vorname || ""}`)}</span>
        <span class="schnellsuche-info">${esc(optionen.beschreiben(z))}</span></li>`).join("");
    }
    feld.setAttribute("aria-expanded", String(Boolean(eingabe.trim())));
    markieren(-1);
  };
  const leeren = () => { feld.value = ""; zeigen(); };
  const oeffnen = (id) => { leeren(); feld.blur(); optionen.oeffnen(id); };

  // Beim ersten Fokus das Verzeichnis holen, falls die Liste noch nicht geladen ist
  feld.addEventListener("focus", async () => {
    if (laedt || optionen.liste().length) return;
    laedt = optionen.laden().catch(() => {});
    await laedt;
    laedt = null;
    if (feld.value) zeigen();
  });
  feld.addEventListener("input", zeigen);
  feld.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && treffer.length) { e.preventDefault(); markieren((aktiv + 1) % treffer.length); }
    else if (e.key === "ArrowUp" && treffer.length) { e.preventDefault(); markieren(aktiv <= 0 ? treffer.length - 1 : aktiv - 1); }
    else if (e.key === "Enter" && treffer.length) { e.preventDefault(); oeffnen(treffer[Math.max(aktiv, 0)].id); }
    else if (e.key === "Escape") { e.stopPropagation(); leeren(); }
  });
  box.addEventListener("mousedown", (e) => e.preventDefault());   // Fokus bleibt im Feld bis zum Klick
  box.addEventListener("click", (e) => {
    const o = e.target.closest("[role=option]");
    if (o) oeffnen(o.dataset.id);
  });

  // Strg+K / Cmd+K oder „/“ – aber nicht, während man in einem anderen Feld schreibt
  document.addEventListener("keydown", (e) => {
    const ziel = document.activeElement;
    const schreibt = ziel && (ziel.matches("input, textarea, select") || ziel.isContentEditable);
    const kuerzel = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
    if (!kuerzel && (e.key !== "/" || schreibt || e.ctrlKey || e.metaKey || e.altKey)) return;
    if (document.getElementById("ansicht-programm")?.hidden) return;
    e.preventDefault();
    document.querySelector(".kopf")?.classList.add("menue-offen");
    document.getElementById("menue-knopf")?.setAttribute("aria-expanded", "true");
    feld.focus();
    feld.select();
  });
}
