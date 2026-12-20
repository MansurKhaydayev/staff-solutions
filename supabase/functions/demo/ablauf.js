// Ablauf der Edge Function „demo“ (ohne Deno, damit er mit Node getestet werden kann).
// Alle Zugriffe nach außen (Auth, Datenbank, Speicher) kommen über „abh“ herein.

export class Meldung extends Error {}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Prüft die Angaben aus dem Formular der Startseite. Gibt einen Fehlertext oder null zurück.
export function eingabePruefen(d) {
  const vorname = String(d?.vorname ?? "").trim();
  const email = String(d?.email ?? "").trim().toLowerCase();
  const passwort = String(d?.passwort ?? "");
  const firma = String(d?.firma ?? "").trim();
  if (!vorname || vorname.length > 60) return "Bitte gib deinen Vornamen ein.";
  if (!EMAIL.test(email) || email.length > 200) return "Bitte gib eine gültige E-Mail-Adresse ein.";
  if (passwort.length < 8 || passwort.length > 72) return "Das Passwort braucht mindestens 8 Zeichen.";
  if (firma.length > 80) return "Der Firmenname ist zu lang.";
  return null;
}

// Erfundene Anmeldebestätigung als kleine PDF (nur Standardschrift, nur ASCII-Text)
export function demoPdf() {
  const text = [
    "Anmeldebestaetigung (DEMO)",
    "Dieses Dokument ist erfunden und gehoert zur Demo-Firma.",
    "In der echten Anwendung liegt hier die Bestaetigung der Sozialversicherung.",
  ];
  const zeilen = text.map((t, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 60 ${770 - i * 28} Td (${t}) Tj ET`).join("\n");
  const objekte = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${zeilen.length} >>\nstream\n${zeilen}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const stellen = [];
  objekte.forEach((o, i) => { stellen.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
  for (const s of stellen) pdf += `${String(s).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

// Abgelaufene Demos löschen: Dateien, Daten, Zugänge. Fehler bei einer Firma halten die anderen nicht auf.
export async function aufraeumen(abh) {
  const liste = (await abh.rpcAlsDienst("demo_abgelaufen", {})) || [];
  let geloescht = 0;
  for (const f of liste) {
    try {
      if (f.dateien?.length) await abh.dateienLoeschen(f.dateien);
      await abh.rpcAlsDienst("demo_loeschen", { p_org: f.organisation_id });
      for (const u of f.benutzer || []) await abh.benutzerLoeschen(u);
      geloescht++;
    } catch (e) {
      abh.log?.(`Demo ${f.organisation_id} nicht gelöscht: ${e.message}`);
    }
  }
  return geloescht;
}

// Neue Demo anlegen. daten: Formular, ip: Adresse des Anfragenden (nur als Hash gespeichert)
export async function demoAnlegen(daten, ip, abh) {
  if (String(daten?.website ?? "") !== "") throw new Meldung("Die Demo konnte nicht angelegt werden.");
  const fehler = eingabePruefen(daten);
  if (fehler) throw new Meldung(fehler);
  await aufraeumen(abh).catch((e) => abh.log?.(`Aufräumen fehlgeschlagen: ${e.message}`));

  const email = String(daten.email).trim().toLowerCase();
  const vorname = String(daten.vorname).trim();
  const firma = String(daten.firma ?? "").trim();
  const nutzer = await abh.benutzerAnlegen(email, String(daten.passwort), vorname);
  if (nutzer.vorhanden) throw new Meldung("Für diese E-Mail gibt es schon einen Zugang. Bitte melde dich mit „Anmelden“ an.");

  let demo;
  try {
    const ergebnis = await abh.rpcAlsDienst("demo_firma_anlegen", {
      p_user: nutzer.id, p_vorname: vorname, p_firma: firma, p_ip_hash: await abh.sha256(new TextEncoder().encode(`demo:${ip}`)),
    });
    demo = Array.isArray(ergebnis) ? ergebnis[0] : ergebnis;
  } catch (e) {
    await abh.benutzerLoeschen(nutzer.id).catch(() => {});
    throw e instanceof Meldung ? e : new Meldung(e.message);
  }

  // Anmeldebestätigungen: dieselbe kleine PDF für alle bereits angemeldeten Demo-Mitarbeiter
  const pdf = demoPdf();
  const hash = await abh.sha256(pdf);
  const abgelegt = [];
  for (const dv of demo.angemeldet || []) {
    try {
      await abh.hochladen(`${demo.organisation_id}/${dv}/anmeldung/anmeldebestaetigung-demo.pdf`, pdf, "application/pdf");
      abgelegt.push(dv);
    } catch (e) {
      abh.log?.(`Demo-PDF nicht abgelegt: ${e.message}`);
    }
  }
  if (abgelegt.length) {
    await abh.rpcAlsDienst("demo_anmeldungen_eintragen", {
      p_org: demo.organisation_id, p_dienstverhaeltnisse: abgelegt, p_dateiname: "anmeldebestaetigung-demo.pdf",
      p_hash: hash, p_groesse: pdf.length,
    });
  }
  return { organisation_id: demo.organisation_id };
}

// Einstieg: { status, body }
export async function bearbeiten({ daten, ip, istDienst }, abh) {
  try {
    if (daten?.aktion === "aufraeumen") {
      if (!istDienst) return { status: 403, body: { meldung: "Nur für den Betreiber." } };
      return { status: 200, body: { geloescht: await aufraeumen(abh) } };
    }
    const r = await demoAnlegen(daten, ip, abh);
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    if (e instanceof Meldung) return { status: 400, body: { meldung: e.message } };
    abh.log?.(`Demo: ${e.stack || e.message}`);
    return { status: 500, body: { meldung: "Die Demo konnte gerade nicht angelegt werden. Bitte später noch einmal versuchen." } };
  }
}
