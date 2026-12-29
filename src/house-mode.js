// Which La Phù experience a URL opens: the single-house PoC (default when a city
// declares housePoc) or the full village (?village=1 keeps the whole city).
export const housePocActive=(city,search='')=>!!(city?.housePoc&&new URLSearchParams(search).get('village')!=='1');
