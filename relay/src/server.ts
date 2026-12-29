import crypto from "node:crypto";
import http from "node:http";
import { WebSocketServer, WebSocket, type RawData } from "ws";

const PORT = Number(process.env.RELAY_PORT || 18788);
const HOST = process.env.RELAY_HOST || "127.0.0.1";
const RELAY_VERSION = "0.1.0";
const MAX_ROOMS = Number(process.env.RELAY_MAX_ROOMS || 100);
const MAX_CLIENTS_PER_ROOM = Number(process.env.RELAY_MAX_CLIENTS_PER_ROOM || 5);
const MAX_PAYLOAD_BYTES = Number(process.env.RELAY_MAX_PAYLOAD_BYTES || 512 * 1024);
const IDLE_TIMEOUT_MS = Number(process.env.RELAY_IDLE_TIMEOUT_MS || 30 * 60 * 1000);
const ALLOW_OPEN = process.env.RELAY_ALLOW_OPEN === "1";

const ACCESS_KEYS = new Set(
  (process.env.RELAY_ACCESS_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
);

if (!ALLOW_OPEN && ACCESS_KEYS.size === 0) {
  console.error(
    "[relay] Refusing to start without RELAY_ACCESS_KEYS (set RELAY_ACCESS_KEYS=k1,k2 or RELAY_ALLOW_OPEN=1 for local dev)."
  );
  process.exit(1);
}

type Role = "host" | "client";

interface Room {
  id: string;
  tokenHash: string;
  host: WebSocket | null;
  clients: Set<WebSocket>;
  lastActivityAt: number;
}

const rooms = new Map<string, Room>();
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

function isValidAccessKey(key: string): boolean {
  if (ALLOW_OPEN) return true;
  for (const allowed of ACCESS_KEYS) {
    if (timingSafeEqualStr(key, allowed)) return true;
  }
  return false;
}

function getHeaderString(req: http.IncomingMessage, name: string): string {
  const v = req.headers[name.toLowerCase()];
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v) && v.length > 0) return v[0].trim();
  return "";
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

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/health" || url.pathname === "/relay/health") {
    let hostCount = 0;
    let clientCount = 0;
    for (const room of rooms.values()) {
      if (room.host) hostCount += 1;
      clientCount += room.clients.size;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        relayVersion: RELAY_VERSION,
        rooms: rooms.size,
        hosts: hostCount,
        clients: clientCount,
        authRequired: !ALLOW_OPEN,
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: false, error: "Not found" }));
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

  const key = url.searchParams.get("key")?.trim() || getHeaderString(req, "x-relay-key");
  if (!isValidAccessKey(key)) {
    rejectUpgrade(socket, 401, "Unauthorized");
    return;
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

  let room = rooms.get(roomId);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) {
      rejectUpgrade(socket, 503, "Relay Room Limit Reached");
      return;
    }
    room = {
      id: roomId,
      tokenHash,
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
  wss.handleUpgrade(req, socket, head, (ws) => {
    attachToRoom(ws, targetRoom, role);
  });
});

function attachToRoom(ws: WebSocket, room: Room, role: Role): void {
  room.lastActivityAt = Date.now();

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

  // Transparent, protocol-agnostic forwarding (supports both Text and Binary frames)
  ws.on("message", (data: RawData, isBinary: boolean) => {
    room.lastActivityAt = Date.now();
    if (role === "host") {
      for (const client of room.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(data, { binary: isBinary });
        }
      }
    } else {
      if (room.host && room.host.readyState === WebSocket.OPEN) {
        room.host.send(data, { binary: isBinary });
      }
    }
  });

  ws.on("close", () => {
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
    `🚀 cmux-mobile-relay v${RELAY_VERSION} listening on ws://${HOST}:${PORT} (auth=${ALLOW_OPEN ? "OPEN" : `${ACCESS_KEYS.size} keys`}, maxRooms=${MAX_ROOMS})`
  );
});

const shutdown = () => {
  clearInterval(heartbeatTimer);
  wss.close();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
