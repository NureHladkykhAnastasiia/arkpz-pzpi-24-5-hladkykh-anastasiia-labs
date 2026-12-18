export type SupportedLang = 'uk' | 'en';
export type UnitSystem = 'metric' | 'imperial';

export interface LocalizedMeasurement {
  temperature: number;
  temperatureUnit: '°C' | '°F';
  turbidity: number;
  turbidityUnit: 'NTU';
  depth?: number | null;
  depthUnit?: 'м' | 'ft' | 'm';
  timestampUtc: string;
  timestampLocal: string;
  timeZone: string;
}

export function normalizeLang(lang?: string): SupportedLang {
  return lang === 'en' ? 'en' : 'uk';
}

export function normalizeUnitSystem(units?: string): UnitSystem {
  return units === 'imperial' ? 'imperial' : 'metric';
}

export function convertTemperature(tempC: number, unitSystem: UnitSystem): { value: number; unit: '°C' | '°F' } {
  if (unitSystem === 'imperial') {
    return { value: Number(((tempC * 9) / 5 + 32).toFixed(2)), unit: '°F' };
  }
  return { value: Number(tempC.toFixed(2)), unit: '°C' };
}

export function convertDepth(depthMeters: number | null | undefined, unitSystem: UnitSystem, lang: SupportedLang): {
  value: number | null;
  unit: 'м' | 'm' | 'ft';
} {
  if (depthMeters === null || depthMeters === undefined) {
    return { value: null, unit: unitSystem === 'imperial' ? 'ft' : lang === 'en' ? 'm' : 'м' };
  }
  if (unitSystem === 'imperial') {
    return { value: Number((depthMeters * 3.28084).toFixed(2)), unit: 'ft' };
  }
  return {
    value: Number(depthMeters.toFixed(2)),
    unit: lang === 'en' ? 'm' : 'м'
  };
}

export function formatUtcToLocal(utcInput: Date | string, timeZone: string, lang: SupportedLang): string {
  const date = typeof utcInput === 'string' ? new Date(utcInput) : utcInput;
  const locale = lang === 'en' ? 'en-US' : 'uk-UA';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function sortByLocale<T>(items: T[], selector: (item: T) => string, lang: SupportedLang): T[] {
  const locale = lang === 'en' ? 'en' : 'uk';
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  return [...items].sort((a, b) => collator.compare(selector(a), selector(b)));
}

export function getLocalizedMessage(
  key: 'sampleCreated' | 'telemetrySaved' | 'calibrationSaved' | 'thresholdAlert',
  lang: SupportedLang
): string {
  const dict: Record<typeof key, { uk: string; en: string }> = {
    sampleCreated: {
      uk: 'Пробу успішно створено',
      en: 'Sample created successfully'
    },
    telemetrySaved: {
      uk: 'Телеметрію збережено, агрегати та пороги оновлено',
      en: 'Telemetry ingested, aggregates and thresholds updated'
    },
    calibrationSaved: {
      uk: 'Сесію калібрування збережено та оновлено паспорт станції',
      en: 'Calibration session recorded and station passport updated'
    },
    thresholdAlert: {
      uk: 'Зафіксовано перевищення порогового значення',
      en: 'Threshold limit breach detected'
    }
  };
  return dict[key][lang];
}