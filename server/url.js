"use strict";
/** Public base URL used inside the controller QR code. */
function buildBaseUrl({ publicUrl, headers, lan, port }) {
  if (publicUrl) return publicUrl.replace(/\/$/, "");
  const h = headers || {};
  if (h["x-forwarded-proto"] === "https") return `https://${h["x-forwarded-host"] || h.host}`;          // Render / Railway: follow the domain the host page is on
  const host = h.host || "";
  if (host && !/^(localhost|127\.|\[::1\])/.test(host)) return `http://${host}`;                         // opened via LAN IP / hostname already
  return `http://${lan}:${port}`;                                                                         // opened via localhost: phones need the LAN address
}
module.exports = { buildBaseUrl };
