// Capture condensed Concentration and Supply Disruption panels for a paper figure.
//
// Usage (from repo root):
//   (cd frontend && VITE_STATIC=true npx vite build && npx vite preview --port 4173) &
//   node scripts/capture_paper_figure.mjs [outDir] [baseUrl]
//
// Defaults: outDir = docs/paper_figure, baseUrl = http://localhost:4173
// Captures in the light theme at 3x pixel density. Condensing is done by hiding
// table rows and columns in the page before capture; no values are changed.
// Captions must say that rows and columns were omitted.

import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] ?? path.join(__dirname, "..", "docs", "paper_figure"));
const BASE = process.argv[3] ?? "http://localhost:4173";

// Panel (a): materials kept in the heatmap, and technology columns kept.
const KEEP_MATERIALS = ["Niobium", "Helium", "Copper"];
const KEEP_TECHS = [
  "Smartphone",
  "Laptop PC",
  "Data Center Server",
  "MRI Machine",
  "5G Base Station (Macro Cell)",
  "Real-Time PCR Thermocycler",
  "Cryo-Electron Microscope",
  "Aseptic Vial Filling Line",
  "Rotary Tablet Press",
  "Medical Cyclotron",
];
const SELECT_CELL = { material: "Helium", technology: "Smartphone" };

// Panel (b): disruption country, rows kept, and the row to expand.
const DISRUPT_COUNTRY = "Qatar";
const KEEP_DISRUPTION_ROWS = 5;
const EXPAND_TECH = "Laptop PC";

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 3 });
  await context.addInitScript(() => localStorage.setItem("stdn-theme", "light"));
  const page = await context.newPage();
  await page.goto(BASE);
  await page.selectOption("#domain-select", "all");
  await page.waitForTimeout(1000);

  // ---- Panel (a): Concentration ----
  await page.click('button.tab:has-text("Concentration")');
  await page.waitForSelector(".heatmap-table", { timeout: 20000 });
  await page.waitForTimeout(1000);

  const missing = await page.evaluate(({ mats, techs }) => {
    const table = document.querySelector(".heatmap-table");
    const headers = [...table.querySelectorAll("thead th")];
    const keepCols = new Set([0]);
    const found = new Set();
    headers.forEach((th, i) => {
      const label = th.querySelector(".heatmap-tech-label")?.textContent?.trim();
      if (label && techs.includes(label)) { keepCols.add(i); found.add(label); }
    });
    const foundMats = new Set();
    table.querySelectorAll("tbody tr").forEach((tr) => {
      const name = tr.querySelector(".heatmap-row-label")?.childNodes[0]?.textContent?.trim();
      if (!mats.includes(name)) tr.style.display = "none"; else foundMats.add(name);
    });
    table.querySelectorAll("tr").forEach((tr) => {
      [...tr.children].forEach((cell, i) => { if (!keepCols.has(i)) cell.style.display = "none"; });
    });
    // Reorder kept rows to match the requested order.
    const tbody = table.querySelector("tbody");
    mats.forEach((m) => {
      const tr = [...tbody.querySelectorAll("tr")].find(
        (r) => r.querySelector(".heatmap-row-label")?.childNodes[0]?.textContent?.trim() === m);
      if (tr) tbody.appendChild(tr);
    });
    return {
      techs: techs.filter((t) => !found.has(t)),
      mats: mats.filter((m) => !foundMats.has(m)),
    };
  }, { mats: KEEP_MATERIALS, techs: KEEP_TECHS });
  if (missing.techs.length || missing.mats.length) console.warn("Not found in heatmap:", missing);

  // Select the Helium x Smartphone cell to open the detail panel.
  const colIndex = await page.evaluate((tech) => {
    const ths = [...document.querySelectorAll(".heatmap-table thead th")];
    return ths.findIndex((th) => th.querySelector(".heatmap-tech-label")?.textContent?.trim() === tech);
  }, SELECT_CELL.technology);
  const row = page.locator(".heatmap-table tbody tr", {
    has: page.locator(".heatmap-row-label", { hasText: new RegExp(`^${SELECT_CELL.material}(PC)?$`) }),
  });
  await row.locator(`td:nth-child(${colIndex + 1})`).click();
  await page.waitForSelector(".heatmap-detail-panel", { timeout: 10000 });
  await page.waitForTimeout(500);
  // Undo the focus dimming so all labels stay legible; the selected cell keeps its outline.
  await page.evaluate(() => {
    document.querySelectorAll(".heatmap-table .dimmed").forEach((e) => e.classList.remove("dimmed"));
    // Empty cells in the focused row/column get a tint; drop it so "no edge" reads as blank.
    document.querySelectorAll(".heatmap-table .heatmap-cell.empty").forEach((e) => e.classList.remove("focused"));
  });
  // Show full technology names and enlarge text slightly for print.
  await page.addStyleTag({ content: `
    .heatmap-scroll{max-height:none!important;overflow:visible!important}
    .heatmap-tech-label{max-height:none!important;overflow:visible!important;text-overflow:clip!important;font-size:0.8rem!important}
    .heatmap-row-label{font-size:0.9rem!important}
    .heatmap-cell-value{font-size:0.8rem!important}
    .heatmap-cell{min-width:64px!important;height:34px!important}
    .heatmap-cell.empty.focused,.heatmap-cell.empty{background:transparent!important}` });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);  // clear hover outlines
  await page.waitForTimeout(200);
  await page.locator(".heatmap-table").screenshot({ path: path.join(OUT, "a_concentration_table.png") });
  await page.locator(".heatmap-detail-panel").screenshot({ path: path.join(OUT, "a_concentration_detail.png") });

  // ---- Panel (b): Supply Disruption ----
  await page.click('button.tab:has-text("Supply Disruption")');
  await page.waitForSelector("#disrupt-country", { timeout: 20000 });
  await page.click("#disrupt-country");
  await page.fill("#disrupt-country", DISRUPT_COUNTRY);
  await page.locator(".searchable-select-option", { hasText: new RegExp(`^${DISRUPT_COUNTRY} \\(`) }).first().dispatchEvent("mousedown");
  await page.waitForSelector(".disruption-summary-badges", { timeout: 20000 });
  await page.waitForSelector(".exposure-table", { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.locator(".exposure-row", { has: page.locator(".country-name", { hasText: new RegExp(`^${EXPAND_TECH.replace(/[()]/g, "\\$&")}$`) }) }).click();
  await page.waitForTimeout(500);
  // Expand each component under the expanded technology.
  const compRows = page.locator(".disruption-component-row");
  for (let i = 0; i < await compRows.count(); i++) { await compRows.nth(i).click(); await page.waitForTimeout(200); }

  await page.evaluate(({ keep, expand }) => {
    const rows = [...document.querySelectorAll(".exposure-table tbody tr")];
    let techCount = 0, keepCurrent = false;
    rows.forEach((tr) => {
      if (tr.classList.contains("exposure-row")) {
        const name = tr.querySelector(".country-name")?.textContent?.trim();
        techCount += 1;
        keepCurrent = techCount <= keep || name === expand;
      }
      if (!keepCurrent) tr.style.display = "none";
    });
    document.querySelectorAll(".exposure-container .measure-description, .exposure-container .read-more").forEach((e) => (e.style.display = "none"));
  }, { keep: KEEP_DISRUPTION_ROWS, expand: EXPAND_TECH });
  // Fit the table to its content instead of the full window width.
  await page.addStyleTag({ content: `
    .heatmap-scroll{max-height:none!important;overflow:visible!important}
    .exposure-table{width:auto!important}
    .exposure-table .exposure-td,.exposure-table .exposure-th{padding-left:14px!important;padding-right:14px!important}` });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.locator(".exposure-container .heatmap-controls").screenshot({ path: path.join(OUT, "b_disruption_summary.png") });
  await page.locator(".disruption-summary-badges").screenshot({ path: path.join(OUT, "b_disruption_badges.png") });
  await page.locator(".exposure-container .exposure-table").screenshot({ path: path.join(OUT, "b_disruption_table.png") });

  await browser.close();
  console.log(`Saved to ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
