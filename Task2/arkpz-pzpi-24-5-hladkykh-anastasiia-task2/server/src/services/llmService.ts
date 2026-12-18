import { SampleAggregateRecord } from '../repositories/measurementRepository';
import { SupportedLang } from './localizationService';

export interface LlmAnalysisResult {
  explanationText: string;
  recalibrationRecommended: boolean;
  recalibrationReason: string | null;
  modelName: string;
}

export class LlmService {
  async analyzeSample(params: {
    sampleTitle: string;
    aggregates: SampleAggregateRecord | null;
    eventsCount: number;
    latestCalibrationChannel: string | null;
    lang: SupportedLang;
  }): Promise<LlmAnalysisResult> {
    const modelName = process.env.LLM_MODEL || 'gemini-2.5-flash';
    const apiKey = process.env.LLM_API_KEY;

    const avgTemp = params.aggregates?.AvgTemperatureC ?? null;
    const maxTurb = params.aggregates?.MaxTurbidityNtu ?? null;
    const count = params.aggregates?.MeasurementCount ?? 0;

    const recalibrationRecommended =
      (maxTurb !== null && maxTurb > 40) || params.eventsCount >= 2 || !params.latestCalibrationChannel;

    const recalibrationReason = recalibrationRecommended
      ? params.lang === 'en'
        ? 'Elevated turbidity variance, repeated threshold alerts, or missing recent calibration session.'
        : 'Підвищена каламутність, повторні спрацювання порогів або відсутність актуальної сесії калібрування.'
      : null;

    const promptText = [
      `Analyze water quality sample "${params.sampleTitle}" (lang=${params.lang}).`,
      `Measurements count: ${count}, AvgTempC: ${avgTemp}, MaxTurbidityNtu: ${maxTurb}, ThresholdEvents: ${params.eventsCount}.`,
      `Latest calibration channel: ${params.latestCalibrationChannel || 'none'}.`,
      `Recalibration recommended: ${recalibrationRecommended}.`
    ].join(' ');

    if (apiKey && apiKey.trim().length > 0) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }]
            })
          }
        );

        if (response.ok) {
          const data = (await response.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            return {
              explanationText: text,
              recalibrationRecommended,
              recalibrationReason,
              modelName
            };
          }
        }
      } catch {

      }
    }

    const explanationText =
      params.lang === 'en'
        ? `Sample "${params.sampleTitle}" contains ${count} readings (avg temp: ${avgTemp ?? 'N/A'} °C, max turbidity: ${maxTurb ?? 'N/A'} NTU, threshold events: ${params.eventsCount}). ${
            recalibrationRecommended
              ? `Recommendation: perform surface recalibration (${recalibrationReason}).`
              : 'Sensor readings remain within expected operational bounds.'
          }`
        : `Проба «${params.sampleTitle}» містить вимірювань: ${count} (середня температура: ${avgTemp ?? 'н/д'} °C, максимальна каламутність: ${maxTurb ?? 'н/д'} NTU, порогових подій: ${params.eventsCount}). ${
            recalibrationRecommended
              ? `Рекомендація: виконати повторне калібрування на поверхні (${recalibrationReason}).`
              : 'Показники сенсорів залишаються в межах очікуваних робочих значень.'
          }`;

    return {
      explanationText,
      recalibrationRecommended,
      recalibrationReason,
      modelName
    };
  }
}