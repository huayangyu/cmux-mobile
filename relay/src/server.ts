import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import { ADMIN_DASHBOARD_HTML } from "./admin.js";
import { KeyStore, type AccessKeyRecord, type AccessKeyView } from "./key-store.js";

const PORT = Number(process.env.RELAY_PORT || 18788);
const HOST = process.env.RELAY_HOST || "127.0.0.1";
const RELAY_VERSION = "0.2.0";
const MAX_ROOMS = Number(process.env.RELAY_MAX_ROOMS || 100);
const MAX_CLIENTS_PER_ROOM = Number(process.env.RELAY_MAX_CLIENTS_PER_ROOM || 5);
const MAX_PAYLOAD_BYTES = Number(process.env.RELAY_MAX_PAYLOAD_BYTES || 512 * 1024);
const IDLE_TIMEOUT_MS = Number(process.env.RELAY_IDLE_TIMEOUT_MS || 30 * 60 * 1000);
const ALLOW_OPEN = process.env.RELAY_ALLOW_OPEN === "1";
const ADMIN_TOKEN = (process.env.RELAY_ADMIN_TOKEN || "").trim();
const DATA_FILE =
  process.env.RELAY_DATA_FILE || path.join(process.cwd(), "data", "keys.json");
const FRPS_API_URL = (process.env.FRPS_API_URL || "").trim().replace(/\/+$/, "");
const FRPS_API_USER = (process.env.FRPS_API_USER || "").trim();
const FRPS_API_PASS = (process.env.FRPS_API_PASS || "").trim();

const seedKeys = (process.env.RELAY_ACCESS_KEYS || "")
  .split(",")
  .map((k) => k.trim())
  .filter(Boolean);

const keyStore = new KeyStore({ filePath: DATA_FILE, seedKeys });

if (!ALLOW_OPEN && keyStore.size() === 0 && !ADMIN_TOKEN) {
  console.error(
    "[relay] Refusing to start without keys or RELAY_ADMIN_TOKEN (set RELAY_ACCESS_KEYS, RELAY_ADMIN_TOKEN, or RELAY_ALLOW_OPEN=1)."
  );
  process.exit(1);
}

type Role = "host" | "client";

interface PeerMeta {
  ws: WebSocket;
  role: Role;
  roomId: string;
  keyId: string | null;
}

interface Room {
  id: string;
  tokenHash: string;
  ownerKeyId: string | null;
  host: WebSocket | null;
  clients: Set<WebSocket>;
  lastActivityAt: number;
}

const rooms = new Map<string, Room>();
const peers = new Map<WebSocket, PeerMeta>();
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getHeaderString(req: http.IncomingMessage, name: string): string {
  const v = req.headers[name.toLowerCase()];
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v) && v.length > 0) return v[0].trim();
  return "";
}

function rawDataByteLength(data: RawData): number {
  if (Buffer.isBuffer(data)) return data.byteLength;
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (Array.isArray(data)) {
    let total = 0;
    for (const buf of data) total += buf.byteLength;
    return total;
  }
  return 0;
}

function countActiveByKey(keyId: string): { activeRooms: number; activeConnections: number } {
  let activeConnections = 0;
  const keyRooms = new Set<string>();
  for (const meta of peers.values()) {
    if (meta.keyId === keyId && meta.ws.readyState === WebSocket.OPEN) {
      activeConnections += 1;
      keyRooms.add(meta.roomId);
    }
  }
  return { activeRooms: keyRooms.size, activeConnections };
}

function disconnectKeyPeers(keyId: string, reason: string): number {
  let closed = 0;
  for (const meta of Array.from(peers.values())) {
    if (meta.keyId === keyId) {
      try {
        meta.ws.close(4003, reason);
      } catch {
        // ignore
      }
      closed += 1;
    }
  }
  return closed;
}

function cleanupRoomIfEmpty(room: Room): void {
  if (!room.host && room.clients.size === 0) {
    rooms.delete(room.id);
  }
}

function rejectUpgrade(socket: import("node:stream").Duplex, status: number, reason: string): void {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

function isAdminAuthorized(req: http.IncomingMessage): boolean {
  if (!ADMIN_TOKEN) return false;
  const auth = getHeaderString(req, "authorization");
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  return timingSafeEqualStr(provided, ADMIN_TOKEN);
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
      if (body.length > 64 * 1024) {
        reject(new Error("Body too large"));
      }
    });
    req.on("end", () => {
      if (!body.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body) as Record<string, unknown>);
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJsonRes(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function toKeyView(rec: AccessKeyRecord): AccessKeyView {
  const active = countActiveByKey(rec.id);
  return {
    ...rec,
    activeRooms: active.activeRooms,
    activeConnections: active.activeConnections,
    totalBytes: rec.bytesIn + rec.bytesOut,
  };
}

interface FrpsProxyView {
  name: string;
  remotePort: number | null;
  status: string;
  curConns: number;
  todayTrafficIn: number;
  todayTrafficOut: number;
  lastStartTime: string;
  lastCloseTime: string;
  clientID: string;
}

interface FrpsOverview {
  enabled: boolean;
  error?: string;
  onlineCount: number;
  totalCount: number;
  curConns: number;
  todayTrafficIn: number;
  todayTrafficOut: number;
  proxies: FrpsProxyView[];
}

async function fetchFrpsOverview(): Promise<FrpsOverview> {
  if (!FRPS_API_URL) {
    return {
      enabled: false,
      onlineCount: 0,
      totalCount: 0,
      curConns: 0,
      todayTrafficIn: 0,
      todayTrafficOut: 0,
      proxies: [],
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const headers: Record<string, string> = {};
    if (FRPS_API_USER || FRPS_API_PASS) {
      headers.Authorization =
        "Basic " + Buffer.from(`${FRPS_API_USER}:${FRPS_API_PASS}`).toString("base64");
    }
    const res = await fetch(`${FRPS_API_URL}/api/proxy/tcp`, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      proxies?: Array<{
        name?: string;
        conf?: { remotePort?: number };
        status?: string;
        curConns?: number;
        todayTrafficIn?: number;
        todayTrafficOut?: number;
        lastStartTime?: string;
        lastCloseTime?: string;
        clientID?: string;
      }>;
    };
    const proxies: FrpsProxyView[] = (data.proxies ?? [])
      .map((p) => ({
        name: p.name || "unknown",
        remotePort: typeof p.conf?.remotePort === "number" ? p.conf.remotePort : null,
        status: p.status || "offline",
        curConns: p.curConns ?? 0,
        todayTrafficIn: p.todayTrafficIn ?? 0,
        todayTrafficOut: p.todayTrafficOut ?? 0,
        lastStartTime: p.lastStartTime || "",
        lastCloseTime: p.lastCloseTime || "",
        clientID: p.clientID || "",
      }))
      .sort((a, b) => (a.remotePort ?? 99999) - (b.remotePort ?? 99999));

    return {
      enabled: true,
      onlineCount: proxies.filter((p) => p.status === "online").length,
      totalCount: proxies.length,
      curConns: proxies.reduce((acc, p) => acc + p.curConns, 0),
      todayTrafficIn: proxies.reduce((acc, p) => acc + p.todayTrafficIn, 0),
      todayTrafficOut: proxies.reduce((acc, p) => acc + p.todayTrafficOut, 0),
      proxies,
    };
  } catch (err) {
    return {
      enabled: true,
      error: err instanceof Error ? err.message : String(err),
      onlineCount: 0,
      totalCount: 0,
      curConns: 0,
      todayTrafficIn: 0,
      todayTrafficOut: 0,
      proxies: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname === "/health" || pathname === "/relay/health") {
    let hostCount = 0;
    let clientCount = 0;
    for (const room of rooms.values()) {
      if (room.host) hostCount += 1;
      clientCount += room.clients.size;
    }
    sendJsonRes(res, 200, {
      ok: true,
      relayVersion: RELAY_VERSION,
      rooms: rooms.size,
      hosts: hostCount,
      clients: clientCount,
      authRequired: !ALLOW_OPEN,
      adminEnabled: Boolean(ADMIN_TOKEN),
    });
    return;
  }

  // Admin Web UI (static shell; all data requires Bearer RELAY_ADMIN_TOKEN)
  if ((pathname === "/admin" || pathname === "/admin/" || pathname === "/relay/admin" || pathname === "/relay/admin/") && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(ADMIN_DASHBOARD_HTML);
    return;
  }

  // Normalize /relay/admin/api/* -> /admin/api/*
  const apiPath = pathname.startsWith("/relay/admin/api")
    ? pathname.slice("/relay".length)
    : pathname;

  if (apiPath.startsWith("/admin/api")) {
    if (!isAdminAuthorized(req)) {
      sendJsonRes(res, 401, { ok: false, error: "Unauthorized" });
      return;
    }

    try {
      if (apiPath === "/admin/api/overview" && req.method === "GET") {
        const keyViews = keyStore.listAll().map(toKeyView);
        const totalBytes = keyViews.reduce((acc, k) => acc + k.totalBytes, 0);
        const frps = await fetchFrpsOverview();
        sendJsonRes(res, 200, {
          ok: true,
          summary: {
            activeRooms: rooms.size,
            activeConnections: peers.size,
            totalKeys: keyViews.length,
            enabledKeys: keyViews.filter((k) => k.enabled).length,
            totalBytes,
          },
          keys: keyViews,
          frps,
        });
        return;
      }

      if (apiPath === "/admin/api/keys" && req.method === "POST") {
        const body = await readJsonBody(req);
        const rec = keyStore.create({
          label: typeof body.label === "string" ? body.label : undefined,
          maxRooms: typeof body.maxRooms === "number" ? body.maxRooms : undefined,
          maxConnections: typeof body.maxConnections === "number" ? body.maxConnections : undefined,
          trafficLimitMB: typeof body.trafficLimitMB === "number" ? body.trafficLimitMB : undefined,
          customKey: typeof body.customKey === "string" ? body.customKey : undefined,
        });
        sendJsonRes(res, 201, { ok: true, key: toKeyView(rec) });
        return;
      }

      const keyIdMatch = apiPath.match(/^\/admin\/api\/keys\/([a-zA-Z0-9-]+)$/);
      if (keyIdMatch) {
        const keyId = keyIdMatch[1];
        if (req.method === "PATCH") {
          const body = await readJsonBody(req);
          const updated = keyStore.update(keyId, {
            label: typeof body.label === "string" ? body.label : undefined,
            enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
            maxRooms: typeof body.maxRooms === "number" ? body.maxRooms : undefined,
            maxConnections: typeof body.maxConnections === "number" ? body.maxConnections : undefined,
            trafficLimitMB: typeof body.trafficLimitMB === "number" ? body.trafficLimitMB : undefined,
            resetTraffic: body.resetTraffic === true,
          });
          if (!updated) {
            sendJsonRes(res, 404, { ok: false, error: "Key not found" });
            return;
          }
          let kicked = 0;
          if (!updated.enabled) {
            kicked = disconnectKeyPeers(keyId, "Key disabled by admin");
          }
          sendJsonRes(res, 200, { ok: true, key: toKeyView(updated), kicked });
          return;
        }

        if (req.method === "DELETE") {
          const removed = keyStore.remove(keyId);
          if (!removed) {
            sendJsonRes(res, 404, { ok: false, error: "Key not found" });
            return;
          }
          const kicked = disconnectKeyPeers(keyId, "Key deleted by admin");
          sendJsonRes(res, 200, { ok: true, kicked });
          return;
        }
      }

      sendJsonRes(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      sendJsonRes(res, 400, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  sendJsonRes(res, 404, { ok: false, error: "Not found" });
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_PAYLOAD_BYTES,
});

server.on("upgrade", (req, socket, head) => {
  let url: URL;
  try {
    url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  } catch {
    rejectUpgrade(socket, 400, "Bad Request");
    return;
  }

  const rawKey = url.searchParams.get("key")?.trim() || getHeaderString(req, "x-relay-key");
  let keyRecord: AccessKeyRecord | null = null;

  if (!ALLOW_OPEN) {
    keyRecord = keyStore.findByKey(rawKey);
    if (!keyRecord) {
      rejectUpgrade(socket, 401, "Unauthorized");
      return;
    }
    if (!keyRecord.enabled) {
      rejectUpgrade(socket, 403, "Key Disabled");
      return;
    }
    if (keyStore.isOverTrafficLimit(keyRecord)) {
      rejectUpgrade(socket, 429, "Traffic Limit Exceeded");
      return;
    }
  }

  const roomId = url.searchParams.get("room")?.trim() || getHeaderString(req, "x-relay-room");
  const token = url.searchParams.get("token")?.trim() || getHeaderString(req, "x-relay-token");
  const rawRole = (
    url.searchParams.get("role")?.trim() ||
    getHeaderString(req, "x-relay-role") ||
    "client"
  ).toLowerCase();

  if (!ROOM_ID_RE.test(roomId)) {
    rejectUpgrade(socket, 400, "Invalid Room ID");
    return;
  }
  if (!token || token.length < 8) {
    rejectUpgrade(socket, 400, "Invalid Room Token");
    return;
  }
  if (rawRole !== "host" && rawRole !== "client") {
    rejectUpgrade(socket, 400, "Invalid Role");
    return;
  }
  const role: Role = rawRole;
  const tokenHash = sha256(token);

  // Enforce per-key connection & room limits
  if (keyRecord) {
    const active = countActiveByKey(keyRecord.id);
    if (active.activeConnections >= keyRecord.maxConnections) {
      rejectUpgrade(socket, 429, "Key Connection Limit Reached");
      return;
    }
    const isJoiningNewRoom = !rooms.has(roomId);
    if (isJoiningNewRoom && active.activeRooms >= keyRecord.maxRooms) {
      rejectUpgrade(socket, 429, "Key Room Limit Reached");
      return;
    }
  }

  let room = rooms.get(roomId);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) {
      rejectUpgrade(socket, 503, "Relay Room Limit Reached");
      return;
    }
    room = {
      id: roomId,
      tokenHash,
      ownerKeyId: keyRecord?.id ?? null,
      host: null,
      clients: new Set(),
      lastActivityAt: Date.now(),
    };
    rooms.set(roomId, room);
  } else {
    if (!timingSafeEqualStr(room.tokenHash, tokenHash)) {
      rejectUpgrade(socket, 403, "Room Token Mismatch");
      return;
    }
    if (role === "client" && room.clients.size >= MAX_CLIENTS_PER_ROOM) {
      rejectUpgrade(socket, 429, "Room Client Limit Reached");
      return;
    }
  }

  const targetRoom = room;
  const keyId = keyRecord?.id ?? null;
  wss.handleUpgrade(req, socket, head, (ws) => {
    attachToRoom(ws, targetRoom, role, keyId);
  });
});

function attachToRoom(ws: WebSocket, room: Room, role: Role, keyId: string | null): void {
  room.lastActivityAt = Date.now();
  peers.set(ws, { ws, role, roomId: room.id, keyId });
  if (keyId) {
    keyStore.touch(keyId);
  }

  if (role === "host") {
    if (room.host && room.host !== ws) {
      try {
        room.host.close(4000, "Replaced by newer host connection");
      } catch {
        // ignore
      }
    }
    room.host = ws;
    console.log(`[relay] host joined room=${room.id} (clients=${room.clients.size})`);
  } else {
    room.clients.add(ws);
    console.log(`[relay] client joined room=${room.id} (clients=${room.clients.size}, host=${Boolean(room.host)})`);
  }

  // Transparent, protocol-agnostic forwarding with per-key traffic accounting
  ws.on("message", (data: RawData, isBinary: boolean) => {
    room.lastActivityAt = Date.now();
    const bytes = rawDataByteLength(data);
    let bytesOut = 0;

    if (role === "host") {
      for (const client of room.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(data, { binary: isBinary });
          bytesOut += bytes;
        }
      }
    } else {
      if (room.host && room.host.readyState === WebSocket.OPEN) {
        room.host.send(data, { binary: isBinary });
        bytesOut += bytes;
      }
    }

    if (keyId) {
      keyStore.recordTraffic(keyId, bytes, bytesOut);
      const rec = keyStore.findById(keyId);
      if (rec && keyStore.isOverTrafficLimit(rec)) {
        disconnectKeyPeers(keyId, "Traffic limit exceeded");
      }
    }
  });

  ws.on("close", () => {
    peers.delete(ws);
    if (role === "host") {
      if (room.host === ws) {
        room.host = null;
      }
      console.log(`[relay] host left room=${room.id}`);
    } else {
      room.clients.delete(ws);
      console.log(`[relay] client left room=${room.id} (clients=${room.clients.size})`);
    }
    cleanupRoomIfEmpty(room);
  });

  ws.on("error", () => {
    // handled by close
  });
}

// Heartbeat & idle room reaper
const heartbeatTimer = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.lastActivityAt > IDLE_TIMEOUT_MS) {
      room.host?.close(4001, "Idle timeout");
      for (const c of room.clients) {
        c.close(4001, "Idle timeout");
      }
      rooms.delete(room.id);
      continue;
    }
    if (room.host?.readyState === WebSocket.OPEN) {
      room.host.ping();
    }
    for (const c of room.clients) {
      if (c.readyState === WebSocket.OPEN) {
        c.ping();
      }
    }
  }
}, 25_000);

server.listen(PORT, HOST, () => {
  console.log(
    `🚀 cmux-mobile-relay v${RELAY_VERSION} listening on ws://${HOST}:${PORT} (keys=${keyStore.size()}, admin=${Boolean(ADMIN_TOKEN)}, maxRooms=${MAX_ROOMS})`
  );
});

const shutdown = () => {
  clearInterval(heartbeatTimer);
  keyStore.close();
  for (const meta of peers.values()) {
    try {
      meta.ws.terminate();
    } catch {
      // ignore
    }
  }
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
