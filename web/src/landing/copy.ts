import type { Language } from '../i18n/catalog'

export interface LandingStep { title: string; text: string }

/**
 * Landing copy. Kept in the lazy landing chunk (not the app catalog), so the
 * app bundle never carries marketing text. Terms follow
 * docs/copy-style.md. The first screen hints and never lists what is inside.
 */
export interface LandingCopy {
  title: string
  description: string
  languageGroup: string
  signIn: string
  home: string
  headlineA: string
  headlineB: string
  from: string
  rome: string
  readLetter: string
  bringToLife: string
  watchWithSound: string
  mute: string
  playVoice: string
  pause: string
  oneMoreBridge: string
  letter: readonly [string, string, string]
  flip: string
  paper: string
  alive: string
  getOnPlay: string
  /** The recipient's way in: they hold a postcard that came to them. */
  gotPostcard: string
  makePostcard: string
  openWebApp: string
  haveCode: string
  howA: string
  howB: string
  steps: readonly [LandingStep, LandingStep, LandingStep]
  stylesA: string
  stylesB: string
  collection: string
  styleNames: readonly [string, string, string, string]
  firstMorning: string
  littleSun: string
  romeToSea: string
  changeStamp: string
  cities: readonly [string, string, string, string]
  position: (index: number, total: number) => string
  closing: string
  privacy: string
  contact: string
  inBrowser: string
}

const ru: LandingCopy = {
  title: 'Remanence · Бумажная открытка, которая оживает',
  description: 'Наведите камеру на\u00a0открытку: внутри кое-что спрятано',
  languageGroup: 'Язык',
  signIn: 'Войти',
  home: 'Remanence, наверх',
  headlineA: 'Бумажная открытка,',
  headlineB: 'которая оживает',
  from: 'от',
  rome: 'Рим',
  readLetter: 'Прочитать письмо',
  bringToLife: 'Оживить открытку',
  watchWithSound: 'Смотреть со звуком',
  mute: 'Выключить звук',
  playVoice: 'Слушать голосовую заметку',
  pause: 'Пауза',
  oneMoreBridge: 'Ещё один мост.',
  letter: ['Ещё один мост.', 'Помнишь, как мы шли в\u00a0отель самой длинной дорогой?', 'Мне просто хотелось ещё немного побыть с\u00a0тобой.'],
  flip: 'Перевернуть',
  paper: 'Бумага',
  alive: 'Оживить',
  getOnPlay: 'Скачать в Google Play',
  gotPostcard: 'Мне пришла открытка',
  makePostcard: 'Создать открытку',
  openWebApp: 'Открыть в браузере',
  haveCode: 'У меня есть код',
  howA: 'Как это',
  howB: 'работает',
  steps: [
    { title: 'Выберите открытку', text: 'Подойдёт любая бумажная' },
    { title: 'Добавьте фото, голос или\u00a0записку', text: 'Всё это спрячется за\u00a0картинкой' },
    { title: 'Отправьте её', text: 'Когда она придёт, достаточно навести камеру на\u00a0сторону с\u00a0картинкой, и\u00a0открытка оживёт' },
  ],
  stylesA: 'Свой стиль',
  stylesB: 'и марка города',
  collection: 'Коллекция открыток',
  styleNames: ['Красный лак', 'Солнечный травертин', 'Сумеречная орхидея', 'Киноплёнка'],
  firstMorning: 'Первое утро.',
  littleSun: 'Немного солнца для тебя.',
  romeToSea: 'Из Рима к морю.',
  changeStamp: 'Сменить марку',
  cities: ['Рим', 'Париж', 'Киото', 'Венеция'],
  position: (index, total) => `Позиция ${index} из ${total}`,
  closing: 'Подарок, который хочется оставить на столе',
  privacy: 'Конфиденциальность',
  contact: 'Контакты',
  inBrowser: 'Работает прямо в браузере, устанавливать ничего не нужно.',
}

const en: LandingCopy = {
  title: 'Remanence · Real postcards, alive inside',
  description: 'Point your camera at the\u00a0postcard: something is hidden inside',
  languageGroup: 'Language',
  signIn: 'Sign in',
  home: 'Remanence, back to top',
  headlineA: 'Real postcards,',
  headlineB: 'alive inside',
  from: 'From',
  rome: 'Rome',
  readLetter: 'Read the letter',
  bringToLife: 'Bring the postcard to life',
  watchWithSound: 'Watch with sound',
  mute: 'Mute',
  playVoice: 'Play voice note',
  pause: 'Pause',
  oneMoreBridge: 'One more bridge.',
  letter: ['One more bridge.', 'Remember how we kept taking the long way back to the hotel?', 'I just wanted to walk a little longer with you.'],
  flip: 'Flip',
  paper: 'Paper',
  alive: 'Bring to life',
  getOnPlay: 'Get on Google Play',
  gotPostcard: 'I got a postcard',
  makePostcard: 'Make a postcard',
  openWebApp: 'Open web app',
  haveCode: 'I have a code',
  howA: 'How it',
  howB: 'works',
  steps: [
    { title: 'Pick a postcard', text: 'Any paper one will do' },
    { title: 'Add photos, a\u00a0voice\u00a0note or a\u00a0letter', text: 'It all hides behind the picture' },
    { title: 'Send it', text: 'When it arrives, they point a\u00a0camera at the picture side and the\u00a0postcard comes alive' },
  ],
  stylesA: 'Your own style',
  stylesB: 'and a city stamp',
  collection: 'Postcard collection',
  styleNames: ['Red lacquer', 'Sunlit travertine', 'Dusk orchid', 'Film strip'],
  firstMorning: 'Our first morning.',
  littleSun: 'A little sun for you.',
  romeToSea: 'From Rome to the sea.',
  changeStamp: 'Change stamp',
  cities: ['Rome', 'Paris', 'Kyoto', 'Venice'],
  position: (index, total) => `Position ${index} of ${total}`,
  closing: 'A gift worth keeping on the table',
  privacy: 'Privacy',
  contact: 'Contact',
  inBrowser: 'Works right in your browser, nothing to install.',
}

const uk: LandingCopy = {
  title: 'Remanence · Паперова листівка, що оживає',
  description: 'Наведіть камеру на\u00a0листівку: усередині дещо сховано',
  languageGroup: 'Мова',
  signIn: 'Увійти',
  home: 'Remanence, нагору',
  headlineA: 'Паперова листівка,',
  headlineB: 'що оживає',
  from: 'від',
  rome: 'Рим',
  readLetter: 'Прочитати лист',
  bringToLife: 'Оживити листівку',
  watchWithSound: 'Дивитися зі звуком',
  mute: 'Вимкнути звук',
  playVoice: 'Слухати голосову замітку',
  pause: 'Пауза',
  oneMoreBridge: 'Ще один міст.',
  letter: ['Ще один міст.', 'Пам’ятаєш, як ми йшли до\u00a0готелю найдовшою дорогою?', 'Мені просто хотілося ще трохи побути з\u00a0тобою.'],
  flip: 'Перевернути',
  paper: 'Папір',
  alive: 'Оживити',
  getOnPlay: 'Завантажити з Google Play',
  gotPostcard: 'Мені прийшла листівка',
  makePostcard: 'Створити листівку',
  openWebApp: 'Відкрити в браузері',
  haveCode: 'У мене є код',
  howA: 'Як це',
  howB: 'працює',
  steps: [
    { title: 'Оберіть листівку', text: 'Підійде будь-яка паперова' },
    { title: 'Додайте фото, голос чи\u00a0записку', text: 'Усе це сховається за\u00a0картинкою' },
    { title: 'Надішліть її', text: 'Коли вона прийде, досить навести камеру на\u00a0бік із\u00a0картинкою, і\u00a0листівка оживе' },
  ],
  stylesA: 'Свій стиль',
  stylesB: 'і марка міста',
  collection: 'Колекція листівок',
  styleNames: ['Червоний лак', 'Сонячний травертин', 'Присмеркова орхідея', 'Кіноплівка'],
  firstMorning: 'Перший ранок.',
  littleSun: 'Трохи сонця для тебе.',
  romeToSea: 'З Риму до моря.',
  changeStamp: 'Змінити марку',
  cities: ['Рим', 'Париж', 'Кіото', 'Венеція'],
  position: (index, total) => `Позиція ${index} з ${total}`,
  closing: 'Подарунок, який хочеться залишити на столі',
  privacy: 'Конфіденційність',
  contact: 'Контакти',
  inBrowser: 'Працює просто в браузері, встановлювати нічого не треба.',
}

export const LANDING_COPY: Record<Language, LandingCopy> = { ru, en, uk }

/** Header switch order and labels; the endonym is the accessible name. */
export const LANDING_LANGUAGES: readonly { code: Language; short: string; name: string }[] = [
  { code: 'ru', short: 'RU', name: 'Русский' },
  { code: 'uk', short: 'UA', name: 'Українська' },
  { code: 'en', short: 'EN', name: 'English' },
]
