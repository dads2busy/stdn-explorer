// Capture the three screens of the analyst-workflow paper figure:
//   1. Technology Network for Smartphone with Helium selected
//   2. Concentration view reached from it, condensed to the Smartphone column
//   3. Supply Disruption view with Qatar removed
// Condensing hides rows and columns in the page; no values are changed.
//
// Usage (from repo root, with `vite preview --port 4173` running):
//   node scripts/capture_workflow_figure.mjs [outDir] [baseUrl]

import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] ?? path.join(__dirname, "..", "docs", "paper_figure"));
const BASE = process.argv[3] ?? "http://localhost:4173";
const TECH = "Smartphone";
const MATERIAL = "Helium";
const KEEP_CONC_ROWS = 12;
const DISRUPT_COUNTRY = "Qatar";
const KEEP_DISRUPTION_ROWS = 5;     // technologies shown in step 3
const EXPAND_TECH = "Laptop PC";    // technology expanded to components and materials
// "Top Producer For" is 0 for every row when the removed country leads no material
// (true for Qatar), so it is hidden; the paper text explains the 0 Critical count.
const HIDE_DISRUPTION_COLS = ["Top Producer For"];  // most concentrated materials kept in step 2 (must include MATERIAL)

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 3 });
  await context.addInitScript(() => localStorage.setItem("stdn-theme", "light"));
  const page = await context.newPage();
  await page.goto(BASE);
  await page.selectOption("#domain-select", "all");
  await page.waitForTimeout(1000);

  await page.click('button.tab:has-text("Technology Network")');
  await page.click("#tech-select");
  await page.fill("#tech-select", TECH);
  await page.locator(".searchable-select-option", { hasText: new RegExp(`^${TECH}$`) }).first().dispatchEvent("mousedown");
  await page.waitForSelector(".graph-canvas canvas", { timeout: 20000 });
  await page.waitForTimeout(1500);

  // Tap the material node through the Cytoscape instance, as a click would.
  const found = await page.evaluate((mat) => {
    const cy = document.querySelector(".graph-canvas")._cyreg?.cy;
    if (!cy) return "no cy";
    const n = cy.nodes().filter((x) => x.data("layer") === "material" && x.data("label") === mat);
    if (!n.length) return "no node";
    n[0].select();
    n[0].emit("tap");
    return "ok";
  }, MATERIAL);
  if (found !== "ok") throw new Error(`Could not select ${MATERIAL}: ${found}`);
  await page.waitForSelector(".node-detail h3", { timeout: 10000 });
  await page.waitForTimeout(800);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);

  await page.locator(".graph-canvas").screenshot({ path: path.join(OUT, "s1_network_graph.png") });
  await page.locator(".graph-sidebar").screenshot({ path: path.join(OUT, "s1_network_sidebar.png") });
  await page.locator(".node-detail").screenshot({ path: path.join(OUT, "s1_network_detail.png") });

  // ---- Step 2: Concentration, reached through the node's navigation button ----
  // Keep only the technology's column and the materials it uses, sorted by HHI.
  await page.click('.node-nav-btn:has-text("Concentration")');
  await page.waitForSelector(".heatmap-table", { timeout: 20000 });
  await page.waitForSelector(".heatmap-detail-panel", { timeout: 20000 });
  await page.waitForTimeout(1000);
  const nRows = await page.evaluate(({ tech, keep }) => {
    const table = document.querySelector(".heatmap-table");
    const headers = [...table.querySelectorAll("thead th")];
    const col = headers.findIndex((th) => th.querySelector(".heatmap-tech-label")?.textContent?.trim() === tech);
    table.querySelectorAll("tr").forEach((tr) => {
      [...tr.children].forEach((cell, i) => { if (i !== 0 && i !== col) cell.style.display = "none"; });
    });
    const tbody = table.querySelector("tbody");
    const kept = [];
    [...tbody.querySelectorAll("tr")].forEach((tr) => {
      const cell = tr.children[col];
      const v = cell?.querySelector(".heatmap-cell-value")?.textContent;
      if (!v) tr.style.display = "none"; else kept.push([Number(v), tr]);
    });
    kept.sort((a, b) => b[0] - a[0]);
    kept.forEach(([, tr], i) => { if (i < keep) tbody.appendChild(tr); else tr.style.display = "none"; });
    document.querySelectorAll(".heatmap-table .dimmed").forEach((e) => e.classList.remove("dimmed"));
    return kept.length;
  }, { tech: TECH, keep: KEEP_CONC_ROWS });
  console.log(`Concentration: ${nRows} materials for ${TECH}, kept ${KEEP_CONC_ROWS}`);
  await page.addStyleTag({ content: `
    .heatmap-scroll,.heatmap-body,.heatmap-container{max-height:none!important;height:auto!important;overflow:visible!important}
    .heatmap-table{width:max-content!important;min-width:0!important}
    .heatmap-row-label{padding-right:1.5rem!important}
    .heatmap-tech-label{writing-mode:horizontal-tb!important;transform:none!important;max-height:none!important;
      overflow:visible!important;font-size:0.9rem!important;padding:0.5rem 0.75rem!important;text-align:center}
    .heatmap-row-label{font-size:0.9rem!important}
    .heatmap-cell-value{font-size:0.85rem!important}
    .heatmap-cell{min-width:120px!important;height:34px!important}` });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.locator(".heatmap-table").screenshot({ path: path.join(OUT, "s2_concentration_table.png") });
  await page.locator(".heatmap-detail-panel").screenshot({ path: path.join(OUT, "s2_concentration_detail.png") });

  // ---- Step 3: Supply Disruption with the country removed ----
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
  const compRows = page.locator(".disruption-component-row");
  for (let i = 0; i < await compRows.count(); i++) { await compRows.nth(i).click(); await page.waitForTimeout(200); }

  const hidden = await page.evaluate(({ keep, expand, hideCols }) => {
    const table = document.querySelector(".exposure-table");
    // Keep the first `keep` technologies plus the expanded one (with its child rows).
    let techCount = 0, keepCurrent = false;
    table.querySelectorAll("tbody tr").forEach((tr) => {
      if (tr.classList.contains("exposure-row")) {
        const name = tr.querySelector(".country-name")?.textContent?.trim();
        techCount += 1;
        keepCurrent = techCount <= keep || name === expand;
      }
      if (!keepCurrent) tr.style.display = "none";
    });
    // Hide columns by header text, honouring colspans in child rows.
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    const idx = hideCols.map((h) => heads.indexOf(h)).filter((i) => i >= 0);
    table.querySelectorAll("tr").forEach((tr) => {
      let col = 0;
      [...tr.children].forEach((cell) => {
        const span = cell.colSpan || 1;
        const covered = idx.filter((i) => i >= col && i < col + span).length;
        if (covered === span) cell.style.display = "none";
        else if (covered) cell.colSpan = span - covered;
        col += span;
      });
    });
    document.querySelectorAll(".exposure-container .measure-description, .exposure-container .read-more").forEach((e) => (e.style.display = "none"));
    return idx.map((i) => heads[i]);
  }, { keep: KEEP_DISRUPTION_ROWS, expand: EXPAND_TECH, hideCols: HIDE_DISRUPTION_COLS });
  console.log(`Disruption columns hidden: ${hidden.join(", ") || "none"}`);
  await page.addStyleTag({ content: `
    .exposure-table{width:auto!important}
    .exposure-table .exposure-td,.exposure-table .exposure-th{padding-left:14px!important;padding-right:14px!important}` });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.locator(".disruption-summary-badges").screenshot({ path: path.join(OUT, "s3_disruption_badges.png") });
  await page.locator(".exposure-container .exposure-table").screenshot({ path: path.join(OUT, "s3_disruption_table.png") });

  await browser.close();
  console.log(`Saved to ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
