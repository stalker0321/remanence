import type { Language } from '../i18n/catalog'

/**
 * Landing copy. Kept in the lazy landing chunk (not the app catalog), so the
 * app bundle never carries marketing text. ru and en come from the design
 * handoff; uk follows the app's Ukrainian voice ("листівка", "застосунок").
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
  openPostcard: string
  makePostcard: string
  openWebApp: string
  haveCode: string
  howA: string
  howB: string
  steps: readonly [string, string, string]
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
  installed: string
}

const ru: LandingCopy = {
  title: 'Remanence · Бумажная открытка, которая оживает',
  description: 'Спрячьте в бумажной открытке фотографии, видео, свой голос и письмо.',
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
  openPostcard: 'Открыть открытку',
  makePostcard: 'Создать открытку',
  openWebApp: 'Открыть в браузере',
  haveCode: 'У меня есть код',
  howA: 'Как это',
  howB: 'работает',
  steps: ['Выберите бумажную открытку', 'Добавьте фото, видео и голос', 'Наведите камеру на открытку'],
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
  installed: 'После установки — сразу в приложение.',
}

const en: LandingCopy = {
  title: 'Remanence · Real postcards, alive inside',
  description: 'Tuck photos, a video, your voice and a letter inside a paper postcard.',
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
  openPostcard: 'Open a postcard',
  makePostcard: 'Make a postcard',
  openWebApp: 'Open web app',
  haveCode: 'I have a code',
  howA: 'How it',
  howB: 'works',
  steps: ['Pick a paper postcard', 'Add photos, video and your voice', 'Scan the card to open it'],
  stylesA: 'Editorial styles',
  stylesB: '& city stamps',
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
  installed: 'Once installed, you’ll go straight to the app.',
}

const uk: LandingCopy = {
  title: 'Remanence · Паперова листівка, що оживає',
  description: 'Сховайте в паперовій листівці фотографії, відео, свій голос і лист.',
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
  openPostcard: 'Відкрити листівку',
  makePostcard: 'Створити листівку',
  openWebApp: 'Відкрити в браузері',
  haveCode: 'У мене є код',
  howA: 'Як це',
  howB: 'працює',
  steps: ['Оберіть паперову листівку', 'Додайте фото, відео і голос', 'Наведіть камеру на листівку'],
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
  installed: 'Після встановлення — одразу в застосунок.',
}

export const LANDING_COPY: Record<Language, LandingCopy> = { ru, en, uk }

/** Header switch order and labels; the endonym is the accessible name. */
export const LANDING_LANGUAGES: readonly { code: Language; short: string; name: string }[] = [
  { code: 'ru', short: 'RU', name: 'Русский' },
  { code: 'uk', short: 'UA', name: 'Українська' },
  { code: 'en', short: 'EN', name: 'English' },
]
