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
// optionen = { liste: () => Zeile[], laden: () => Promise, veraltet: () => boolean, aktiv: (z) => boolean,
//              beschreiben: (z) => string, oeffnen: (id) => void }
// Gibt zuruecksetzen() zurück (beim Abmelden: Feld, Treffer und Ansage leeren).
const MAX = 8;
let eingerichtet = null;

export function sucheEinrichten(optionen) {
  const feld = document.getElementById("schnellsuche");
  const box = document.getElementById("schnellsuche-treffer");
  const ansage = document.getElementById("schnellsuche-status");
  if (!feld || !box) return () => {};
  if (eingerichtet) return eingerichtet;
  let treffer = [];
  let aktiv = -1;
  let laedt = null;
  let fehler = false;

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const hinweis = (t) => `<li class="schnellsuche-leer" role="option" aria-disabled="true">${esc(t)}</li>`;
  const sagen = (t) => { if (ansage) ansage.textContent = t; };
  const markieren = (n) => {
    aktiv = n;
    box.querySelectorAll("[data-id]").forEach((o, i) => o.setAttribute("aria-selected", String(i === n)));
    if (n >= 0) feld.setAttribute("aria-activedescendant", `schnellsuche-${n}`);
    else feld.removeAttribute("aria-activedescendant");
  };
  const zeigen = () => {
    const eingabe = feld.value;
    const alle = sucheTreffer(optionen.liste(), eingabe, optionen.aktiv, MAX + 1);
    treffer = alle.slice(0, MAX);
    if (!eingabe.trim()) { box.innerHTML = ""; sagen(""); }
    else if (!treffer.length) {
      const t = laedt ? "Wird geladen …" : fehler ? "Suche gerade nicht möglich. Bitte später noch einmal." : "Niemand gefunden";
      box.innerHTML = hinweis(t);
      sagen(t);
    } else {
      box.innerHTML = treffer.map((z, i) => `<li role="option" id="schnellsuche-${i}" aria-selected="false" data-id="${esc(z.id)}">
        <span class="schnellsuche-name">${esc(`${z.person?.nachname || ""} ${z.person?.vorname || ""}`)}</span>
        <span class="schnellsuche-info">${esc(optionen.beschreiben(z))}</span></li>`).join("")
        + (alle.length > MAX ? hinweis("Weitere Treffer: bitte genauer suchen") : "");
      sagen(alle.length > MAX ? `Mehr als ${MAX} Treffer, bitte genauer suchen` : `${treffer.length} ${treffer.length === 1 ? "Treffer" : "Treffer"}`);
    }
    feld.setAttribute("aria-expanded", String(Boolean(eingabe.trim())));
    markieren(-1);
  };
  const schliessen = () => { box.innerHTML = ""; feld.setAttribute("aria-expanded", "false"); markieren(-1); };
  const leeren = () => { feld.value = ""; zeigen(); };
  const oeffnen = (id) => { leeren(); feld.blur(); optionen.oeffnen(id); };

  // Beim Fokus das Verzeichnis holen, wenn es fehlt oder älter als eine Minute ist (neu angelegte Personen, Austritte)
  const auffrischen = async () => {
    if (laedt || (optionen.liste().length && !optionen.veraltet())) return;
    fehler = false;
    laedt = optionen.laden().catch(() => { fehler = true; });
    if (feld.value) zeigen();
    await laedt;
    laedt = null;
    if (document.activeElement === feld && feld.value) zeigen();
  };
  feld.addEventListener("focus", () => { auffrischen(); if (feld.value) zeigen(); });
  feld.addEventListener("blur", schliessen);
  feld.addEventListener("input", zeigen);
  feld.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && treffer.length) { e.preventDefault(); markieren((aktiv + 1) % treffer.length); }
    else if (e.key === "ArrowUp" && treffer.length) { e.preventDefault(); markieren(aktiv <= 0 ? treffer.length - 1 : aktiv - 1); }
    else if (e.key === "Enter" && treffer.length) { e.preventDefault(); oeffnen(treffer[Math.max(aktiv, 0)].id); }
    else if (e.key === "Escape") { e.stopPropagation(); leeren(); }
  });
  box.addEventListener("mousedown", (e) => e.preventDefault());   // Fokus bleibt im Feld bis zum Klick
  box.addEventListener("click", (e) => {
    const o = e.target.closest("[data-id]");
    if (o) oeffnen(o.dataset.id);
  });

  // Strg+K / Cmd+K überall (auch aus einem Feld heraus, wie in anderen Programmen);
  // „/“ nur, wenn man nicht gerade in einem Feld schreibt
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

  eingerichtet = () => { feld.value = ""; schliessen(); sagen(""); fehler = false; };
  return eingerichtet;
}
