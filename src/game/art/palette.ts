// 16-bit palette. Light comes from the upper left; every material has a
// highlight, base, shadow and deep tone.

export const C = {
  outline: "#1a1726",
  ink: "#14121c",
  white: "#ffffff",
  black: "#000000",

  // concrete stairs and slabs
  conc: ["#e2ddd2", "#c4bdb0", "#9c9488", "#6e675e", "#46413b"],
  // back flights sit deeper in the stairwell
  concBack: ["#b8b2a8", "#9a9389", "#7a736a", "#57514a", "#3a3631"],
  rail: ["#f4d35e", "#d6a92b", "#8f6b12"],

  // painted block walls per zone
  walls: [
    { hi: "#c9d3dd", base: "#b3bfcb", mortar: "#97a3b0", shade: "#7f8b98", stripe: "#3a78c2", stripeHi: "#6aa3e8" },
    { hi: "#ddd2bf", base: "#c9bca6", mortar: "#ab9e88", shade: "#8f826d", stripe: "#e0782a", stripeHi: "#ffa35c" },
    { hi: "#cbd9c8", base: "#b2c3ae", mortar: "#94a690", shade: "#788a74", stripe: "#d0393b", stripeHi: "#ff6b6b" },
  ],

  door: ["#b4bec8", "#8995a1", "#5f6b77", "#3d4650"],
  doorGlass: "#9fd3ff",
  hall: "#ffe7a8",
  exit: "#e0322f",

  // people
  skin: [
    ["#f7d3b5", "#e8b08c", "#c98a66"],
    ["#e6b28a", "#cf9068", "#a96b48"],
    ["#b97a52", "#9c5f3c", "#77452a"],
    ["#7a4a2e", "#613820", "#462616"],
  ],
  hair: ["#2b1d16", "#6b3d1e", "#d9b25d", "#a7a7ad", "#151319", "#b2442a"],
  shirts: [
    ["#5aa0ff", "#2f74d8", "#1d4e9c"],
    ["#5ad07a", "#2fa957", "#1d7a3c"],
    ["#ffd84a", "#e6b31e", "#a87d0b"],
    ["#ff8fc0", "#e8609e", "#a83a70"], // pink: purple is the player's colour
    ["#ff8a63", "#f2553a", "#b0331f"],
    ["#4fd3c8", "#24a89c", "#14736b"],
    ["#f0f0f0", "#c8c8d0", "#8e8e9a"],
  ],
  shorts: [["#3c4a66", "#2a3550", "#1b2338"], ["#2b2b33", "#1d1d24", "#111116"]],
  // the player: Megan. Her sprite art (art/playerArt.ts) is the real look; these
  // colours match it for the HUD icon, the boost shoe and the stand-in doll.
  player: {
    skin: ["#f8d4b8", "#e8b294", "#c48868"],
    hair: { root: "#5e3f2a", mid: "#86593a", ends: "#b98552", light: "#ddb07a" },
    eye: "#4c8ee0",
    lips: "#c8706e",
    shirt: ["#a46cf5", "#7b33d6", "#4f1c99"],
    shorts: ["#3b3656", "#2a2640", "#1a1729"],
    band: "#2ee6c9",
    shoe: ["#a66cff", "#7a3fd8"],
    shoeAccent: "#2ee6c9",
    bib: "#ffffff",
    bibInk: "#1a1726",
  },
  fire: {
    coat: ["#e8c46a", "#c9a246", "#94742a"],
    stripe: "#f1ff6b",
    silver: "#dfe6ee",
    helmet: ["#ffda3a", "#e0aa12", "#9c7106"],
    tank: ["#eef2f6", "#b9c2cc", "#7b8591"],
    boot: "#2a2420",
  },
  vest: ["#d6ff4a", "#b1e21c", "#7ea10c"],
  vestStripe: "#e8eef4",

  // items
  coin: ["#fff3a6", "#ffd23f", "#e0a215", "#9b6408"],
  heart: ["#ffb3c1", "#ff3b5c", "#c01639", "#7a0d24"],
  water: ["#d9f1ff", "#8fd0ff", "#4fa6f0", "#2a6fc0"],
  cup: ["#ffffff", "#dfe3ea", "#2f74d8"],
  bottle: ["#e8f7ff", "#9fd8ff", "#4aa3e8", "#1f5fae", "#2fa957"],

  hudBg: "#14121c",
  hudInk: "#ffffff",
  hudGold: "#ffd23f",
  hudRed: "#ff3b5c",
  hudTeal: "#2ee6c9",
} as const;

export function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

// 4x4 ordered dither threshold, used to blend sky bands the 16-bit way
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
