import { loadAllLanguages } from '../src/i18n/catalog'

// The app fetches one language at a time; tests read the whole catalog.
await loadAllLanguages()
