import { limitSentence, type Role } from "@obey/contracts";
import type { LimitAnswer, LimitItem, LimitList, LimitRating, LimitSide } from "../api/types";

/** The five answers, best to worst. Each shows as a diamond: filled, half, open, accent outline, filled accent. */
export const RATINGS: { value: LimitRating; label: string }[] = [
  { value: "love", label: "Love it" },
  { value: "like", label: "Like it" },
  { value: "curious", label: "Curious" },
  { value: "soft", label: "Soft limit" },
  { value: "hard", label: "Hard limit" },
];
export const ratingOf = (r: LimitRating) => RATINGS.find((x) => x.value === r)!;

/** Items grouped by category, in list order. */
export function byCategory(items: LimitItem[]) {
  const groups = new Map<string, LimitItem[]>();
  for (const i of items) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  return [...groups.entries()];
}

const keen = (r: LimitRating | null | undefined) => r === "love" || r === "like";
export const otherSide = (s: LimitSide): LimitSide => (s === "dom" ? "sub" : "dom");

/** The side someone usually answers on: their role's, or for a switch the side opposite their partner's role. */
export function usualSide(role: Role, partnerRole: Role | undefined): LimitSide {
  if (role === "dominant") return "dom";
  if (role === "submissive") return "sub";
  return partnerRole === "dominant" ? "sub" : "dom";
}

/** One way round for one item, said to you: your answer for your side beside your partner's for theirs. */
export type LimitRow = { item: LimitItem; side: LimitSide; text: string; mine?: LimitAnswer; theirs?: LimitAnswer };

/** What an item says for one side, with the partner's name in it; items people added keep their title in front. */
export function rowText(item: LimitItem, side: LimitSide, partnerName: string | undefined) {
  const s = limitSentence(item.sentences[side], partnerName);
  return item.custom ? `${item.title}, ${s.charAt(0).toLowerCase()}${s.slice(1)}` : s;
}

/** Every item both ways round, in category order, your usual side first. */
export function limitRows(list: LimitList, meId: string, partnerId: string | undefined, partnerName: string | undefined, usual: LimitSide): LimitRow[] {
  const me = list.people.find((p) => p.userId === meId)?.sides;
  const them = partnerId ? list.people.find((p) => p.userId === partnerId)?.sides : undefined;
  return byCategory(list.items).flatMap(([, items]) =>
    items.flatMap((item) =>
      [usual, otherSide(usual)].map((side) => ({
        item,
        side,
        text: rowText(item, side, partnerName),
        mine: me?.[side][item.key],
        theirs: them?.[otherSide(side)][item.key],
      })),
    ),
  );
}

export type Verdict = "yes" | "maybe" | "no";
/**
 * Where a row lands once both have finished: a hard limit from either of you is off the table; both loving or liking it
 * is something you both want; and where one of you is curious or wants to go slow, it's worth a talk.
 */
export function verdict(r: LimitRow): Verdict | null {
  const x = r.mine?.rating;
  const y = r.theirs?.rating;
  if (x === "hard" || y === "hard") return "no";
  if (keen(x) && keen(y)) return "yes";
  if (x && y && (x === "curious" || x === "soft" || y === "curious" || y === "soft")) return "maybe";
  return null;
}

/** Draws the rows (both people's answers, or just yours) to a PNG in the current theme's colours, for saving or sharing. */
/** The results as a PNG. [icons] draws round 3's answer icons; without it, Letters' diamonds. */
export async function chartImage(rows: LimitRow[], names: string[], icons = false): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(`--md-${name}`).trim();
  const ink = token("on-surface");
  const muted = token("on-surface-variant");
  const line = token("outline-variant");
  const accent = token("primary");
  const paper = token("surface");
  const tones: Tones = icons
    ? { ink, accent, icons: { love: accent, like: accent, curious: token("outline"), soft: token("warn") || accent, hard: token("error") } }
    : { ink, accent };
  const serif = css.getPropertyValue("--font-serif").trim() || "Georgia, serif";
  const sans = css.getPropertyValue("--font-sans").trim() || "system-ui, sans-serif";
  const both = names.length > 1;
  const shown = rows.filter((r) => r.mine?.rating || (both && r.theirs?.rating));
  const cats = new Map<string, LimitRow[]>();
  for (const r of shown) cats.set(r.item.category, [...(cats.get(r.item.category) ?? []), r]);
  const groups = [...cats.entries()].map(([category, items]) => ({ category, items }));
  const cols = 2;
  const colW = 520;
  const row = 40;
  const pad = 48;
  const heights = groups.map((g) => 40 + g.items.length * row);
  const colHeights = Array<number>(cols).fill(0);
  const top = 150;
  const placed = groups.map((g, i) => {
    const c = colHeights.indexOf(Math.min(...colHeights));
    const y = colHeights[c]!;
    colHeights[c]! += heights[i]! + 32;
    return { g, x: pad + c * (colW + pad), y: top + y };
  });
  const width = pad + cols * (colW + pad);
  const height = top + Math.max(...colHeights, 0) + pad;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ink;
  ctx.font = `400 56px ${serif}`;
  ctx.fillText("Limits", pad, 86);
  ctx.font = `400 16px ${sans}`;
  ctx.fillStyle = muted;
  ctx.fillText(names.join(" and "), pad, 118);
  // The key, right-aligned on the name line.
  let kx = width - pad;
  for (const r of [...RATINGS].reverse()) {
    const w = ctx.measureText(r.label).width;
    kx -= w;
    ctx.fillStyle = muted;
    ctx.fillText(r.label, kx, 118);
    kx -= 18;
    mark(ctx, kx + 6, 112, 5, r.value, tones);
    kx -= 22;
  }
  const colX = (x: number, i: number) => x + colW - 20 - (names.length - 1 - i) * 56;
  for (const { g, x, y } of placed) {
    ctx.font = `400 15px ${sans}`;
    ctx.fillStyle = muted;
    ctx.fillText(g.category, x, y + 20);
    names.forEach((n, i) => {
      ctx.textAlign = "center";
      ctx.fillText(n.length > 6 ? n.charAt(0).toUpperCase() : n, colX(x, i), y + 20);
      ctx.textAlign = "left";
    });
    g.items.forEach((r, n) => {
      const ry = y + 40 + n * row;
      ctx.fillStyle = ink;
      ctx.font = `400 18px ${sans}`;
      ctx.fillText(clip(ctx, r.text, colW - 40 - names.length * 56), x, ry + 26);
      [r.mine, r.theirs].slice(0, names.length).forEach((a, i) => {
        if (a?.rating) mark(ctx, colX(x, i), ry + 20, 8, a.rating, tones);
        else {
          // No answer: a short muted dash, as on the page.
          ctx.strokeStyle = muted;
          ctx.lineWidth = 1.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(colX(x, i) - 5, ry + 20);
          ctx.lineTo(colX(x, i) + 5, ry + 20);
          ctx.stroke();
          ctx.lineCap = "butt";
        }
      });
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, ry + row);
      ctx.lineTo(x + colW, ry + row);
      ctx.stroke();
    });
  }
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
}

/** A rating's diamond, matching the page: love filled, like half, curious open, soft accent outline, hard filled accent. */
/** Each answer's filled Material Symbols Rounded icon (viewBox 0 -960 960 960), for the saved image in round 3. */
const ICON_PATHS: Record<LimitRating, string> = {
  love: "M451.5-152q-14.5-5-25.5-16l-69-63q-106-97-191.5-192.5T80-634q0-94 63-157t157-63q53 0 100 22.5t80 61.5q33-39 80-61.5T660-854q94 0 157 63t63 157q0 115-85 211T602-230l-68 62q-11 11-25.5 16t-28.5 5q-14 0-28.5-5Z",
  like: "M840-640q32 0 56 24t24 56v80q0 7-1.5 15t-4.5 15L794-168q-9 20-30 34t-44 14H400q-33 0-56.5-23.5T320-200v-407q0-16 6.5-30.5T344-663l217-216q15-14 35.5-17t39.5 7q19 10 27.5 28t3.5 37l-45 184h218ZM160-120q-33 0-56.5-23.5T80-200v-360q0-33 23.5-56.5T160-640q33 0 56.5 23.5T240-560v360q0 33-23.5 56.5T160-120Z",
  curious: "M513.5-254.5Q528-269 528-290t-14.5-35.5Q499-340 478-340t-35.5 14.5Q428-311 428-290t14.5 35.5Q457-240 478-240t35.5-14.5ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm4-572q25 0 43.5 16t18.5 40q0 22-13.5 39T502-525q-23 20-40.5 44T444-427q0 14 10.5 23.5T479-394q15 0 25.5-10t13.5-25q4-21 18-37.5t30-31.5q23-22 39.5-48t16.5-58q0-51-41.5-83.5T484-720q-38 0-72.5 16T359-655q-7 12-4.5 25.5T368-609q14 8 29 5t25-17q11-15 27.5-23t34.5-8Z",
  soft: "M259-139q-99-99-99-241v-380q0-17 11.5-28.5T200-800q17 0 28.5 11.5T240-760v240h80v-320q0-17 11.5-28.5T360-880q17 0 28.5 11.5T400-840v320h80v-360q0-17 11.5-28.5T520-920q17 0 28.5 11.5T560-880v360h80v-280q0-17 11.5-28.5T680-840q17 0 28.5 11.5T720-800v230q-29 21-44.5 53T660-450v50h-50q-63 0-106.5 43.5T460-250v50q0 13 8.5 21.5T490-170q13 0 21.5-8.5T520-200v-50q0-38 26-64t64-26h70q17 0 28.5-11.5T720-380v-70q0-38 26-64t64-26q13 0 21.5 8.5T840-510v130q0 142-99 241T500-40q-142 0-241-99Z",
  hard: "M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM677-227q16-12 30-26t26-30L283-733q-16 12-30 26t-26 30l450 450Z",
};

type Tones = { ink: string; accent: string; icons?: Record<LimitRating, string> };

/** A rating's mark: round 3's icon in its colour when [c.icons] is set, otherwise the Letters diamond. */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rating: LimitRating, c: Tones) {
  if (!c.icons) return diamond(ctx, x, y, r, rating, c);
  const size = r * 2.5;
  ctx.save();
  ctx.translate(x - size / 2, y + size / 2);
  ctx.scale(size / 960, size / 960);
  ctx.fillStyle = c.icons[rating];
  if (rating === "like") ctx.globalAlpha = 0.6;
  ctx.fill(new Path2D(ICON_PATHS[rating]));
  ctx.restore();
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rating: LimitRating, c: { ink: string; accent: string }) {
  const color = rating === "soft" || rating === "hard" ? c.accent : c.ink;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  if (rating === "love" || rating === "hard") {
    ctx.fillStyle = color;
    ctx.fill();
  } else if (rating === "like") {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - r, r * 2, r);
    ctx.restore();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function clip(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
