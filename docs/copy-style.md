# Interface copy: voice and translation

Applies to the web app (`web/src/i18n/locales/*.json`) and the Android app
(`android/app/src/main/res/values*/*.xml`).

## Voice

Remanence is something personal between two people, not a bank. The copy is
warm, plain and short.

- **Lowercase, no closing period.** Every string starts lowercase (brand and
  product names like Google and JPEG keep their case; "remanence" is always
  lowercase). A string with two sentences keeps the period between them and
  drops the last one. Questions keep `?`, progress keeps `…`.
- **Talk like a friend, not a manual.** "keep the whole postcard in the
  frame, ideally in even light", not "Position the postcard fully within the
  frame under even lighting."
- **Avoid direct address where you can.** Buttons are verbs ("send
  postcard"), hints describe ("3 to 4 photos"). Where address is needed, use
  the polite form (ru «вы», uk «ви», de «Sie»…): recipients are often older
  relatives.
- **Errors are clear first.** Say what happened and what to do next. No
  jokes in errors, nothing cute about money, accounts or losing work.
- **No developer words.** Never: keys, unlock, capsule, handle, shell,
  fingerprint, session, directory, server reply, visit, UTF-8. The user signs
  in, confirms with a passkey, opens and sends postcards; what's attached is
  "what's inside".
- **Don't sound generated.** No dramatic dashes, no "and that's it", no
  three-part slogans, no reassurance filler ("everything is fine", "nothing
  was shown"). Say it once.
- **Short labels must fit.** Tab labels (`navScan`, `navMake`, `navHistory`,
  `settingsTitle`) sit in a phone tab bar: one short word.

## Glossary

| concept | en | ru | uk |
|---|---|---|---|
| the physical card | postcard | открытка | листівка |
| its picture side | picture side | сторона с картинкой | бік із картинкою |
| front / back of an ordered card | cover / back | обложка / оборот | обкладинка / зворот |
| the digital object | remanence | реманенс | реманенс |
| public name | username | ник | нік |
| the person it goes to | recipient | получатель | одержувач |
| sending your own card, as a count | free sends | бесплатные отправки | безкоштовні відправлення |
| the prepaid currency: 1 = one printed postcard, mailed | stamp | марка | марка |
| a stamp slipped behind a sent card, for the answer | reply stamp | марка на ответ | марка на відповідь |
| the city stamp drawn on a card's back | city stamp | марка города | марка міста |
| a card we print and mail | ordered postcard | печатная открытка | друкована листівка |
| passkey | passkey | ключ доступа | ключ доступу |
| make one | make a postcard | собрать открытку | зібрати листівку |
| the content inside | photos and words | фото и слова | фото й слова |
| layout of the photos | layout | оформление | оформлення |

Use the platform's own word for "passkey" in each language (what Google and
Apple show in system dialogs).

**Stamp** alone is always the currency. One stamp pays for one printed postcard,
mailing included, and nothing else: "1 марка = 1 печатная открытка с доставкой
почтой". The Remanence logo is on it, and it is counted with a number, never by
repeating the picture. They are kept in the **stamp booklet** (книжка марок /
книжка марок).

The **city stamp** is a drawing on the back of a card. It costs nothing, is not
counted, and always keeps its second word (марка города / марка міста), so the
two are never mixed up. "Credits" and "отправления" are not used for either.

Your own paper card needs no stamp: say so wherever the two choices meet ("для
своей бумажной открытки марка не нужна"). Its trial is counted in free sends.

Never call stamps free: they may have been paid for. "Free" belongs only to the
trial for sending your own cards.

## Adding a language

Terms, address and plural forms for the 22 planned languages are in
[europe-l10n-glossary.md](europe-l10n-glossary.md).

1. `python3 tools/l10n_pack.py export --lang <code> --out <file>` gives one file
   with every Android, web and landing text. Fill each `text`; `where` says
   where the string appears and how much room it has.
2. `python3 tools/l10n_pack.py import <file>` writes `values-<code>/`,
   `web/src/i18n/locales/<code>.json` and `web/src/landing/locales/<code>.json`.
   The web offers the language as soon as its files exist, each in its own chunk.
3. On Android add the code to `AppLocale.SHIPPED_TAGS` and to
   `res/xml/locales_config.xml`. A code outside the 25 planned ones also needs a
   line in `web/src/i18n/languages.ts`, `AppLocale` and `tools/l10n_check.py`.
4. `python3 tools/l10n_check.py --all`, the web tests, `CopyStyleTest` and
   `AppLocaleTest`.
5. Have a native speaker read it in the app, on a phone.
