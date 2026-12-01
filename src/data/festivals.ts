// Festival effects run from 10 days before the festival to 10 days after, in the
// visitor's local date. Add ?diwali or ?holi to the URL to preview one any day.
// Both festivals follow the lunar calendar, so the dates move every year.
// shortcut: lists end at 2035, add the next years' dates before then.

// Lakshmi Puja, the main Diwali day (Drik Panchang, New Delhi).
const DIWALI_DATES = [
  '2026-11-08', '2027-10-29', '2028-10-17', '2029-11-05', '2030-10-26',
  '2031-11-14', '2032-11-02', '2033-10-22', '2034-11-10', '2035-10-30',
]

// Rangwali Holi, the colour day (Drik Panchang to 2030, CalendarDate.com after;
// a day's difference between sources doesn't matter with a 10-day window).
const HOLI_DATES = [
  '2027-03-22', '2028-03-10', '2029-02-28', '2030-03-19', '2031-03-10',
  '2032-03-27', '2033-03-16', '2034-03-05', '2035-03-23',
]

function inWindow(dates: string[], preview: string, now = new Date()) {
  if (new URLSearchParams(window.location.search).has(preview)) return true
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return dates.some(d => {
    const [y, m, day] = d.split('-').map(Number)
    return Math.abs(today - new Date(y, m - 1, day).getTime()) <= 10.5 * 864e5
  })
}

export const DIWALI_SEASON = inWindow(DIWALI_DATES, 'diwali')
export const HOLI_SEASON = inWindow(HOLI_DATES, 'holi')

// Snow from 10 days before Christmas to 10 days after (Dec 15 – Jan 4). ?snow previews it.
const now = new Date()
export const SNOW_SEASON = new URLSearchParams(window.location.search).has('snow') ||
  (now.getMonth() === 11 && now.getDate() >= 15) || (now.getMonth() === 0 && now.getDate() <= 4)

// Monsoon rain all of July, the heart of the Indian monsoon. ?monsoon previews it.
export const MONSOON_SEASON = new URLSearchParams(window.location.search).has('monsoon') || now.getMonth() === 6

export const ANY_SEASON = SNOW_SEASON || DIWALI_SEASON || HOLI_SEASON || MONSOON_SEASON
