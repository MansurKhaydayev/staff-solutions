// Prüft zwei Dinge:
// 1. Die Schrift kommt vom eigenen Server, kein Aufruf geht an fremde Server (Datenschutz), auch mit den
//    Sicherheits-Einstellungen aus netlify.toml.
// 2. Telefon und E-Mail in der Mitarbeiterliste brechen nie mitten im Wort um.
// Nur erfundene Demo-Daten. Aufruf: NODE_PATH=$(npm root -g) node tests/ui/liste_schrift.test.js app /tmp/ui
const fs = require("fs");
const path = require("path");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE, WURZEL } = require("./mock.js");
const { startDaten, startRpc } = require("./demo_startseite.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const BREITEN = [1440, 1280, 1180, 1024, 820, 740, 390, 320];
const ADRESSEN = ["person1@demo.invalid", "maximiliane.oberhuber-steinbacher@demofit-steiermark.invalid", "ana_li@demo.invalid"];
const SUPABASE = "https://dzvalpnptlbrogfkunbr.supabase.co/";

// läuft im Browser: Zeilenumbrüche innerhalb der Kontakt-Links, die nicht an einer Trennstelle der Adresse liegen
function schlechteUmbrueche() {
  const schlecht = [];
  for (const a of document.querySelectorAll("#liste td.kontakt a")) {
    const zeichen = [];
    const lauf = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    for (let k = lauf.nextNode(); k; k = lauf.nextNode()) {
      for (let i = 0; i < k.length; i++) {
        const b = document.createRange();
        b.setStart(k, i); b.setEnd(k, i + 1);
        zeichen.push([k.data[i], b.getBoundingClientRect().top]);
      }
    }
    const telefon = a.protocol === "tel:";
    for (let i = 1; i < zeichen.length; i++) {
      const umbruch = Math.abs(zeichen[i][1] - zeichen[i - 1][1]) > 4;
      if (umbruch && (telefon || !/[@._-]/.test(zeichen[i - 1][0] + zeichen[i][0]))) {
        schlecht.push(`${a.textContent} nach „${zeichen.slice(0, i).map((z) => z[0]).join("")}“`);
      }
    }
  }
  return schlecht;
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    const d = startDaten(demoDaten);
    const rpc = startRpc(d);
    const listenName = Object.keys(rpc).find((n) => n.includes("mitarbeiter")) || "";
    const urspruenglich = rpc[listenName];
    rpc[listenName] = async (...a) => {
      const antwort = await urspruenglich(...a);
      if (Array.isArray(antwort)) antwort.forEach((z, i) => { if (z.email) z.email = ADRESSEN[i % ADRESSEN.length]; });
      return antwort;
    };
    const p = await neueSeite(browser, d, { rpc });

    // Seite mit genau den Sicherheits-Einstellungen ausliefern, die Netlify später mitschickt
    const csp = fs.readFileSync(path.join(__dirname, "../../netlify.toml"), "utf8").match(/Content-Security-Policy = "([^"]+)"/)[1];
    await p.route(ADRESSE, async (r) => {
      const antwort = await r.fetch();
      await r.fulfill({ response: antwort, headers: { ...antwort.headers(), "content-security-policy": csp } });
    });
    const fremd = [], gesperrt = [];
    p.on("request", (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(WURZEL) && !r.url().startsWith(SUPABASE)) fremd.push(r.url()); });
    p.on("console", (m) => { if (/Content Security Policy/i.test(m.text()) && /font|stylesheet/i.test(m.text())) gesperrt.push(m.text()); });

    await anmelden(p, "admin@demo.invalid");
    const schriften = await p.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.family.includes("Plus Jakarta Sans") && f.status === "loaded").length;
    });
    pruefe(schriften > 0, "Schrift Plus Jakarta Sans ist vom eigenen Server geladen");
    pruefe(!/google|gstatic/.test(csp), "netlify.toml erlaubt keine Google-Server mehr");

    await p.evaluate(() => { location.hash = "#mitarbeiter"; });
    await p.waitForSelector("#liste td.kontakt a[href^='mailto:']");
    const lang = await p.locator("#liste td.kontakt a", { hasText: "oberhuber" }).count();
    pruefe(lang > 0, "Liste enthält zur Probe eine sehr lange E-Mail-Adresse");
    pruefe(await p.evaluate((l) => [...document.querySelectorAll("#liste td.kontakt a[href^='mailto:']")]
      .every((a) => a.textContent === a.getAttribute("href").slice(7) && l.includes(a.textContent)), ADRESSEN), "E-Mail-Adressen bleiben beim Kopieren unverändert");
    for (const breite of BREITEN) {
      await p.setViewportSize({ width: breite, height: 900 });
      await p.waitForTimeout(100);
      const s = await p.evaluate(schlechteUmbrueche);
      pruefe(s.length === 0, `Kontakt bei ${breite} px: kein Umbruch mitten im Wort ${s.slice(0, 2).join(" | ")}`);
      const ueber = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      pruefe(ueber <= 1, `Liste bei ${breite} px: Seite läuft nicht seitlich über (${ueber} px)`);
      // iPad: Die Vertrag-Spalte darf rechts nicht abgeschnitten sein (1024 mit Seitenleiste ist zu schmal, dort wird gewischt)
      const rest = await p.evaluate(() => { const r = document.querySelector("#seite-mitarbeiter .tabelle-rahmen"); return r.scrollWidth - r.clientWidth; });
      if (breite !== 1024) pruefe(rest <= 1, `Liste bei ${breite} px: Tabelle rechts nicht abgeschnitten (${rest} px)`);
    }
    pruefe(fremd.length === 0, `Kein Aufruf an fremde Server ${[...new Set(fremd)].join(", ")}`);
    pruefe(gesperrt.length === 0, `Sicherheits-Einstellungen sperren die Schrift nicht ${gesperrt.slice(0, 1).join("")}`);
    pruefe(p.jsFehler.length === 0, `Keine JavaScript-Fehler ${p.jsFehler.join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Schrift und Kontakt-Spalte in Ordnung.");
})();
