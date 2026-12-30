
module.exports = (server, config) => {

// The names the owner gives their devices. Nothing else in the database (the
// network ID!) may be read or changed from outside.
const isDeviceName = (key) => /^name_[0-9a-f]{10}$/.test(key);

server.post("/db/set/:name", (req, res, next) => {
    if (!isDeviceName(req.params.name) || !req.body || typeof req.body.value !== "string") {
        res.send(400, "not enough parameters");
        return next();
    }

    config.db.set(req.params.name, req.body.value);
    res.send(200, req.body);
    return next();
});

server.get("/db/get/:name", (req, res, next) => {
    if (!isDeviceName(req.params.name)) {
        res.send(400, "not enough parameters");
        return next();
    }
    const r = config.db.get(req.params.name);
    res.send(200, r);
    return next();
});

}
