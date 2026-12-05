// Vercel serverless entry: every /api/* request is rewritten here (see vercel.json).
// Static files in public/ are served by Vercel's CDN directly.
const { handle } = require("../server");

module.exports = (req, res) => handle(req, res);
