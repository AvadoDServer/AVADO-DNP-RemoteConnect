// Who may change the list of allowed devices? Runs INSIDE the container (it
// needs real host names and headers, which only a raw request can set):
//   docker cp test/api-test.js <container>:/tmp/ && docker exec <container> node /tmp/api-test.js
// test/container-test.sh does this. Exit code 0 = all passed.
const http = require("http");
const HOST = "remoteconnect.my.ava.do";
const DEVICE = "0123456789"; // a made-up device
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"} ${what}`); if (!ok) failed++; };

function call(method, path, { port = 80, host = HOST, headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, headers: { host, ...headers } }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => { let json; try { json = JSON.parse(text); } catch (e) { } resolve({ status: res.statusCode, headers: res.headers, json }); });
    });
    req.on("error", (e) => resolve({ status: 0, headers: {}, error: e.message }));
    req.end(body);
  });
}
const JSON_TYPE = { "content-type": "application/json" };
const wizard = { ...JSON_TYPE, "x-avado-request": "1", origin: `http://${HOST}` };
const post = (path, body = {}, o = {}) => call("POST", path, { headers: wizard, body: JSON.stringify(body), ...o });
const isAllowed = async () => {
  const { json } = await call("GET", "/api/network/members");
  const m = (json || []).find((x) => x && x.address === DEVICE);
  return m ? m.authorized : undefined;
};

(async () => {
  const status = await call("GET", "/api/network/status");
  const own = status.json && status.json.networkid;
  check(status.status === 200 && /^[0-9a-f]{16}$/.test(own), "the wizard reads the network");
  check(status.json && own.startsWith(status.json.status.address), "the box itself is the controller of its network");

  // A web page the owner happens to open: none of these may allow a device
  const evil = { origin: "https://evil.example" };
  const attacks = [
    ["old link on port 81", () => call("GET", `/network/add/${DEVICE}`, { port: 81 })],
    ["old link on port 80", () => call("GET", `/api/network/add/${DEVICE}`)],
    ["form post (text/plain)", () => call("POST", `/api/network/add/${DEVICE}`, { headers: { ...evil, "content-type": "text/plain" }, body: "{}" })],
    ["form post without an origin", () => call("POST", `/api/network/add/${DEVICE}`, { headers: { "content-type": "text/plain" }, body: "{}" })],
    ["post with our header from another site", () => post(`/api/network/add/${DEVICE}`, {}, { headers: { ...wizard, ...evil } })],
    ["post from another page of the box", () => post(`/api/network/add/${DEVICE}`, {}, { headers: { ...wizard, origin: "http://ipfs.my.ava.do:8080" } })],
    ["post with only a foreign referer", () => post(`/api/network/add/${DEVICE}`, {}, { headers: { ...JSON_TYPE, "x-avado-request": "1", referer: "https://evil.example/x" } })],
    ["post marked cross-site by the browser", () => post(`/api/network/add/${DEVICE}`, {}, { headers: { ...JSON_TYPE, "x-avado-request": "1", "sec-fetch-site": "cross-site" } })],
    ["DNS rebinding (own name pointed at the box)", () => post(`/api/network/add/${DEVICE}`, {}, { host: "evil.example", headers: { ...wizard, origin: "http://evil.example" } })],
    ["look-alike host name", () => post(`/api/network/add/${DEVICE}`, {}, { host: `${HOST}.evil.example`, headers: { ...wizard, origin: `http://${HOST}.evil.example` } })],
  ];
  for (const [name, run] of attacks) {
    const r = await run();
    check(r.status >= 400 && (await isAllowed()) !== true, `refused: ${name} (${r.status})`);
  }

  // ... nor read the network ID
  const rebind = await call("GET", "/api/network/status", { host: "evil.example" });
  check(rebind.status === 403 && !rebind.json?.networkid, "DNS rebinding can't read the network ID");
  const foreign = await call("GET", "/api/network/status", { headers: evil });
  check(!foreign.headers["access-control-allow-origin"], "no other site may read answers (no CORS header)");
  const sub = await call("GET", "/api/network/status", { headers: { origin: "http://x.ava.do" } });
  check(!sub.headers["access-control-allow-origin"], "nor other ava.do pages");
  const pre = await call("OPTIONS", `/api/network/add/${DEVICE}`, { headers: { ...evil, "access-control-request-method": "POST", "access-control-request-headers": "x-avado-request" } });
  check(pre.status >= 400 && !pre.headers["access-control-allow-origin"], `preflight gets no permission (${pre.status})`);

  // The database is for device names only
  check((await post("/api/db/set/networkid", { value: "ffffffffffffffff" })).status === 400, "the network ID can't be overwritten");
  check((await call("GET", "/api/network/status")).json.networkid === own, "the network ID is unchanged");
  check((await post("/api/network/add/not-a-device")).status === 400, "only a device ID is accepted");

  // What the owner does in the wizard still works
  check((await post(`/api/network/add/${DEVICE}`)).status === 200 && (await isAllowed()) === true, "the wizard allows a device");
  check((await post(`/api/db/set/name_${DEVICE}`, { value: "My phone" })).status === 200
    && (await call("GET", "/api/network/members")).json.find((m) => m.address === DEVICE).name === "My phone", "the wizard names a device");
  for (const action of ["remove", "delete"]) {
    const r = await post(`/api/network/${action}/${DEVICE}`, {}, { headers: { ...wizard, origin: "https://evil.example" } });
    check(r.status === 403 && (await isAllowed()) === true, `refused: ${action} from another site`);
  }
  check((await post(`/api/network/remove/${DEVICE}`)).status === 200 && (await isAllowed()) === false, "the wizard blocks it again");
  check((await post(`/api/network/delete/${DEVICE}`)).status === 200 && (await isAllowed()) === undefined, "the wizard removes it");
  const name = status.json.network.name;
  check((await post("/api/network/setname", { name: "test name" })).status === 200
    && (await call("GET", "/api/network/status")).json.network.name === "test name", "the wizard renames the network");
  await post("/api/network/setname", { name });

  // The page: only the AVADO Admin may show it inside itself
  const page = await call("GET", "/");
  check(page.status === 200 && page.headers["content-security-policy"] === "frame-ancestors 'self' http://my.ava.do https://my.ava.do http://admin.my.ava.do https://admin.my.ava.do http://my.avado http://my.dappnode http://admin.dappnode http://172.33.1.9", "only the Admin may frame the page");
  check((await call("GET", "/api/network/status", { host: "remoteconnect.avado" })).status === 200, "the page also works at remoteconnect.avado");
  process.exit(failed ? 1 : 0);
})();
