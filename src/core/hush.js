// Do not disturb on the PC: pure functions, no Electron. Discord never goes through here.
const HM = { test: (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) };
const mins = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
const DEFAULT_TIMES = [{ days: [1, 2, 3, 4, 5, 6], from: '22:00', to: '08:00' }, { days: [0], from: '22:00', to: '10:00' }];
// 0 = Sunday. A schedule that crosses midnight belongs to the day it starts: Saturday 22:00 to 08:00 ends on Sunday morning.
function inTimes(times, d = new Date()) {
  const now = d.getHours() * 60 + d.getMinutes(), day = d.getDay(), before = (day + 6) % 7;
  return times.some(({ days, from, to }) => {
    const a = mins(from), b = mins(to);
    if (a === b) return days.includes(day); // all day
    if (a < b) return days.includes(day) && now >= a && now < b;
    return (days.includes(day) && now >= a) || (days.includes(before) && now < b);
  });
}
function cleanTimes(list) {
  return (Array.isArray(list) ? list : []).filter((t) => t && typeof t === 'object').slice(0, 14).map((t) => ({ days: [...new Set((Array.isArray(t.days) ? t.days : []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort(), from: HM.test(t.from) ? t.from : '22:00', to: HM.test(t.to) ? t.to : '08:00' }));
}
// OBS logs when a stream or recording starts and ends: the last entry of each one counts.
function obsBusy(log) {
  const last = (w) => { const a = log.lastIndexOf(`==== ${w} Start`), b = log.lastIndexOf(`==== ${w} Stop`); return a > b; };
  return last('Streaming') ? 'live' : last('Recording') ? 'gravação' : '';
}
module.exports = { inTimes, cleanTimes, obsBusy, DEFAULT_TIMES };
