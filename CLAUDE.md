# RTF Technologies

RTF = Road To Future. Yeni qurulmuş IT şirkətinin saytı: loqodan qurulan 3D Bakı şəhəri, dörd xidmət, üç dil (az, en, ru).

## Dil

- İstifadəçi ilə həmişə Azərbaycan dilində danış.
- Kod, dəyişən adları, şərhlər və commit mesajları ingiliscə.

## Əvvəlcə oxu

- `docs/decisions.md`: cari vəziyyət, gözləyən qərarlar, itmiş sənədlər. Qərar dəyişəndə yenilə.
- `docs/website.md`: saytın məqsədi, bölmələri və qəbul meyarları.
- `docs/brand.md`: loqo, rəng, şrift.
- `docs/business.md`: biznes konteksti. Yalnız lokaldadır, Git-ə əlavə etmə: repo açıqdır.

## Quruluş

- `src/scene/`: 3D (three.js). `journey.js` kamera, `stage.js` render, `quality.js` sürət nəzarəti, `city/` şəhər, `places/` dörd xidmətin yeri.
- `src/stops.js`: kamera yolu və uçuşların uzunluğu. 3D, səhifə və build birlikdə istifadə edir.
- `src/app/`: səhifənin skriptləri. `src/page.js`: üç dil üçün bir HTML şablonu.
- `src/styles/`, `src/text/{az,en,ru}.json`, `src/images/still/` (3D işləməyəndə görünən şəkillər).
- `tools/`: build, lokal server, şəkil çəkmə, sayrışma ölçməsi.
- `site/`: build nəticəsi. Əl ilə dəyişmə. İstisna `site/settings.js`-dir: əlaqə məlumatını istifadəçi yazır.

## Əmrlər

- `npm run dev`: http://localhost:4173, `src/` dəyişəndə yenidən build edir. Səhifəni özün yeniləməlisən.
- `npm test`: unit testlər. `npm run test:browser`: Playwright testləri.
- `npm run format:check`, `npm run build` (ölçü limitlərini də göstərir).
- `npm run flicker`: sayrışma ölçməsi.

Windows-da bəzi unit testlər buraxılır (skip): fayl symlink-i xüsusi icazə istəyir, bir neçəsi isə yalnız Linux üçündür. Buraxılan test keçmiş sayılmır.

Brauzer testləri üçün bir dəfə `npx playwright install chromium` lazımdır. `speed.spec.js` ayrıca işləsin. Çox paralel axında digər testlər də vaxt limitini aşa bilər: onda həmin testi ayrıca təkrarla.

## Dəyişməz qaydalar

- Uydurma müştəri, rəy, layihə, rəqəm və ya sertifikat yazma. Məlumat yoxdursa, istifadəçidən soruş.
- Səhifə rəngləri yalnız `src/styles/base.css` tokenləri ilə, səhnə rəngləri yalnız `src/scene/palette.js`-də.
- Loqonu SVG faylından götür, yenidən yığma.
- Mətn dəyişəndə üç dil birlikdə dəyişir.
- `journey.js`-dəki `LIGHTS` vaxtlarını yeni sayrışma ölçməsi olmadan qısaltma: sayrışma ziyarətçinin sağlamlığına təsir edə bilər.
- Açarları və parolları repoya salma.

## Komanda

Rollar `.claude/agents/` qovluğundadır. Əsas söhbət işi bölür, nəticəni yoxlayır və istifadəçi ilə danışır.

| Agent       | İşi                            | Dəyişdiyi yer                                         |
| ----------- | ------------------------------ | ----------------------------------------------------- |
| `scene-3d`  | 3D səhnə, kamera, sürət        | `src/scene/`, `src/stops.js`, `src/logo/`             |
| `interface` | səhifə, üslub, mətnlər (3 dil) | `src/app/`, `src/page.js`, `src/styles/`, `src/text/` |
| `tester`    | testlər və brauzerdə yoxlama   | `tests/`                                              |
| `reviewer`  | kod yoxlaması, yalnız oxuyur   | heç nə                                                |

1. Kiçik düzəlişi əsas söhbət özü edir, agent çağırmır.
2. Böyük işdə əvvəl `scene-3d` və ya `interface`, sonra `tester`, sonda `reviewer`.
3. İki agent eyni faylı eyni vaxtda dəyişmir.
4. Agentlər commit və push etmir. Bunu əsas söhbət yalnız istifadəçi istəyəndə edir.

## İki kompüter

Əsas nüsxə GitHub-dakı olmalıdır: işə başlayanda `git pull`, bitirəndə `git push`. Eyni vaxtda yalnız bir söhbət kod yazır.
