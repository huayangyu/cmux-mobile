import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { promisify } from "node:util";
import type { CmuxNotification, CmuxTree } from "./types.js";

const execFileAsync = promisify(execFile);

const DEFAULT_CMUX_BIN =
  process.env.CMUX_BIN || "/Applications/cmux.app/Contents/Resources/bin/cmux";

export class CmuxClient {
  private readonly binPath: string;
  private readonly socketPassword?: string;

  constructor(options?: { binPath?: string; socketPassword?: string }) {
    this.binPath = options?.binPath || DEFAULT_CMUX_BIN;
    this.socketPassword = options?.socketPassword || process.env.CMUX_SOCKET_PASSWORD;
  }

  private buildArgs(args: string[]): string[] {
    if (this.socketPassword) {
      return ["--password", this.socketPassword, ...args];
    }
    return args;
  }

  private async run(args: string[], timeoutMs = 8000): Promise<string> {
    const { stdout } = await execFileAsync(this.binPath, this.buildArgs(args), {
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
      env: process.env,
    });
    return stdout;
  }

  private runWithStdin(args: string[], stdinText: string, timeoutMs = 8000): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(this.binPath, this.buildArgs(args), {
        stdio: ["pipe", "pipe", "pipe"],
        env: process.env,
      });

      let stdout = "";
      let stderr = "";
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill("SIGKILL");
          reject(new Error(`cmux command timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
      child.on("close", (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (code === 0) {
            resolve(stdout);
          } else {
            reject(new Error(stderr.trim() || `cmux exited with code ${code}`));
          }
        }
      });

      child.stdin.write(stdinText, "utf8");
      child.stdin.end();
    });
  }

  async version(): Promise<string> {
    const out = await this.run(["version"]);
    return out.trim();
  }

  async ping(): Promise<boolean> {
    const out = await this.run(["ping"]);
    return out.trim() === "PONG";
  }

  async getTree(): Promise<CmuxTree> {
    const out = await this.run(["tree", "--all", "--json", "--id-format", "both"]);
    return JSON.parse(out) as CmuxTree;
  }

  async listNotifications(): Promise<CmuxNotification[]> {
    try {
      const out = await this.run(["list-notifications", "--json"]);
      const parsed = JSON.parse(out);
      return Array.isArray(parsed) ? (parsed as CmuxNotification[]) : [];
    } catch {
      return [];
    }
  }

  async readScreen(params: {
    workspaceId: string;
    surfaceId: string;
    lines?: number;
  }): Promise<string> {
    const lines = Math.max(20, Math.min(params.lines ?? 300, 2000));
    return this.run([
      "read-screen",
      "--workspace",
      params.workspaceId,
      "--surface",
      params.surfaceId,
      "--scrollback",
      "--lines",
      String(lines),
    ]);
  }

  async pasteText(params: {
    workspaceId: string;
    surfaceId: string;
    text: string;
    submit?: boolean;
    force?: boolean;
  }): Promise<void> {
    const args = [
      "paste",
      "--workspace",
      params.workspaceId,
      "--surface",
      params.surfaceId,
    ];
    if (params.submit) {
      args.push("--submit");
    }
    if (params.force) {
      args.push("--force");
    }
    args.push("-");
    await this.runWithStdin(args, params.text);
  }

  async sendKey(params: {
    workspaceId: string;
    surfaceId: string;
    key: string;
    force?: boolean;
  }): Promise<void> {
    const args = [
      "send-key",
      "--workspace",
      params.workspaceId,
      "--surface",
      params.surfaceId,
    ];
    if (params.force) {
      args.push("--force");
    }
    args.push("--", params.key);
    await this.run(args);
  }

  async selectWorkspace(workspaceId: string): Promise<void> {
    await this.run(["select-workspace", "--workspace", workspaceId]);
  }

  async focusSurface(workspaceId: string, surfaceId: string): Promise<void> {
    await this.run(["focus-panel", "--workspace", workspaceId, "--panel", surfaceId]);
  }

  async createWorkspace(params?: { name?: string; cwd?: string }): Promise<void> {
    const args = ["new-workspace"];
    if (params?.name) {
      args.push("--name", params.name);
    }
    if (params?.cwd) {
      args.push("--cwd", params.cwd);
    }
    await this.run(args);
  }

  subscribeEvents(onEvent: (event: unknown) => void, onError?: (err: string) => void): () => void {
    let child: ChildProcessWithoutNullStreams | null = null;
    let stopped = false;

    const start = () => {
      if (stopped) return;
      child = spawn(this.binPath, this.buildArgs(["events", "--reconnect"]), {
        stdio: ["pipe", "pipe", "pipe"],
        env: process.env,
      });

      let buffer = "";
      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          try {
            onEvent(JSON.parse(line));
          } catch {
            onEvent({ raw: line });
          }
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        const msg = chunk.toString("utf8").trim();
        if (msg && onError) {
          onError(msg);
        }
      });

      child.on("close", () => {
        if (!stopped) {
          setTimeout(start, 2000);
        }
      });
    };

    start();

    return () => {
      stopped = true;
      child?.kill("SIGTERM");
    };
  }
}
