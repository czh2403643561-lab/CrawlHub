import type { AssetRecord } from "./shared/types";
export function reviewReason({ width: w, height: h }: AssetRecord) {
  if (!w || !h) return "尺寸未知";
  if (w > 3 * h) return "细横幅";
  if (h > 5 * w) return "超长图";
  return Math.min(w, h) < 280 ? "短边过小" : "";
}
