// RTF TECHNOLOGIES SAYTININ PARAMETRLƏRİ
//
// NECƏ DOLDURMALI
// 1. Mətni yalnız dırnaqların arasına yazın: telefon: "buraya",
//    Dırnaq, vergül və mötərizələri silməyin.
// 2. Yadda saxlayın: Ctrl + S.
// 3. Saytı yeniləyin: brauzerdə F5. Məlumat üç dildə də dəyişir.
// Heç nə dəyişmədisə, yəqin // ilə başlayan sətirə yazmısınız: onlar yalnız
// izahdır, saytda görünmür. İki nöqtədən əvvəlki adları da dəyişməyin.
// Səhv varsa, bu kompüterdə saytın yuxarısında izah görünür.
// Onu yalnız siz görürsünüz.
//
// DİQQƏT: BURADA YAZDIĞINIZ HƏR ŞEYİ HAMI GÖRƏCƏK
// Sayt internetə qoyulanda bu məlumatlar hamıya açıq olur. Bu fayl Git-ə
// göndərilibsə, köhnə məlumat sonradan silinsə də, Git tarixçəsində qalır.
// Ona görə şəxsi yox, şirkətin nömrəsini, e-poçtunu və ünvanını yazın.
// Buraya heç vaxt parol yazmayın.
//
// DİQQƏT: BURAYA KOD YAZMAYIN
// Bu fayl saytı açan hər kəsin brauzerində işləyir. Kimsə "bunu ora əlavə
// edin" deyib kod göndərsə, əlavə etməyin: o, müştərilərinizə zərər vura
// bilər. Dırnaqların arasına yalnız öz məlumatınızı yazın.
//
// İzahlardakı nömrə və ünvanlar uydurmadır, yalnız yazılış qaydasını göstərir.

window.RTF_SETTINGS = {
  // TELEFON. Yazılandan sonra bütün "Əlaqə" düymələri zəng düyməsi olur.
  // Aşağıda boş qalan yerlər onda saytda görünmür. Telefon yoxdursa, boş
  // yerlərdə "əlavə olunacaq" yazılır.
  // Nümunə: +994 00 000 00 00. Başqa ölkənin nömrəsi də + ilə başlayır.
  telefon: "",

  // WHATSAPP. Nömrə telefonla eyni olsa da, burada yenidən yazın.
  // Nümunə: +994 00 000 00 00
  whatsapp: "",

  // E-POÇT. Bir ünvan. Nümunə: ad@example.com
  email: "",

  // ÜNVAN, üç dildə: az, en (ingiliscə), ru (rusca). Hər biri ən çoxu 120 işarə.
  // en və ru boş qalsa, orada Azərbaycan dilindəki mətn görünür.
  // Nümunə: Nümunə küçəsi 1, Bakı
  unvan: {
    az: "",
    en: "",
    ru: "",
  },

  // İŞ SAATLARI, eyni qayda ilə.
  // Nümunə: B.e. – Cümə, 00:00 – 00:00
  is_saatlari: {
    az: "",
    en: "",
    ru: "",
  },

  // SOSİAL MEDİA. Ən çoxu 4 keçid, hər biri https:// ilə başlayır.
  // Kvadrat mötərizənin içində hər keçid öz dırnağında, aralarında vergül.
  // Nümunə: sosial: ["https://example.com/ad", "https://example.org/ad"],
  sosial: [],

  // SAYTIN İNTERNETDƏKİ ÜNVANI. Sayt internetə qoyulana qədər boş qalsın.
  // Mesajda keçidin altında çıxan şəkil və mətn (önizləmə) üçündür.
  // Yazandan sonra LOCALHOST.cmd faylını bir dəfə açın, sonra saytı yükləyin.
  // Nümunə: https://example.com
  sayt_unvani: "",

  // Dili yaxşı bilən adam mətni yoxlayandan sonra false yerinə true yazın.
  // Onda "mətn yoxlanılır" qeydi yox olur. Burada dırnaq lazım deyil.
  ingilis_yoxlanilib: false,
  rus_yoxlanilib: false,

  // Bunu dəyişməyin. Hərflərin düz saxlandığını yoxlayır.
  yoxlama: "Əə",
};
