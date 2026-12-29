const { handle } = require("../lib/guestbook");
module.exports = (req, res) => handle(req, res, "save");
