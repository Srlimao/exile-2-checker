import { promises as fs, watchFile, unwatchFile } from "fs";
import path from "path";
import { app } from "electron";
import type { Logger } from "../RemoteLogger";

export interface ZoneInfo {
  zone: string;
  isHideout: boolean;
  isTown: boolean;
}

const ZONE_REGEX = /Generating level \d+ area "(?<zone>[^"]+)"/;
const TAIL_BYTES = 128 * 1024;
const WATCH_INTERVAL_MS = 450;

const POSSIBLE_PATHS: string[] =
  process.platform === "win32"
    ? [
        "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
        "C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt",
        "D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
        "E:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
      ]
    : process.platform === "linux"
      ? [
          path.join(
            app.getPath("home"),
            ".wine/drive_c/Program Files (x86)/Grinding Gear Games/Path of Exile 2/logs/Client.txt",
          ),
          path.join(
            app.getPath("home"),
            ".local/share/Steam/steamapps/common/Path of Exile 2/logs/Client.txt",
          ),
        ]
      : process.platform === "darwin"
        ? [
            path.join(
              app.getPath("home"),
              "Library/Caches/com.GGG.PathOfExile/Logs/Client.txt",
            ),
          ]
        : [];

export function parseZoneFromLine(line: string): ZoneInfo | null {
  const match = line.match(ZONE_REGEX);
  const zone = match?.groups?.zone;
  if (!zone) return null;

  const lower = zone.toLowerCase();
  const isHideout = lower.includes("hideout");
  const isTown =
    !isHideout &&
    (lower.includes("town") ||
      lower.includes("endgamehub") ||
      lower.includes("refuge"));

  return { zone, isHideout, isTown };
}

export class HideoutWatcher {
  private wantedPath: string | null | undefined = undefined;
  private state: {
    path: string;
    file: fs.FileHandle;
    offset: number;
    isReading: boolean;
    readBuff: Buffer;
    partial: string;
  } | null = null;

  private watchListener = () => {
    this.handleFileChange();
  };

  constructor(
    private logger: Logger,
    private onZoneChange: (info: ZoneInfo) => void,
  ) {}

  get activePath() {
    return this.state?.path ?? null;
  }

  async start(configuredPath: string | null) {
    const normalized = configuredPath?.trim() || "";
    if (this.wantedPath === normalized && this.state) {
      return;
    }
    this.wantedPath = normalized;
    await this.stopInternal();

    const resolvedPath = await this.resolveLogPath(normalized);
    if (!resolvedPath) {
      this.logger.write(
        "warn [HideoutWatcher] No readable PoE2 Client.txt found.",
      );
      return;
    }

    try {
      const file = await fs.open(resolvedPath, "r");
      const stats = await file.stat();
      const tailStart = Math.max(0, stats.size - TAIL_BYTES);
      const tailLen = stats.size - tailStart;
      let lastZone: ZoneInfo | null = null;

      if (tailLen > 0) {
        const tailBuff = Buffer.allocUnsafe(tailLen);
        const { bytesRead } = await file.read(tailBuff, 0, tailLen, tailStart);
        const lines = tailBuff.toString("utf8", 0, bytesRead).split("\n");
        for (let i = lines.length - 1; i >= 0; i--) {
          const parsed = parseZoneFromLine(lines[i]);
          if (parsed) {
            lastZone = parsed;
            break;
          }
        }
      }

      this.state = {
        path: resolvedPath,
        file,
        offset: stats.size,
        isReading: false,
        readBuff: Buffer.allocUnsafe(64 * 1024),
        partial: "",
      };

      watchFile(resolvedPath, { interval: WATCH_INTERVAL_MS }, this.watchListener);
      this.logger.write(`info [HideoutWatcher] Watching ${resolvedPath}`);

      if (lastZone) {
        this.onZoneChange(lastZone);
      }
    } catch {
      this.logger.write(
        `error [HideoutWatcher] Failed to open ${resolvedPath}`,
      );
    }
  }

  async stop() {
    this.wantedPath = undefined;
    await this.stopInternal();
  }

  private async stopInternal() {
    if (!this.state) return;
    const prev = this.state;
    this.state = null;
    unwatchFile(prev.path, this.watchListener);
    try {
      await prev.file.close();
    } catch {}
  }

  private async resolveLogPath(configuredPath: string): Promise<string | null> {
    if (configuredPath.length > 0) {
      try {
        await fs.access(configuredPath);
        return configuredPath;
      } catch {
        this.logger.write(
          `warn [HideoutWatcher] Configured Client.txt unreadable: ${configuredPath}`,
        );
      }
    }

    let bestPath: string | null = null;
    let bestMtime = -1;
    for (const candidate of POSSIBLE_PATHS) {
      try {
        const stats = await fs.stat(candidate);
        if (stats.mtimeMs > bestMtime) {
          bestMtime = stats.mtimeMs;
          bestPath = candidate;
        }
      } catch {}
    }
    return bestPath;
  }

  private handleFileChange() {
    if (this.state && !this.state.isReading) {
      this.state.isReading = true;
      void this.readToEOF();
    }
  }

  private async readToEOF() {
    const state = this.state;
    if (!state) return;

    try {
      const stats = await state.file.stat();
      if (stats.size < state.offset) {
        state.offset = 0;
        state.partial = "";
      }

      const { bytesRead } = await state.file.read(
        state.readBuff,
        0,
        state.readBuff.length,
        state.offset,
      );

      if (bytesRead > 0) {
        state.offset += bytesRead;
        const text = state.partial + state.readBuff.toString("utf8", 0, bytesRead);
        const lines = text.split("\n");
        state.partial = lines.pop() ?? "";
        for (const rawLine of lines) {
          const parsed = parseZoneFromLine(rawLine);
          if (parsed) {
            this.onZoneChange(parsed);
          }
        }
        if (this.state === state) {
          void this.readToEOF();
          return;
        }
      }
    } catch {
      // Ignore transient read errors while the game writes to Client.txt
    }

    if (this.state === state) {
      state.isReading = false;
    }
  }
}
