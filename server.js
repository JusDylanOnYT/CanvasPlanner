const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 5500;
const ROOT = __dirname;
const MAX_CANVAS_PAGES = 5;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "POST" && url.pathname === "/api/canvas/todo") {
      await handleCanvasTodoProxy(req, res);
      return;
    }

    if (req.method === "GET") {
      serveStaticFile(url.pathname, res);
      return;
    }

    respondJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    respondJson(res, 500, { error: "Unexpected server error." });
  }
});

server.listen(PORT, () => {
  console.log(`Planner server running on http://localhost:${PORT}`);
});

async function handleCanvasTodoProxy(req, res) {
  const body = await readJsonBody(req);
  const rawDomain = typeof body.domain === "string" ? body.domain.trim() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";

  if (!rawDomain || !token) {
    respondJson(res, 400, { error: "Canvas domain and token are required." });
    return;
  }

  const domain = normalizeCanvasDomain(rawDomain);
  if (!domain) {
    respondJson(res, 400, { error: "Invalid Canvas domain URL." });
    return;
  }

  try {
    const items = await fetchCanvasTodoItems(domain, token);
    respondJson(res, 200, { items });
  } catch (error) {
    const message = error && error.message ? error.message : "Canvas proxy request failed.";
    const status = typeof error.status === "number" ? error.status : 502;
    respondJson(res, status, { error: message });
  }
}

function serveStaticFile(requestPath, res) {
  const safePath = requestPath === "/" ? "index.html" : requestPath.replace(/^[/\\]+/, "");
  const normalizedPath = path.normalize(safePath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(ROOT, normalizedPath);

  if (!fullPath.startsWith(ROOT)) {
    respondText(res, 403, "Forbidden");
    return;
  }

  fs.readFile(fullPath, (error, data) => {
    if (error) {
      if (error.code === "ENOENT") {
        respondText(res, 404, "Not found");
        return;
      }
      respondText(res, 500, "Server error");
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Request body too large."));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", reject);
  });
}

async function fetchCanvasTodoItems(domain, token) {
  let url = `${domain}/api/v1/users/self/todo?per_page=100`;
  const items = [];
  let pageCount = 0;

  while (url && pageCount < MAX_CANVAS_PAGES) {
    pageCount += 1;
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      const error = new Error("Canvas rejected the token. Check your API token and try again.");
      error.status = 401;
      throw error;
    }

    if (!response.ok) {
      const error = new Error(`Canvas API returned status ${response.status}.`);
      error.status = response.status;
      throw error;
    }

    const pageItems = await response.json();
    if (Array.isArray(pageItems)) {
      items.push(...pageItems);
    }

    const linkHeader = response.headers.get("Link");
    url = extractNextPageLink(linkHeader);
  }

  return items;
}

function extractNextPageLink(linkHeader) {
  if (!linkHeader) {
    return "";
  }

  const links = linkHeader.split(",");
  for (const linkPart of links) {
    const section = linkPart.trim();
    if (section.includes('rel="next"')) {
      const start = section.indexOf("<");
      const end = section.indexOf(">");
      if (start !== -1 && end !== -1 && end > start) {
        return section.slice(start + 1, end);
      }
    }
  }

  return "";
}

function normalizeCanvasDomain(rawDomain) {
  try {
    const url = new URL(rawDomain);
    return `${url.protocol}//${url.host}`;
  } catch (error) {
    return "";
  }
}

function respondJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function respondText(res, statusCode, message) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
  });
  res.end(message);
}
