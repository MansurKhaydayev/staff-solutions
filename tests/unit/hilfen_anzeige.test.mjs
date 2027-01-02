// Avatar-Buchstaben und Mail-Adressen (app/hilfen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { initialen, mailUmbruch } from "../../app/hilfen.js";

test("Initialen: ganzes erstes Zeichen, leere Namen stören nicht", () => {
  assert.equal(initialen("berger", "Anna"), "BA");
  assert.equal(initialen(" özil", null), "Ö");
  assert.equal(initialen("😀Mia", "𝒜nna"), "😀𝒜");
  assert.equal(initialen("", undefined), "");
});

test("Mail-Adresse: Umbruch vor @ und bei langen Teilen vor Punkten, HTML entschärft", () => {
  assert.equal(mailUmbruch("a@b.at"), "a<wbr>@b.at");
  assert.equal(mailUmbruch("anna.berger-hofer.graz@b.at"), "anna<wbr>.berger-hofer<wbr>.graz<wbr>@b.at");
  assert.equal(mailUmbruch("<b>@b.at"), "&lt;b&gt;<wbr>@b.at");
});
