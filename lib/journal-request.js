class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function readBody(req) {
  let body = req.body;
  if (body === undefined || body === null) {
    let length = 0;
    const chunks = [];
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 8192) throw new HttpError(413, "Request too large.");
      chunks.push(Buffer.from(chunk));
    }
    body = Buffer.concat(chunks).toString();
  }
  if (Buffer.byteLength(typeof body === "object" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body) > 8192) {
    throw new HttpError(413, "Request too large.");
  }
  if (typeof body !== "object" || Buffer.isBuffer(body)) {
    try { body = JSON.parse(body.toString()); } catch { throw new HttpError(400, "Invalid JSON."); }
  }
  if (!body || Array.isArray(body) || typeof body !== "object") throw new HttpError(400, "Invalid JSON.");
  return body;
}
module.exports = { HttpError, readBody };
