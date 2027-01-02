// app/api.js: Jede Anfrage endet nach einer Zeitgrenze mit verständlicher Meldung, auch wenn der Server nie antwortet.
// Dazu: Hochladen beim zweiten Versuch mit demselben Pfad.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as api from "../../app/api.js";

const nie = () => new Promise(() => {});
let antwort, signale;
globalThis.fetch = (url, o) => { signale.push(o.signal); return antwort(o); };
const durch = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const datei = { type: "application/pdf" };

const FAELLE = [
  ["lesen", 60, () => api.lesen("x")], ["funktion", 60, () => api.funktion("x")], ["anmelden", 60, () => api.anmelden("a@b.at", "x")],
  ["mappe", 120, () => api.mappe("unterschreiben", {})], ["analyse", 120, () => api.analysePdf({})], ["demo", 120, () => api.demoStarten()],
  ["hochladen", 300, () => api.hochladen("a/b", datei)],
];

for (const [name, sekunden, tun] of FAELLE) {
  test(`${name}: nach ${sekunden} Sekunden ohne Antwort ist Schluss`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const koerperNie = { ok: true, status: 200, headers: new Headers(), text: nie, json: nie, blob: nie };
    // Der Server antwortet nie, oder die Antwort bleibt mittendrin stehen (das Hochladen ist dann schon erledigt)
    for (const a of name === "hochladen" ? [nie] : [nie, async () => koerperNie]) {
      antwort = a; signale = [];
      let fehler = null;
      tun().then(() => assert.fail("kein Fehler"), (e) => { fehler = e; });
      await durch();
      t.mock.timers.tick(sekunden * 1000 - 1);
      await durch();
      assert.equal(fehler, null, "zu früh abgebrochen");
      assert.equal(signale[0].aborted, false);
      t.mock.timers.tick(1);
      await durch();
      assert.equal(fehler?.status, 0);
      assert.match(fehler.message, /^Das dauert zu lange\. Bitte Internet prüfen/);
      assert.equal(signale[0].aborted, true, "die Anfrage selbst wird abgebrochen");
    }
  });
}

test("Zeitgrenze braucht kein AbortSignal.timeout (ältere Geräte)", async () => {
  const alt = AbortSignal.timeout;
  AbortSignal.timeout = undefined;
  try {
    antwort = async () => new Response("[1]", { status: 200 }); signale = [];
    assert.deepEqual(await api.lesen("x"), [1]);
  } finally { AbortSignal.timeout = alt; }
});

test("Hochladen: „gibt es schon“ zählt nur beim zweiten Versuch als hochgeladen", async () => {
  for (const [status, body] of [[400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" }],
    [409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" }], [400, { message: "The resource already exists" }]]) {
    antwort = async () => new Response(JSON.stringify(body), { status }); signale = [];
    await api.hochladen("a/b", datei, { schonGesendet: true });
    await assert.rejects(api.hochladen("a/b", datei), (e) => e.status === status && /Hochladen hat nicht geklappt/.test(e.message));
  }
  antwort = async (o) => new Response(JSON.stringify(o.method === "POST" && o.body === datei ? { statusCode: "403", message: "nicht erlaubt" } : false), { status: o.body === datei ? 400 : 200 });
  await assert.rejects(api.hochladen("a/b", datei, { schonGesendet: true }), /nicht erlaubt/);
});
