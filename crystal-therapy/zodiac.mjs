const transitions = [
  [20,'Aquarius'], [19,'Pisces'], [21,'Aries'], [20,'Taurus'],
  [21,'Gemini'], [21,'Cancer'], [23,'Leo'], [23,'Virgo'],
  [23,'Libra'], [23,'Scorpio'], [22,'Sagittarius'], [22,'Capricorn']
];
export const monthLengths = [31,29,31,30,31,30,31,31,30,31,30,31];
export function sunSign(month, day) {
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(day) || day < 1 || day > monthLengths[month-1]) return '';
  const [firstDay, sign] = transitions[month-1];
  return day >= firstDay ? sign : transitions[(month+10)%12][1];
}
