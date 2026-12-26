import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isOwnComputer,
  noticeText,
  problemText,
} from "../../src/app/notice.js";
import { readSettings } from "../../src/app/settings.js";

test("only a folder and localhost are the Founder's own computer", () => {
  const own = (address) => isOwnComputer(new URL(address));
  for (const address of [
    "file:///C:/RTF%20sayt/site/index.html",
    "http://localhost:4173/",
    "http://127.0.0.1:4173/",
    "http://[::1]:4173/",
  ]) {
    assert.equal(own(address), true, address);
  }
  for (const address of [
    "http://192.168.1.20:4173/",
    "https://example.com/",
    "https://localhost.example.com/",
  ]) {
    assert.equal(own(address), false, address);
  }
});

test("US-08/AC-12: each reason has its text, a stop by the visitor has none", () => {
  const about = (reason, more) => noticeText({ reason, ...more });
  for (const [reason, words, offer3d] of [
    ["reduced-motion", /animasiya effektləri söndürülüb/, true],
    ["no-webgl", /qrafik sürətləndirməni/, false],
    ["software", /qrafik sürətləndirməni/, true],
    ["context-lost", /qrafik sürətləndirməni/, false],
    ["load-failed", /ZIP-dən çıxarıldığını/, false],
    ["timeout", /yavaş işlədi/, false],
    ["too-slow", /yavaş işlədi/, true],
  ]) {
    const { title, items } = about(reason);
    assert.equal(title, "Yalnız siz görürsünüz: 3D göstərilmir.");
    assert.equal(items.length, 1, reason);
    assert.match(items[0].text, words);
    assert.equal(items[0].offer3d, offer3d, reason);
  }
  assert.equal(
    about("reduced-motion", { forced: true }).items[0].offer3d,
    false,
  );
  assert.equal(about("stopped"), undefined);
  assert.equal(about(undefined), undefined);
});

test("the first line names every case", () => {
  const entries = ["Telefon: …", "E-poçt: …"];
  assert.equal(
    noticeText({ entries, reason: "too-slow" }).title,
    "Yalnız siz görürsünüz: 2 məlumat qəbul edilmədi, 3D göstərilmir.",
  );
  assert.equal(
    noticeText({ preview: "Keçid önizləməsi: …" }).title,
    "Yalnız siz görürsünüz: keçid önizləməsi hazır deyil.",
  );
  assert.deepEqual(
    noticeText({ entries, preview: "Keçid", reason: "timeout" }).items.map(
      ({ text }) => text.slice(0, 5),
    ),
    ["Telef", "E-poç", "3D gö", "Keçid"],
  );
});

test("US-08/AC-11: every rejected entry has its name and its right form", () => {
  const { problems } = readSettings({
    telefon: "1",
    whatsapp: "?",
    email: "ad",
    sosial: ["a", "https://example.com/", "b", "", "", "c", "d"],
    unvan: { az: "ə".repeat(121) },
    is_saatlari: { en: 5 },
    sayt_unvani: "example.com",
    ingilis_yoxlanilib: "true",
  });
  assert.deepEqual(problems.map(problemText), [
    "Telefon: rəqəmlərin sayı düz deyil. Belə yazın: +994 və 9 rəqəm.",
    "WhatsApp: nömrə oxunmadı. Belə yazın: +994 və 9 rəqəm.",
    "E-poçt: ünvan düz deyil. Belə yazın: ad@sayt.az.",
    "Sosial şəbəkə 1: keçid düz deyil. https:// ilə başlayan tam ünvanı yazın.",
    "Sosial şəbəkə 3: keçid düz deyil. https:// ilə başlayan tam ünvanı yazın.",
    "Sosial şəbəkə 4: keçid düz deyil. https:// ilə başlayan tam ünvanı yazın.",
    "Sosial şəbəkələr: ən çoxu 4 keçid göstərilir. Artığını silin.",
    "Ünvan: mətn çox uzundur. Ən çoxu 120 işarə yazın.",
    "İş saatları (ingiliscə): mətn oxunmadı. Onu dırnaq içində yazın.",
    "Sayt ünvanı: ünvan düz deyil. https:// ilə başlayan tam ünvanı yazın.",
    "İngilis dili yoxlanılıb: yalnız true və ya false yazın.",
    "Parametr faylında hərflər pozulub. Faylı Notepad-da UTF-8 kimi yadda saxlayın.",
  ]);
  const [name] = readSettings({ yoxlama: "Əə", Telefon: "1" }).problems;
  assert.match(problemText(name), /^“Telefon” adlı yer yoxdur/);
  assert.match(problemText(readSettings().problems[0]), /^settings\.js faylı/);
});
