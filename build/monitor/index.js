const fs = require('fs');
const path = require("path");
const restify = require("restify");
const { refusal } = require("./request-guard");
const Controller = require('./zerotier-controller');
const Service = require('zerotier-service');
const JSONdb = require('simple-json-db');
const authTokenFilePath = process.argv[2];
const dataDir = process.argv[3];

if (!authTokenFilePath || !dataDir) {
    console.log("please provide");
    console.log("-file location of Zt secret");
    console.log("-a folder to persist data to reload after restart");
    console.log(process.argv);
    process.exit();
}

const databaseFile = path.join(dataDir, 'database.json');
console.log("databaseFile", databaseFile)
const db = new JSONdb(databaseFile);


// Get ZT auth token to create & manage networks
const authToken = fs.readFileSync(authTokenFilePath, 'utf8');

// ZT controller manages creating networks & managing members
// 127.0.0.1, not "localhost": Node connects to ::1 first, and after a few calls
// ZeroTier could not restart ("cannot bind to local control interface port 9993")
const host = '127.0.0.1';
const controller = new Controller({ authToken, host });

// ZT service manages network connections
const service = new Service({ authToken, host });

const config = {
    dataDir: dataDir,
    db: db,
    ztController: controller,
    ztService: service,
};

console.log("Monitor starting...");

const server = restify.createServer({
    name: "MONITOR",
    version: "1.0.0"
});

// Before routing, so it also covers unknown paths and preflights. There is no
// CORS: the page and this API share one address (nginx passes /api/ on here).
server.pre((req, res, next) => {
    const reason = refusal(req);
    if (!reason) return next();
    console.log(`refused ${req.method} ${req.path()}: ${reason}`);
    res.send(403, { message: reason });
    return next(false);
});
server.use(restify.plugins.bodyParser());

require("./routes-db")(server, config);
require("./routes-zt")(server, config);

// answers when the monitor runs (used by test/container-test.sh)
server.get("/ping", async (req, res) => res.send(200));

async function startServer() {
    const { createNetwork } = require("./util/zt")(config);

    if (!db.has('networkid')) {
        console.log("Initialize ZT network");
        const {networkid} = await createNetwork();
        db.set('networkid', networkid);
        console.log(`created network ${networkid}`);
    } else {
        console.log(`Existing AVADO ZT network found - id is ${db.get('networkid')}`);
    }

    // nginx on port 80 is the only way in
    server.listen(81, "127.0.0.1", function () {
        console.log("%s listening at %s", server.name, server.url);
    });
}

startServer();
