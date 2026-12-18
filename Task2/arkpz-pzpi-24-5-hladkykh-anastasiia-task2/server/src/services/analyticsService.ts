export interface RawPoint {
  temperatureC: number;
  turbidityNtu: number;
  measuredAtUtc?: string | Date;
}

export interface CalibrationCoefficients {
  tempOffsetC: number;
  turbiditySlope: number;
  turbidityIntercept: number;
}

export function applyCalibrationToReading(
  point: RawPoint,
  cal?: CalibrationCoefficients | null
): { calibratedTempC: number; calibratedTurbidityNtu: number } {
  const offset = cal ? Number(cal.tempOffsetC) : 0;
  const slope = cal ? Number(cal.turbiditySlope) : 1;
  const intercept = cal ? Number(cal.turbidityIntercept) : 0;

  const calibratedTempC = Number((Number(point.temperatureC) + offset).toFixed(2));
  const rawCalibratedTurb = Number(point.turbidityNtu) * slope + intercept;
  const calibratedTurbidityNtu = Number(Math.max(0, rawCalibratedTurb).toFixed(2));

  return { calibratedTempC, calibratedTurbidityNtu };
}

export function computeSeriesStats(values: number[]): {
  count: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  range: number | null;
  linearSlopePerStep: number | null;
} {
  const n = values.length;
  if (n === 0) {
    return { count: 0, mean: null, min: null, max: null, range: null, linearSlopePerStep: null };
  }

  let sum = 0;
  let minVal = values[0];
  let maxVal = values[0];

  for (let i = 0; i < n; i++) {
    const v = values[i];
    sum += v;
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const mean = Number((sum / n).toFixed(2));
  const range = Number((maxVal - minVal).toFixed(2));

  let linearSlopePerStep: number | null = null;
  if (n >= 2) {
    const meanIndex = (n - 1) / 2;
    let numerator = 0;
    let denominator = 0;
    for (let i = 0; i < n; i++) {
      const dx = i - meanIndex;
      numerator += dx * (values[i] - mean);
      denominator += dx * dx;
    }
    linearSlopePerStep = denominator === 0 ? 0 : Number((numerator / denominator).toFixed(4));
  }

  return {
    count: n,
    mean,
    min: Number(minVal.toFixed(2)),
    max: Number(maxVal.toFixed(2)),
    range,
    linearSlopePerStep
  };
}

export function computeSimpleMovingAverage(values: number[], windowSize = 3): number[] {
  const win = Math.max(1, Math.min(windowSize, values.length || 1));
  if (values.length === 0) return [];

  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - win + 1);
    const slice = values.slice(start, i + 1);
    const avg = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    result.push(Number(avg.toFixed(2)));
  }
  return result;
}