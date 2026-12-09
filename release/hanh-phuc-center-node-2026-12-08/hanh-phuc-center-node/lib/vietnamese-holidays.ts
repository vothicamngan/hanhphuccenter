type LunarDate = { day: number; month: number; year: number };

const timeZone = 7;
const radians = Math.PI / 180;

const publishedHolidayRanges: Record<number, Array<[string, string]>> = {
  2026: [
    ["2026-02-14", "2026-02-22"],
    ["2026-04-25", "2026-04-27"],
    ["2026-04-30", "2026-05-03"],
    ["2026-08-29", "2026-09-02"],
    ["2026-11-24", "2026-11-24"],
  ],
  2027: [
    ["2027-01-01", "2027-01-03"],
    ["2027-02-04", "2027-02-10"],
    ["2027-04-16", "2027-04-18"],
    ["2027-04-30", "2027-05-03"],
    ["2027-09-02", "2027-09-05"],
    ["2027-11-24", "2027-11-24"],
  ],
};

function julianDay(day: number, month: number, year: number) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

function newMoon(k: number) {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3
    + 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * radians);
  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mPrime = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  const c1 = (0.1734 - 0.000393 * t) * Math.sin(m * radians)
    + 0.0021 * Math.sin(2 * m * radians)
    - 0.4068 * Math.sin(mPrime * radians)
    + 0.0161 * Math.sin(2 * mPrime * radians)
    - 0.0004 * Math.sin(3 * mPrime * radians)
    + 0.0104 * Math.sin(2 * f * radians)
    - 0.0051 * Math.sin((m + mPrime) * radians)
    - 0.0074 * Math.sin((m - mPrime) * radians)
    + 0.0004 * Math.sin((2 * f + m) * radians)
    - 0.0004 * Math.sin((2 * f - m) * radians)
    - 0.0006 * Math.sin((2 * f + mPrime) * radians)
    + 0.0010 * Math.sin((2 * f - mPrime) * radians)
    + 0.0005 * Math.sin((2 * mPrime + m) * radians);
  const deltaT = t < -11
    ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
    : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd + c1 - deltaT;
}

function newMoonDay(k: number) {
  return Math.floor(newMoon(k) + 0.5 + timeZone / 24);
}

function sunLongitudeSector(dayNumber: number) {
  const t = (dayNumber - 2451545.5 - timeZone / 24) / 36525;
  const t2 = t * t;
  const m = 357.52910 + 35999.05030 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  const dl = (1.914600 - 0.004817 * t - 0.000014 * t2) * Math.sin(m * radians)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * m * radians)
    + 0.000290 * Math.sin(3 * m * radians);
  let longitude = (l0 + dl) * radians;
  longitude -= 2 * Math.PI * Math.floor(longitude / (2 * Math.PI));
  return Math.floor(longitude / Math.PI * 6);
}

function lunarMonth11(year: number) {
  const off = julianDay(31, 12, year) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let monthStart = newMoonDay(k);
  if (sunLongitudeSector(monthStart) >= 9) monthStart = newMoonDay(k - 1);
  return monthStart;
}

function leapMonthOffset(month11: number) {
  const k = Math.floor(0.5 + (month11 - 2415021.076998695) / 29.530588853);
  let last = 0;
  let i = 1;
  let arc = sunLongitudeSector(newMoonDay(k + i));
  do {
    last = arc;
    i++;
    arc = sunLongitudeSector(newMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

function lunarDate(isoDate: string): LunarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dayNumber = julianDay(day, month, year);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = newMoonDay(k + 1);
  if (monthStart > dayNumber) monthStart = newMoonDay(k);
  let month11 = lunarMonth11(year);
  let nextMonth11 = month11;
  let lunarYear = year;
  if (month11 >= monthStart) {
    month11 = lunarMonth11(year - 1);
  } else {
    nextMonth11 = lunarMonth11(year + 1);
    lunarYear++;
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - month11) / 29);
  let lunarMonth = diff + 11;
  if (nextMonth11 - month11 > 365) {
    const leapOffset = leapMonthOffset(month11);
    if (diff >= leapOffset) lunarMonth = diff + 10;
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear--;
  return { day: lunarDay, month: lunarMonth, year: lunarYear };
}

export function isVietnameseHoliday(isoDate: string) {
  const year = Number(isoDate.slice(0, 4));
  const published = publishedHolidayRanges[year];
  if (published?.some(([start, end]) => isoDate >= start && isoDate <= end)) return true;

  const monthDay = isoDate.slice(5);
  if (["01-01", "04-30", "05-01", "09-01", "09-02", "09-03"].includes(monthDay)) return true;
  if (year >= 2026 && monthDay === "11-24") return true;

  const lunar = lunarDate(isoDate);
  if (!lunar) return false;
  if ((lunar.month === 12 && lunar.day >= 27) || (lunar.month === 1 && lunar.day <= 6)) return true;
  return lunar.month === 3 && lunar.day === 10;
}
