/** Preserve sub-millisecond timestamps; the default Date parser truncates them. */
function formatExactTimestamp(value: bigint, units: bigint, digits: number): string {
  const zero = BigInt(0);
  const one = BigInt(1);
  const thousand = BigInt(1000);
  const seconds = value / units - (value < zero && value % units !== zero ? one : zero);
  const fraction = value - seconds * units;
  return (
    new Date(Number(seconds * thousand)).toISOString().slice(0, 19) +
    '.' +
    fraction.toString().padStart(digits, '0') +
    'Z'
  );
}

export const exactParsers = {
  dateFromDays: (days: number) => new Date(days * 86400000).toISOString().slice(0, 10),
  timestampFromMilliseconds: (value: bigint) => formatExactTimestamp(value, BigInt(1000), 3),
  timestampFromMicroseconds: (value: bigint) => formatExactTimestamp(value, BigInt(1000000), 6),
  timestampFromNanoseconds: (value: bigint) => formatExactTimestamp(value, BigInt(1000000000), 9),
};
