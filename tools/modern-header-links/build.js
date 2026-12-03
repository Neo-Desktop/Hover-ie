#!/usr/bin/env node
/*
 * Builds Images/ui/modern-header-links.png, the sprite of the syd.yt and GitHub links in the
 * header of the modern game screen.
 *
 * The sprite has one row of four cells, each CELL_W x CELL_H pixels:
 *     0: syd.yt, normal     1: syd.yt, hover
 *     2: GitHub, normal     3: GitHub, hover
 * css/game.css (".modern #modernSydyt" and ".modern #modernGithub") reads these positions.
 *
 * The cells copy the look of the 2013 TWEET and SHARE sprites: an icon made of LED dots, a bold
 * upper-case label, and a soft glow. Normal is white, hover is orange (#F2B933).
 *
 * Usage (from the repository root): node tools/modern-header-links/build.js
 * Requires: Playwright with Chromium.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "Images", "ui", "modern-header-links.png");
const FONT = "data:font/ttf;base64," + fs.readFileSync(path.join(ROOT, "fonts", "proximanova-bold.56334d10.ttf")).toString("base64");
const CELL_W = 84;
const CELL_H = 32;

// Octicons "mark-github" (MIT licence, GitHub, Inc.), 16 x 16 units.
const GITHUB_PATH = "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";

// Each icon is a white mask in a 16 x 16 unit box, scaled to the 22-pixel icon. The LED dots
// fill the mask in screen pixels, so they stay sharp.

// A globe for syd.yt, drawn for this sprite.
const GLOBE = '<g fill="none" stroke="#fff"><circle cx="8" cy="8" r="6.8" stroke-width="2"/>' +
    '<ellipse cx="8" cy="8" rx="2.8" ry="6.8" stroke-width="1.8"/></g>' +
    '<rect x="1" y="7.1" width="14" height="1.8" fill="#fff"/>';

// The GitHub cat: the inside of the mark (a circle less the mark's path), enlarged to fill the box.
const CAT = '<g transform="translate(-4.2 -3.4) scale(1.5)"><circle cx="8" cy="8" r="7.4" fill="#fff"/>' +
    '<path fill="#000" d="' + GITHUB_PATH + '"/></g>';

const LINKS = [
    { label: "SYD.YT", icon: GLOBE },
    { label: "GITHUB", icon: CAT }
];

/** Returns the HTML of one sprite cell: a dotted icon and a label in the given colour. */
function cell(link, colour, glow) {
    cell.count = (cell.count || 0) + 1;
    const dots = "dots" + cell.count;
    const mask = "icon" + cell.count;
    return '<div class="cell" style="color:' + colour + ';filter:drop-shadow(0 0 2px ' + glow + ') drop-shadow(0 0 4px ' + glow + ')">' +
        '<svg width="22" height="22" viewBox="0 0 22 22"><defs><pattern id="' + dots + '" width="2" height="2" patternUnits="userSpaceOnUse">' +
        '<rect width="1.5" height="1.5" fill="' + colour + '"/></pattern>' +
        '<mask id="' + mask + '" maskUnits="userSpaceOnUse" x="0" y="0" width="22" height="22"><g transform="translate(1 1) scale(1.25)">' + link.icon + '</g></mask></defs>' +
        '<rect width="22" height="22" fill="url(#' + dots + ')" mask="url(#' + mask + ')"/></svg>' +
        '<span>' + link.label + '</span></div>';
}

/** Renders the four cells in a page and saves a transparent screenshot of the row. */
async function main() {
    const cells = LINKS.map(function (link) {
        return cell(link, "#FFFFFF", "rgba(160, 140, 255, 0.9)") + cell(link, "#F2B933", "rgba(242, 140, 30, 0.9)");
    }).join("");
    const html = '<style>@font-face{font-family:pn;src:url("' + FONT + '")}' +
        'body{margin:0;background:transparent}#row{display:flex}' +
        '.cell{width:' + CELL_W + 'px;height:' + CELL_H + 'px;display:flex;align-items:center;gap:6px;padding-left:4px;box-sizing:border-box;' +
        'font:9.5px pn;letter-spacing:0.6px}</style><div id="row">' + cells + '</div>';
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: CELL_W * 4, height: CELL_H } });
    await page.setContent(html);
    await page.evaluate(function () { return document.fonts.ready; });
    await page.locator("#row").screenshot({ path: OUT, omitBackground: true });
    await browser.close();
    console.log("wrote " + path.relative(ROOT, OUT));
}

main();
