// main.ts — "The World in One Page"
// Sums up Saturday 5 December 2026 in a single newspaper front page.
// Pure Node stdlib: no network, no fonts, no dependencies. All news content
// is embedded below. Renders a 1600x1560 PNG to $MAKEFUN_OUTPUT_DIR/entry.png
// (default /output) using a hand-built 5x7 bitmap font and a minimal PNG
// encoder (zlib deflate + CRC32). Output is fully deterministic.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// 5x7 bitmap font. Each glyph is 7 rows of 5 bits ("1" = ink).
// ---------------------------------------------------------------------------
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "01010", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
};

// ---------------------------------------------------------------------------
// Canvas (RGB framebuffer) + drawing primitives
// ---------------------------------------------------------------------------
const W = 1600;
const H = 1540;
const fb = Buffer.alloc(W * H * 3);

type RGB = [number, number, number];
const PAPER: RGB = [247, 242, 231];
const CARD: RGB = [255, 253, 247];
const INK: RGB = [17, 17, 17];
const RED: RGB = [185, 28, 28];
const NAVY: RGB = [30, 58, 95];
const GREY: RGB = [90, 86, 78];
const WHITE: RGB = [255, 255, 255];
const GOLD: RGB = [232, 196, 90];

function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  fb[i] = c[0];
  fb[i + 1] = c[1];
  fb[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) px(i, j, c);
  }
}

function hline(x: number, y: number, w: number, t: number, c: RGB): void {
  rect(x, y, w, t, c);
}

function vline(x: number, y: number, h: number, t: number, c: RGB): void {
  rect(x, y, t, h, c);
}

function border(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
  rect(x, y, w, t, c);
  rect(x, y + h - t, w, t, c);
  rect(x, y, t, h, c);
  rect(x + w - t, y, t, h, c);
}

// One glyph cell is 5 wide + 1 gap, 7 tall. scale multiplies everything.
function charW(scale: number): number {
  return 6 * scale;
}
function textW(s: string, scale: number): number {
  return s.length === 0 ? 0 : s.length * charW(scale) - scale;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === "1") {
          rect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += charW(scale);
  }
}

function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, cx - Math.floor(textW(s, scale) / 2), y, scale, c);
}

// Greedy word wrap to a pixel width.
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur === "" ? w : cur + " " + w;
    if (textW(trial, scale) <= maxW || cur === "") {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------
// The day's news — Saturday 5 December 2026 (events of the day, or first
// reported that day, in any time zone). Researched 6 Dec 2026.
// ---------------------------------------------------------------------------
interface Story {
  kicker: string;
  headline: string[]; // pre-split lines
  summary: string;
}

const LEAD_HEADLINE = ["F-16 DOWN IN THE", "STRAIT OF HORMUZ"];
const LEAD_KICKER = "LEAD STORY: THE GULF IN FLAMES";
const LEAD_SUB =
  "U.S. FIGHTER CRASHES NEAR HORMUZ; PILOT PICKED UP BY A DRONE BOAT OFF OMAN AS WAR FEARS SPIKE.";
const LEAD_STATS = ["1 JET DOWN", "1 PILOT RESCUED", "WAR FEARS RISE"];

const STORIES: Story[] = [
  {
    kicker: "UNITED STATES",
    headline: ["FIRING SQUAD AT", "FORT HOOD"],
    summary:
      "Nidal Hasan executed by firing squad, 17 years after killing 13 in the 2009 Fort Hood attack.",
  },
  {
    kicker: "UKRAINE",
    headline: ["KYIV MALL HIT,", "4 DEAD"],
    summary:
      "A Russian missile strikes the Oasis shopping centre in Kyiv; 12 people are wounded.",
  },
  {
    kicker: "CHINA",
    headline: ["TUNNEL FIRE", "KILLS 26"],
    summary:
      "A truck blaze in a highway tunnel in Fujian province kills at least 26 people.",
  },
  {
    kicker: "PAKISTAN",
    headline: ["30 HOSTAGES AT", "REKO DIQ MINE"],
    summary:
      "Militants seize a copper-gold mine; two Australians are among the captives.",
  },
  {
    kicker: "RUSSIA",
    headline: ["BLAST AT SAROV", "NUCLEAR SITE"],
    summary:
      "An explosion at Russia's nuclear weapons research centre kills five people.",
  },
  {
    kicker: "WASHINGTON",
    headline: ["BOLTON JAILED,", "WALTZ PROMOTED"],
    summary:
      "Ex-adviser Bolton gets 6 months for classified notes; Trump names Mike Waltz press secretary.",
  },
  {
    kicker: "DOHA FORUM",
    headline: ["MI6: AI COULD ARM", "THE NEXT WAR"],
    summary:
      "MI6 chief warns AI could speed weapons and attacks; the King unveils AI principles signed by tech giants.",
  },
  {
    kicker: "SCIENCE",
    headline: ["ASTEROID SAMPLED,", "$40 HIV SHOT"],
    summary:
      "China's Tianwen-2 grabs a sample from asteroid Kamo'oalewa; cheap lenacapavir reaches Zambia.",
  },
  {
    kicker: "GAMBIA",
    headline: ["GAMBIA VOTES", "WITH MARBLES"],
    summary:
      "Voters drop marbles into metal drums to choose their next president.",
  },
];

const ALSO_TODAY =
  "ALSO TODAY: SAUDI VOWS A RESPONSE TO HOUTHI ATTACKS - TANKER HIT NEAR FUJAIRAH - 23 MIGRANTS DEAD OFF TUNISIA - CUBA LEAFLETS OVER HAVANA - MAN UTD WIN AFTER FAN PROTEST - DACHSHUND CHRISTMAS PARADE IN ZAGREB";
const MARKETS_1 = "MARKETS: S&P 500 -1.5%  |  NASDAQ -2.4%  |  NIKKEI -2.7%  |  BRENT $91.63";
const MARKETS_2 = "U.S. JOBS FLAT IN NOVEMBER, UNEMPLOYMENT 4.0%";
const FOOTER =
  "ALL EVENTS HAPPENED OR WERE FIRST REPORTED ON 5 DECEMBER 2026 - SOURCES: AP, REUTERS, BBC";

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
const MX = 40; // page margin
const CW = 1520; // content width

function drawMasthead(): void {
  hline(MX, 40, CW, 6, RED);
  drawTextCentered("THE WORLD IN ONE PAGE", W / 2, 62, 4, INK);
  drawTextCentered("SATURDAY 5 DECEMBER 2026", W / 2, 98, 8, INK);
  drawTextCentered("THE DAY'S NEWS, DRAWN AS ONE FRONT PAGE", W / 2, 166, 2, GREY);
  hline(MX, 192, CW, 4, INK);
  hline(MX, 200, CW, 2, RED);
}

function drawLead(): void {
  const x = MX;
  const y = 216;
  const w = CW;
  const h = 230;
  rect(x, y, w, h, CARD);
  border(x, y, w, h, 3, INK);
  rect(x, y, 10, h, RED);

  drawText(LEAD_KICKER, x + 32, y + 22, 3, RED);
  drawText(LEAD_HEADLINE[0], x + 32, y + 56, 7, INK);
  drawText(LEAD_HEADLINE[1], x + 32, y + 112, 7, INK);

  // Stat column on the right.
  const sx = x + 1032;
  vline(sx - 24, y + 24, h - 48, 2, INK);
  const statY = [y + 54, y + 96, y + 138];
  for (let i = 0; i < LEAD_STATS.length; i++) {
    rect(sx, statY[i] + 4, 12, 12, RED);
    drawText(LEAD_STATS[i], sx + 24, statY[i], 4, NAVY);
  }

  const sub = wrap(LEAD_SUB, 940, 3);
  for (let i = 0; i < sub.length; i++) {
    drawText(sub[i], x + 32, y + 176 + i * 24, 3, INK);
  }
}

function drawCard(s: Story, x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, CARD);
  border(x, y, w, h, 2, INK);
  rect(x, y, w, 6, RED);
  drawText(s.kicker, x + 16, y + 20, 2, RED);
  for (let i = 0; i < s.headline.length; i++) {
    drawText(s.headline[i], x + 16, y + 46 + i * 34, 4, INK);
  }
  hline(x + 16, y + 122, w - 32, 2, INK);
  const lines = wrap(s.summary, w - 32, 3);
  for (let i = 0; i < lines.length; i++) {
    drawText(lines[i], x + 16, y + 136 + i * 24, 3, INK);
  }
}

function drawGrid(): void {
  const cols = [MX, MX + 515, MX + 1030];
  const rows = [466, 746, 1026];
  const cw = 490;
  const ch = 260;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      drawCard(STORIES[r * 3 + c], cols[c], rows[r], cw, ch);
    }
  }
}

function drawStrips(): void {
  // Also-today band.
  const ay = 1306;
  rect(MX, ay, CW, 84, NAVY);
  const lines = wrap(ALSO_TODAY, CW - 32, 3);
  for (let i = 0; i < lines.length; i++) {
    drawText(lines[i], MX + 16, ay + 10 + i * 24, 3, WHITE);
  }

  // Markets band.
  const my = 1410;
  rect(MX, my, CW, 64, INK);
  drawTextCentered(MARKETS_1, W / 2, my + 10, 3, GOLD);
  drawTextCentered(MARKETS_2, W / 2, my + 38, 3, WHITE);

  drawTextCentered(FOOTER, W / 2, 1496, 2, GREY);
}

// ---------------------------------------------------------------------------
// Minimal PNG encoder (RGB, 8-bit, filter 0 per row)
// ---------------------------------------------------------------------------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    fb.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  rect(0, 0, W, H, PAPER);
  drawMasthead();
  drawLead();
  drawGrid();
  drawStrips();

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  const png = encodePNG();
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${W}x${H}, ${png.length} bytes)`);
}

main();
