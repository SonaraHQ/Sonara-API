import { config } from "@/config/env.js";

const counters: Record<string, number> = {};

export function count(metric: string, labels: string, amount = 1): void {
	if (!config.metricsEnabled) return;
	const key = `${metric}{${labels}}`;
	counters[key] = (counters[key] ?? 0) + amount;
}

/* Prometheus text format: keys are sorted so the samples of a metric stay contiguous */
export function renderMetrics(gauges: Record<string, number>): string {
	let text = "";
	for (const key of Object.keys(counters).sort()) text += `${key} ${counters[key]}\n`;
	for (const key in gauges) text += `${key} ${gauges[key]}\n`;
	return text;
}
