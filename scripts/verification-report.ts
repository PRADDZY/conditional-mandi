import { access, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";

type Count = { covered: number; total: number };
const metrics = ["statements", "lines", "branches", "functions"] as const;
type Metric = typeof metrics[number];
type Counts = Record<Metric, Count>;
type TestSummary = {
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  testResults: { name: string; assertionResults: { status: string }[] }[];
};
type BrowserSpec = { tests: { results: { attachments?: { name: string; path?: string }[] }[] }[] };
type BrowserSummary = {
  stats: { expected: number; unexpected: number; flaky: number; skipped: number };
  suites: BrowserSuite[];
};
type BrowserSuite = { specs?: BrowserSpec[]; suites?: BrowserSuite[] };

const targets = [
  { title: "All production source", files: /^(app|src)\//, statements: 90, lines: 90, branches: 85 },
  { title: "Domain engine, money and conditions", files: /^src\/domain\/(engine|money|terms)\.ts$/, statements: 95, lines: 95, branches: 90 },
  { title: "API routes and services", files: /^(app\/api|src\/server)\//, statements: 90, lines: 90, branches: 85 },
  { title: "UI", files: /^src\/ui\//, statements: 90, lines: 90, branches: 85 },
] as const;

async function observed<T>(path: string) {
  try {
    return { path, value: JSON.parse(await readFile(path, "utf8")) as T };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function existing(path: string) {
  try { await access(path); return path; }
  catch { return undefined; }
}

function attachments(suites: BrowserSuite[]): string[] {
  return suites.flatMap(suite => [
    ...attachments(suite.suites ?? []),
    ...(suite.specs ?? []).flatMap(spec => spec.tests.flatMap(test => test.results.flatMap(result =>
      (result.attachments ?? []).flatMap(item => item.name === "accessibility-wcag-a-aa" && item.path ? [item.path] : [])))),
  ]);
}

function localPath(path: string) {
  return relative(process.cwd(), resolve(path)).replaceAll("\\", "/");
}

export async function verificationReport(source: string) {
  const [unit, browser, coverage, live] = await Promise.all([
    observed<TestSummary>("verification/vitest.json"),
    observed<BrowserSummary>("verification/playwright.json"),
    observed<Record<string, Counts>>("coverage/coverage-summary.json"),
    observed<{ status: string; source?: string; results?: unknown }>("verification/gemini-live.json"),
  ]);
  const failures: string[] = [];
  const files = Object.entries(coverage?.value ?? {}).filter(([path]) => path !== "total");
  const coverageGroups = targets.map(({ title, files: accepts, ...threshold }) => {
    const matched = files.filter(([path]) => accepts.test(localPath(path)));
    const counts = Object.fromEntries(metrics.map(metric => [metric, matched.reduce((total, [, file]) => ({
      covered: total.covered + file[metric].covered, total: total.total + file[metric].total,
    }), { covered: 0, total: 0 })])) as Counts;
    const missed = (["statements", "lines", "branches"] as const).filter(metric =>
      counts[metric].total === 0 || counts[metric].covered * 100 < counts[metric].total * threshold[metric]);
    if (missed.length) failures.push(`${title} misses ${missed.map(metric => `${threshold[metric]}% ${metric}`).join(", ")}.`);
    return { title, files: matched.length, counts, threshold, passed: missed.length === 0 };
  });
  const axe = (await Promise.all(attachments(browser?.value.suites ?? []).map(path => existing(localPath(path))))).filter(Boolean);
  const [detailedCoverage, browserHtml] = await Promise.all([
    existing("coverage/coverage-final.json"), existing("playwright-report/index.html"),
  ]);
  const components = unit?.value.testResults.filter(result =>
    result.name.endsWith(".test.tsx") && result.assertionResults.some(assertion => assertion.status === "passed")).length ?? 0;
  if (!unit || unit.value.numFailedTests || !unit.value.numPassedTests) failures.push("A successful Vitest report is required.");
  if (!components) failures.push("At least one instrumented component suite must pass.");
  if (!detailedCoverage) failures.push("Detailed coverage results must be retained.");
  if (!browser || browser.value.stats.unexpected || browser.value.stats.flaky || !browser.value.stats.expected) {
    failures.push("A successful Playwright report is required.");
  }
  if (!axe.length) failures.push("The browser report must retain an accessibility result.");
  if (!browserHtml) failures.push("The HTML browser report must be retained.");
  if (!live || live.value.source !== source || live.value.status !== "passed") {
    failures.push("A successful live Gemini report for this source revision is required.");
  }
  const paths = [unit?.path, browser?.path, coverage?.path, live?.path, ...axe, detailedCoverage, browserHtml].filter(Boolean);
  const format = ({ covered, total }: Count) => total ? `${covered}/${total} (${(100 * covered / total).toFixed(2)}%)` : "Missing";
  const rows = coverageGroups.map(({ title, counts, passed }) =>
    `| ${title} | ${metrics.map(metric => format(counts[metric])).join(" | ")} | ${passed ? "Pass" : "Below target"} |`);
  const markdown = [
    "# Verification",
    "",
    `Source revision \`${source}\``,
    "",
    `Vitest: ${unit ? `${unit.value.numPassedTests}/${unit.value.numTotalTests} passed across ${components} passing component suite(s) and the Node suites.` : "No report."}`,
    `Playwright: ${browser ? `${browser.value.stats.expected} passed, ${browser.value.stats.unexpected} failed, ${browser.value.stats.flaky} flaky.` : "No report."}`,
    `Live Gemini: ${live?.value.status ?? "No report."}`,
    "",
    "| Scope | Statements | Lines | Branches | Functions | Gate |",
    "| --- | ---: | ---: | ---: | ---: | --- |",
    ...rows,
    "",
    ...failures.map(failure => `- ${failure}`),
    "",
  ].join("\n");
  return {
    failures, markdown,
    summary: {
      paths, coverageGroups, components,
      unit: unit && { passed: unit.value.numPassedTests, total: unit.value.numTotalTests, failed: unit.value.numFailedTests },
      browser: browser?.value.stats,
      liveGemini: live?.value,
      gatesPassed: failures.length === 0,
    },
  };
}
