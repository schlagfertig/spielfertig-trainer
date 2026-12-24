import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUDIO_ACCEPT, DB_NAME, MAX_AUDIO_BYTES, MAX_AUDIO_MB, RATE_DEFAULT, RATE_MAX, RATE_MIN, RATE_STEP, STORE_NAME,
  clampRate, deleteSongAudio, formatRate, formatTime, getSongAudio, isAudioStorageSupported, saveSongAudio, stepRate, validateAudioFile,
} from "../src/lib/songAudio.js";
import { addPart, newSong, normalizeSongs, setField } from "../src/lib/songs.js";
import { encodeSong, packSong } from "../src/lib/songShare.js";
import { EN2 } from "../src/lib/en2.js";

test("songAudio Konstanten & DB-Name", () => {
  assert.equal(DB_NAME, "sf_song_audio_v1");
  assert.equal(STORE_NAME, "tracks");
  assert.equal(MAX_AUDIO_BYTES, 60 * 1024 * 1024);
  assert.equal(MAX_AUDIO_MB, 60);
  assert.ok(AUDIO_ACCEPT.includes("audio/*"));
  assert.ok(AUDIO_ACCEPT.includes(".mp3"));
  assert.ok(AUDIO_ACCEPT.includes(".m4a"));
  assert.ok(AUDIO_ACCEPT.includes(".wav"));
});

test("formatTime: Zeiten sauber formatiert", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(-5), "0:00");
  assert.equal(formatTime(NaN), "0:00");
  assert.equal(formatTime(Infinity), "0:00");
  assert.equal(formatTime(5.9), "0:05");
  assert.equal(formatTime(12), "0:12");
  assert.equal(formatTime(60), "1:00");
  assert.equal(formatTime(198.4), "3:18");
  assert.equal(formatTime(3661), "61:01");
});

test("clampRate, stepRate & formatRate: 60 % bis 110 % in 5-%-Schritten ohne Rundungsfehler", () => {
  assert.equal(RATE_MIN, 0.6);
  assert.equal(RATE_MAX, 1.1);
  assert.equal(RATE_STEP, 0.05);
  assert.equal(RATE_DEFAULT, 1);

  assert.equal(clampRate(0.2), 0.6);
  assert.equal(clampRate(1.8), 1.1);
  assert.equal(clampRate(0.85), 0.85);
  assert.equal(clampRate("bad"), 1);

  assert.equal(stepRate(1.0, -1), 0.95);
  assert.equal(stepRate(1.0, -3), 0.85);
  assert.equal(stepRate(0.7, 1), 0.75);
  assert.equal(stepRate(0.6, -1), 0.6);
  assert.equal(stepRate(1.1, 1), 1.1);
  assert.equal(stepRate(0.85, 0), 0.85);

  assert.equal(formatRate(0.85), "85 %");
  assert.equal(formatRate(1), "100 %");
  assert.equal(formatRate(0.6), "60 %");
});

test("validateAudioFile: gültige Typen, zu groß, leer, falsches Format", () => {
  assert.deepEqual(validateAudioFile({ name: "playalong.mp3", type: "audio/mpeg", size: 1024 }), { ok: true });
  assert.deepEqual(validateAudioFile({ name: "probe.m4a", type: "audio/mp4", size: 2048 }), { ok: true });
  assert.deepEqual(validateAudioFile({ name: "click.WAV", type: "", size: 512 }), { ok: true });
  assert.deepEqual(validateAudioFile({ name: "band.flac", type: "audio/flac", size: MAX_AUDIO_BYTES }), { ok: true });

  assert.equal(validateAudioFile(null).code, "empty");
  assert.equal(validateAudioFile({ name: "empty.mp3", type: "audio/mpeg", size: 0 }).code, "empty");

  const big = validateAudioFile({ name: "huge.wav", type: "audio/wav", size: MAX_AUDIO_BYTES + 1 });
  assert.equal(big.ok, false);
  assert.equal(big.code, "too_large");
  assert.equal(big.maxMb, 60);

  assert.equal(validateAudioFile({ name: "noten.pdf", type: "application/pdf", size: 5000 }).code, "type");
  assert.equal(validateAudioFile({ name: "bild.png", type: "image/png", size: 5000 }).code, "type");
  assert.equal(validateAudioFile({ name: "text.txt", type: "text/plain", size: 100 }).code, "type");
});

test("IndexedDB-Fallback ohne Browser: kein Crash, saubere Fehlercodes", async () => {
  assert.equal(isAudioStorageSupported(), false);
  assert.equal(await getSongAudio("song-1"), null);
  assert.equal(await deleteSongAudio("song-1"), false);
  await assert.rejects(
    () => saveSongAudio("song-1", { name: "test.mp3", type: "audio/mpeg", size: 1024 }),
    (err) => err && err.code === "unavailable"
  );
  await assert.rejects(
    () => saveSongAudio("song-1", { name: "bad.pdf", type: "application/pdf", size: 1024 }),
    (err) => err && err.code === "type"
  );
});

test("Strikte Trennung: sf.v1.songs und Share-Links enthalten keine Audio-Daten", async () => {
  let s = setField(newSong(100), "title", "Lounge Act", 101);
  s = addPart(s, "intro", "", 102).song;
  const dirty = { ...s, audio: { blob: "secret" }, audioFile: "test.mp3" };
  const [norm] = normalizeSongs({ songs: [dirty] });
  assert.equal("audio" in norm, false);
  assert.equal("audioFile" in norm, false);

  const packed = packSong(dirty);
  assert.equal("audio" in packed, false);
  assert.equal("audioFile" in packed, false);
  const encoded = await encodeSong(dirty);
  assert.ok(typeof encoded === "string" && encoded.length > 0);
  assert.equal(encoded.includes("test.mp3"), false);

  const src = readFileSync(new URL("../src/lib/Songablauf.jsx", import.meta.url), "utf8");
  assert.ok(src.includes("deleteSongAudio("), "Songablauf löscht zugehörige lokale Audiodatei mit");
});

test("EN-Übersetzungen für den Songablauf-Audio-Player vorhanden", () => {
  const keys = [
    "Audiodatei hinzufügen",
    "Bleibt lokal auf diesem Gerät",
    "Audiodatei austauschen",
    "Austauschen",
    "Audiodatei entfernen?",
    "Ja, entfernen",
    "Abspielen",
    "Pausieren",
    "5 Sekunden zurück",
    "5 Sekunden vor",
    "Wiedergabeposition",
    "Tempo verringern",
    "Tempo erhöhen",
    "Tempo auf 100 % zurücksetzen",
  ];
  for (const k of keys) {
    assert.ok(typeof EN2[k] === "string" && EN2[k].length > 0, `EN2 fehlt: ${k}`);
  }
});
