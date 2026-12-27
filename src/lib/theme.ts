export const THEMES = [
  { id: 'navy', label: 'Lacivert', swatch: '#1f5a97', bar: '#003876' },
  { id: 'red', label: 'Kırmızı', swatch: '#c4202e', bar: '#a3131f' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

export const THEME_KEY = 'gymtracker.theme'

export const toTheme = (v: unknown): ThemeId => (v === 'red' ? 'red' : 'navy')

export function currentTheme(): ThemeId {
  return toTheme(document.documentElement.dataset.theme)
}

/** Renkler globals.css'teki [data-theme] bloklarından gelir. */
export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id
  const bar = THEMES.find(t => t.id === id)!.bar
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach(m => m.setAttribute('content', bar))
  try {
    localStorage.setItem(THEME_KEY, id)
  } catch {
    // Depolama kapalıysa tema yine hesaptan gelir
  }
}

/** İlk boyamadan önce çalışır; kayıtlı tema varken lacivert parlamasın. */
export const THEME_SCRIPT = `try{if(localStorage.getItem('${THEME_KEY}')==='red')document.documentElement.dataset.theme='red'}catch(e){}`
