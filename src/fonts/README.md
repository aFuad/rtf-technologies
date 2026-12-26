# Font

`geologica.woff2` is Geologica 1.010 (SIL Open Font License 1.1, `OFL.txt`), cut down to one file with the weights 350 to 650 and the letters that the three languages use.

Source: `Geologica[CRSV,SHRP,slnt,wght].ttf` from <https://github.com/google/fonts/tree/main/ofl/geologica>, saved as `Geologica.ttf`, SHA-256 `9124d9e88ac6c11d761f35241713a51d68e2c4ebedce0edaca834717a00959ec`.

Made with fontTools 4.69.1 and brotli:

```sh
fonttools varLib.instancer Geologica.ttf CRSV=drop SHRP=0 slnt=0 wght=350:650 -o wght.ttf

pyftsubset wght.ttf --flavor=woff2 --output-file=geologica.woff2 \
  --layout-features=kern,mark,mkmk,ccmp,locl,calt,tnum \
  --unicodes="U+0020-007E,U+00A0,U+00A9,U+00AB,U+00B7,U+00BB,U+00C7,U+00D6,U+00DC,U+00E7,U+00F6,U+00FC,U+011E,U+011F,U+0130,U+0131,U+015E,U+015F,U+018F,U+0259,U+0401,U+0410-044F,U+0451,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+201E,U+2026,U+2116,U+2193"
```

Geologica has no non-breaking hyphen (U+2011). `page.js` replaces it.
