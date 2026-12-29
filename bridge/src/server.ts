import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { CmuxClient } from "./cmux-client.js";
import type { ClientMessage, CmuxNotification, CmuxTree, ServerMessage } from "./types.js";

const PORT = Number(process.env.CMUX_BRIDGE_PORT || 8787);
const HOST = process.env.CMUX_BRIDGE_HOST || "0.0.0.0";
const BRIDGE_VERSION = "0.1.0";
const TREE_POLL_MS = Number(process.env.CMUX_TREE_POLL_MS || 2500);
const SCREEN_POLL_MS = Number(process.env.CMUX_SCREEN_POLL_MS || 450);

interface Subscription {
  workspaceId: string;
  surfaceId: string;
  lines: number;
  lastHash: string;
}

function loadOrCreateConfigValue(fileName: string, bytes: number): string {
  const configDir = path.join(os.homedir(), ".config", "cmux-mobile");
  const targetFile = path.join(configDir, fileName);
  try {
    if (fs.existsSync(targetFile)) {
      const existing = fs.readFileSync(targetFile, "utf8").trim();
      if (existing) return existing;
    }
    fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
    const generated = crypto.randomBytes(bytes).toString("hex");
    fs.writeFileSync(targetFile, `${generated}\n`, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(bytes).toString("hex");
  }
}

function loadOrCreateToken(): string | null {
  if (process.env.CMUX_BRIDGE_NO_AUTH === "1") {
    return null;
  }
  if (process.env.CMUX_BRIDGE_TOKEN) {
    return process.env.CMUX_BRIDGE_TOKEN.trim();
  }
  return loadOrCreateConfigValue("token", 16);
}

function normalizeScreenText(raw: string): string {
  return raw.replace(/[ \t]+\n/g, "\n").replace(/\n+$/g, "");
}

function hashText(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex");
}

function listLocalAddresses(): string[] {
  const result: string[] = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === "IPv4" && !net.internal) {
        result.push(net.address);
      }
    }
  }
  return result;
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

async function main() {
  const cmux = new CmuxClient();
  const authToken = loadOrCreateToken();

  let cmuxVersion = "unknown";
  try {
    cmuxVersion = await cmux.version();
    const ok = await cmux.ping();
    if (!ok) {
      console.warn("[bridge] Warning: cmux ping did not return PONG");
    }
  } catch (err) {
    console.warn(
      "[bridge] Warning: unable to reach cmux socket right now:",
      err instanceof Error ? err.message : String(err)
    );
    console.warn(
      "[bridge] Tip: run bridge inside a cmux terminal, or set cmux Socket Control Mode to allowAll / password."
    );
  }

  let latestTree: CmuxTree | null = null;
  let latestNotifications: CmuxNotification[] = [];
  let latestTreeHash = "";

  const activePeers = new Set<WebSocket>();
  const subscriptions = new Map<WebSocket, Subscription>();

  const checkAuth = (req: http.IncomingMessage): boolean => {
    if (!authToken) return true;
    const authHeader = req.headers.authorization;
    if (authHeader === `Bearer ${authToken}`) return true;
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      return url.searchParams.get("token") === authToken;
    } catch {
      return false;
    }
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          bridgeVersion: BRIDGE_VERSION,
          cmuxVersion,
          clients: wss.clients.size,
        })
      );
      return;
    }

    if (!checkAuth(req)) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Unauthorized" }));
      return;
    }

    if (url.pathname === "/api/tree") {
      try {
        const [tree, notifications] = await Promise.all([
          cmux.getTree(),
          cmux.listNotifications(),
        ]);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, data: tree, notifications }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }
    if (!checkAuth(req)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  const refreshTree = async (forceBroadcast = false): Promise<void> => {
    if (activePeers.size === 0 && !forceBroadcast) return;
    try {
      const [tree, notifications] = await Promise.all([
        cmux.getTree(),
        cmux.listNotifications(),
      ]);
      const serialized = JSON.stringify({ tree, notifications });
      const hash = hashText(serialized);
      latestTree = tree;
      latestNotifications = notifications;

      if (forceBroadcast || hash !== latestTreeHash) {
        latestTreeHash = hash;
        const msg: ServerMessage = {
          type: "tree",
          data: tree,
          notifications,
          updatedAt: Date.now(),
        };
        for (const client of activePeers) {
          sendJson(client, msg);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[bridge] refreshTree failed:", msg);
    }
  };

  const pushScreenForClient = async (ws: WebSocket, sub: Subscription, force = false) => {
    try {
      const rawContent = await cmux.readScreen({
        workspaceId: sub.workspaceId,
        surfaceId: sub.surfaceId,
        lines: sub.lines,
      });
      const content = normalizeScreenText(rawContent);
      const hash = hashText(content);
      if (force || hash !== sub.lastHash) {
        sub.lastHash = hash;
        sendJson(ws, {
          type: "screen",
          workspaceId: sub.workspaceId,
          surfaceId: sub.surfaceId,
          content,
          lineCount: content === "" ? 0 : content.split("\n").length,
          hash,
          updatedAt: Date.now(),
        });
      }
    } catch (err) {
      if (force) {
        sendJson(ws, {
          type: "error",
          message: `read-screen failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  };

  const attachPeer = async (ws: WebSocket, sendInitialSnapshot: boolean) => {
    activePeers.add(ws);

    const sendHello = () => {
      sendJson(ws, {
        type: "hello",
        bridgeVersion: BRIDGE_VERSION,
        cmuxVersion,
        hostName: os.hostname(),
        serverTime: Date.now(),
      });
    };

    if (sendInitialSnapshot) {
      sendHello();
      if (latestTree) {
        sendJson(ws, {
          type: "tree",
          data: latestTree,
          notifications: latestNotifications,
          updatedAt: Date.now(),
        });
      } else {
        await refreshTree(true);
      }
    }

    ws.on("message", async (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString("utf8")) as ClientMessage;
      } catch {
        sendJson(ws, { type: "error", message: "Invalid JSON payload" });
        return;
      }

      const replyAck = (requestId: string | undefined, ok: boolean, error?: string) => {
        if (!requestId) return;
        sendJson(ws, { type: "ack", requestId, ok, error });
      };

      try {
        switch (msg.type) {
          case "ping":
            sendJson(ws, { type: "pong", serverTime: Date.now() });
            break;

          case "tree.refresh":
            sendHello();
            await refreshTree(true);
            replyAck(msg.requestId, true);
            break;

          case "surface.subscribe": {
            const sub: Subscription = {
              workspaceId: msg.workspaceId,
              surfaceId: msg.surfaceId,
              lines: msg.lines ?? 300,
              lastHash: "",
            };
            subscriptions.set(ws, sub);
            await pushScreenForClient(ws, sub, true);
            break;
          }

          case "surface.unsubscribe":
            subscriptions.delete(ws);
            break;

          case "input.paste": {
            await cmux.pasteText({
              workspaceId: msg.workspaceId,
              surfaceId: msg.surfaceId,
              text: msg.text,
              submit: msg.submit ?? true,
              force: msg.force ?? false,
            });
            replyAck(msg.requestId, true);
            const sub = subscriptions.get(ws);
            if (sub && sub.surfaceId === msg.surfaceId) {
              setTimeout(() => void pushScreenForClient(ws, sub, true), 120);
            }
            break;
          }

          case "input.key": {
            await cmux.sendKey({
              workspaceId: msg.workspaceId,
              surfaceId: msg.surfaceId,
              key: msg.key,
              force: msg.force ?? false,
            });
            replyAck(msg.requestId, true);
            const sub = subscriptions.get(ws);
            if (sub && sub.surfaceId === msg.surfaceId) {
              setTimeout(() => void pushScreenForClient(ws, sub, true), 100);
            }
            break;
          }

          case "workspace.select":
            await cmux.selectWorkspace(msg.workspaceId);
            replyAck(msg.requestId, true);
            await refreshTree(true);
            break;

          case "surface.focus":
            await cmux.focusSurface(msg.workspaceId, msg.surfaceId);
            replyAck(msg.requestId, true);
            await refreshTree(true);
            break;

          case "workspace.create":
            await cmux.createWorkspace({ name: msg.name, cwd: msg.cwd });
            replyAck(msg.requestId, true);
            await refreshTree(true);
            break;
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if ("requestId" in msg && msg.requestId) {
          replyAck(msg.requestId, false, errMsg);
        } else {
          sendJson(ws, { type: "error", message: errMsg });
        }
      }
    });

    ws.on("close", () => {
      activePeers.delete(ws);
      subscriptions.delete(ws);
    });
  };

  wss.on("connection", (ws) => {
    void attachPeer(ws, true);
  });

  // Optional outbound Relay client mode (works over pure 443 WSS, no SSH needed)
  let relaySocket: WebSocket | null = null;
  let relayReconnectTimer: NodeJS.Timeout | null = null;
  let stopping = false;

  const relayBaseUrl = process.env.CMUX_RELAY_URL?.trim();
  if (relayBaseUrl) {
    const relayKey = process.env.CMUX_RELAY_KEY?.trim() || "";
    const relayRoom = process.env.CMUX_RELAY_ROOM?.trim() || loadOrCreateConfigValue("room", 6);
    const relayToken = authToken || loadOrCreateConfigValue("token", 16);

    const buildRelayUrl = (role: "host" | "client") => {
      const u = new URL(relayBaseUrl);
      u.searchParams.set("role", role);
      u.searchParams.set("room", relayRoom);
      u.searchParams.set("token", relayToken);
      if (relayKey) u.searchParams.set("key", relayKey);
      return u.toString();
    };

    const connectRelay = () => {
      if (stopping) return;
      const ws = new WebSocket(buildRelayUrl("host"));
      relaySocket = ws;

      ws.on("open", () => {
        console.log(`[bridge] Connected to relay room=${relayRoom}`);
        void attachPeer(ws, false);
      });

      ws.on("close", (code, reason) => {
        if (relaySocket === ws) relaySocket = null;
        if (!stopping) {
          console.warn(
            `[bridge] Relay disconnected (code=${code} ${reason.toString()}), reconnecting in 3s...`
          );
          relayReconnectTimer = setTimeout(connectRelay, 3000);
        }
      });

      ws.on("error", (err) => {
        console.warn("[bridge] Relay error:", err.message);
      });
    };

    connectRelay();
    console.log(`   Relay Client URL (paste in iPhone App):`);
    console.log(`   ${buildRelayUrl("client")}`);
  }

  // Poll tree periodically
  const treeTimer = setInterval(() => {
    void refreshTree(false);
  }, TREE_POLL_MS);

  // Poll subscribed surfaces (deduplicated per workspaceId:surfaceId)
  let screenPollInFlight = false;
  const screenTimer = setInterval(async () => {
    if (screenPollInFlight || subscriptions.size === 0) return;
    screenPollInFlight = true;
    try {
      const grouped = new Map<
        string,
        { workspaceId: string; surfaceId: string; lines: number; clients: Array<{ ws: WebSocket; sub: Subscription }> }
      >();

      for (const [ws, sub] of subscriptions.entries()) {
        if (ws.readyState !== WebSocket.OPEN) continue;
        const key = `${sub.workspaceId}:${sub.surfaceId}`;
        const entry = grouped.get(key);
        if (entry) {
          entry.lines = Math.max(entry.lines, sub.lines);
          entry.clients.push({ ws, sub });
        } else {
          grouped.set(key, {
            workspaceId: sub.workspaceId,
            surfaceId: sub.surfaceId,
            lines: sub.lines,
            clients: [{ ws, sub }],
          });
        }
      }

      await Promise.all(
        Array.from(grouped.values()).map(async (group) => {
          try {
            const rawContent = await cmux.readScreen({
              workspaceId: group.workspaceId,
              surfaceId: group.surfaceId,
              lines: group.lines,
            });
            const content = normalizeScreenText(rawContent);
            const hash = hashText(content);
            const lineCount = content === "" ? 0 : content.split("\n").length;
            const now = Date.now();
            for (const { ws, sub } of group.clients) {
              if (hash !== sub.lastHash) {
                sub.lastHash = hash;
                sendJson(ws, {
                  type: "screen",
                  workspaceId: group.workspaceId,
                  surfaceId: group.surfaceId,
                  content,
                  lineCount,
                  hash,
                  updatedAt: now,
                });
              }
            }
          } catch {
            // Surface may have been closed; tree refresh will update client
          }
        })
      );
    } finally {
      screenPollInFlight = false;
    }
  }, SCREEN_POLL_MS);

  // Subscribe to cmux realtime event stream
  const stopEvents = cmux.subscribeEvents((event) => {
    const msg: ServerMessage = { type: "event", payload: event, receivedAt: Date.now() };
    for (const client of activePeers) {
      sendJson(client, msg);
    }
    void refreshTree(false);
  });

  server.listen(PORT, HOST, () => {
    const ips = listLocalAddresses();
    console.log(`\n🚀 cmux-mobile-bridge v${BRIDGE_VERSION} listening on ws://${HOST}:${PORT}/ws`);
    if (ips.length > 0) {
      console.log("   Reachable IPv4 addresses:");
      for (const ip of ips) {
        console.log(`   - ws://${ip}:${PORT}/ws`);
      }
    }
    if (authToken) {
      console.log(`   Auth Token: ${authToken}`);
    } else {
      console.log("   Auth: DISABLED (CMUX_BRIDGE_NO_AUTH=1)");
    }
    console.log("");
  });

  const shutdown = () => {
    stopping = true;
    clearInterval(treeTimer);
    clearInterval(screenTimer);
    if (relayReconnectTimer) clearTimeout(relayReconnectTimer);
    relaySocket?.close();
    stopEvents();
    wss.close();
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main();
