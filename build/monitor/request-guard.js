// Only the Remote Connect page itself may use this API. It has no login, and
// it decides which devices reach the box, so a website the owner happens to
// open must not be able to call it. Same rules as the Tailscale, Care and
// Rocket Pool packages:
// - the request must name the box in its Host header: a page that points its
//   own domain at the box (DNS rebinding) sends its own name;
// - every change needs POST, our own header (another site can't send it
//   without a permission we never give) and, when present, our own Origin.
const { isIPv4 } = require("net");

// The names the box's own DNS and Docker give this package. Not
// remoteconnect.avadopackage.com: AVADO does not own that domain.
const NAMES = [
    "remoteconnect.my.ava.do",
    "remoteconnect.avado",
    "remoteconnect.avado.dnp.dappnode.eth",
    "my.remoteconnect.avado.dnp.dappnode.eth",
    "dappnodecore-remoteconnect.avado.dnp.dappnode.eth",
];

function isAllowedHost(header) {
    const m = /^([a-z0-9.-]+?)\.?(?::(\d{1,5}))?$/.exec(String(header || "").trim().toLowerCase());
    if (!m) return false;
    if (isIPv4(m[1]) || m[1] === "localhost") return true;
    return NAMES.includes(m[1]) && (!m[2] || m[2] === "80" || m[2] === "443");
}

function sameHost(value, host) {
    try {
        const url = new URL(value);
        return url.host.toLowerCase() === new URL(`${url.protocol}//${host}`).host.toLowerCase();
    } catch (e) {
        return false;
    }
}

// Why a request is refused, or null when it may go on
function refusal(req) {
    const h = req.headers;
    if (!isAllowedHost(h.host)) return "Unknown host";
    if (req.method === "GET" || req.method === "HEAD") return null;
    if (h["x-avado-request"] !== "1") return "Missing X-Avado-Request header";
    const from = h.origin !== undefined ? h.origin : h.referer;
    if (from !== undefined && !sameHost(from, h.host)) return "Cross-origin request refused";
    const site = h["sec-fetch-site"];
    if (site !== undefined && site !== "same-origin" && site !== "none") return "Cross-site request refused";
    return null;
}

module.exports = { refusal, isAllowedHost };
