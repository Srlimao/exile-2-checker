import { clipboard as electronClipboard, screen } from "electron";
import { uIOhook, UiohookKey } from "uiohook-napi";
import { isPoeItem, type HostClipboard } from "./HostClipboard";
import { HideoutWatcher, type ZoneInfo } from "./HideoutWatcher";
import type { HostConfig } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import type { GameWindow } from "../windowing/GameWindow";
import type { ServerEvents } from "../server";

const TICK_INTERVAL_MS = 50;
const CURSOR_MOVE_EMIT_MS = 50;
const SYNTHETIC_GUARD_MS = 50;
const PROBE_POLL_LIMIT_MS = 180;
const MOVE_RESET_PX = 3;
const KEY_IDLE_MS = 1000;
const HOLD_CHORD_GUARD_MS = 35;

const CTRL_CODES = new Set<number>([UiohookKey.Ctrl, UiohookKey.CtrlRight]);
const SHIFT_CODES = new Set<number>([UiohookKey.Shift, UiohookKey.ShiftRight]);
const ALT_CODES = new Set<number>([UiohookKey.Alt, UiohookKey.AltRight]);

export class TriageScanner {
  private active = false;
  private holdKey: string | null = "Alt";
  private holdKeyCodes = new Set<number>([
    UiohookKey.Alt,
    UiohookKey.AltRight,
  ]);

  private holdActive = false;
  private holdEpoch = 0;
  private holdDelayTimer?: NodeJS.Timeout;
  private holdSavedClipboard: string | null = null;
  private lastPaused: boolean | null = null;
  private lastPauseReason: "focus-lost" | "overlay-active" | undefined;
  private tickTimer?: NodeJS.Timeout;
  private savedClipboard: string | null = null;

  private probeIntervalMs = 180;
  private settleMs = 100;
  private minMovePx = 14;
  private gamepadAutoPoll = true;
  private gamepadPollMs = 350;
  private autoEnableInHideout = false;
  private autoEnableInTown = false;

  private hideoutWatcher: HideoutWatcher;
  private currentZone: string | null = null;
  private inHideout = false;
  private inTown = false;
  private lastItemText: string | null = null;
  private lastHadItem = false;
  private lastKeyActivityTime = 0;

  private isProbing = false;
  private isSendingSyntheticCopy = false;
  private syntheticTimer?: NodeJS.Timeout;
  private suspendedUntil = 0;
  private probeEpoch = 0;

  private ctrlDown = false;
  private shiftDown = false;
  private altDown = false;
  private mouseButtonsDown = new Set<number>();

  private lastCursor = { x: 0, y: 0 };
  private lastMoveTime = 0;
  private lastMoveEmitTime = 0;
  private lastProbeTime = 0;
  private lastProbedPos: { x: number; y: number } | null = null;

  constructor(
    private logger: Logger,
    private overlay: OverlayWindow,
    private poeWindow: GameWindow,
    private server: ServerEvents,
    private hostClipboard: HostClipboard,
    private sendCopyKeys: (pressedModKeys?: string[]) => void,
  ) {
    this.hideoutWatcher = new HideoutWatcher(logger, (info) => {
      this.handleZoneChange(info);
    });
    this.poeWindow.on("active-change", () => {
      if (
        this.holdActive &&
        (!this.poeWindow.isActive || this.overlay.isInteractable)
      ) {
        this.endHold();
      }
      if (this.active) {
        this.emitStateIfChanged();
      }
    });

    uIOhook.on("mousedown", (e) => {
      this.mouseButtonsDown.add(Number(e.button));
    });
    uIOhook.on("mouseup", (e) => {
      this.mouseButtonsDown.delete(Number(e.button));
    });

    uIOhook.on("keydown", (e) => {
      if (this.isSendingSyntheticCopy) return;
      if (this.holdKeyCodes.has(e.keycode)) {
        if (CTRL_CODES.has(e.keycode)) this.ctrlDown = true;
        else if (SHIFT_CODES.has(e.keycode)) this.shiftDown = true;
        else if (ALT_CODES.has(e.keycode)) this.altDown = true;

        if (!this.holdActive && this.canStartHold(e)) {
          this.startHold();
        }
        return;
      }
      if (this.holdActive) {
        this.endHold();
      }
      if (
        e.keycode === UiohookKey.Escape &&
        this.active &&
        this.poeWindow.isActive &&
        !this.overlay.isInteractable &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey
      ) {
        this.logger.write("info [TriageScanner] Stopped via Escape key");
        this.setActive(false);
        return;
      }
      this.lastKeyActivityTime = Date.now();
      if (CTRL_CODES.has(e.keycode)) this.ctrlDown = true;
      else if (SHIFT_CODES.has(e.keycode)) this.shiftDown = true;
      else if (ALT_CODES.has(e.keycode)) this.altDown = true;
    });
    uIOhook.on("keyup", (e) => {
      if (this.isSendingSyntheticCopy) return;
      if (CTRL_CODES.has(e.keycode)) this.ctrlDown = false;
      else if (SHIFT_CODES.has(e.keycode)) this.shiftDown = false;
      else if (ALT_CODES.has(e.keycode)) this.altDown = false;
      if (this.holdKeyCodes.has(e.keycode) && this.holdActive) {
        this.endHold();
      }
    });

    uIOhook.on("mousemove", (e) => {
      if (!this.isSendingSyntheticCopy) {
        this.ctrlDown = e.ctrlKey;
        this.shiftDown = e.shiftKey;
        this.altDown = e.altKey;
      }
      if (!this.active) return;

      const pos = screen.getCursorScreenPoint();
      const now = Date.now();
      const dist = Math.hypot(
        pos.x - this.lastCursor.x,
        pos.y - this.lastCursor.y,
      );
      if (dist >= MOVE_RESET_PX) {
        this.lastCursor = pos;
        this.lastMoveTime = now;
      }

      if (now - this.lastMoveEmitTime >= CURSOR_MOVE_EMIT_MS) {
        this.lastMoveEmitTime = now;
        this.server.sendEventTo("last-active", {
          name: "MAIN->CLIENT::triage-cursor-move",
          payload: { position: pos },
        });
      }
    });
  }

  get isActive() {
    return this.active;
  }

  private resolveHoldKeyCodes(key: string | null): Set<number> {
    if (!key) return new Set();
    if (key === "Alt") return new Set([UiohookKey.Alt, UiohookKey.AltRight]);
    if (key === "Ctrl") return new Set([UiohookKey.Ctrl, UiohookKey.CtrlRight]);
    if (key === "Shift") {
      return new Set([UiohookKey.Shift, UiohookKey.ShiftRight]);
    }
    const code = (UiohookKey as unknown as Record<string, unknown>)[key];
    return typeof code === "number" ? new Set([code]) : new Set();
  }

  private canStartHold(e: {
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  }): boolean {
    if (!this.holdKey || this.holdKeyCodes.size === 0) return false;
    if (!this.poeWindow.isActive || this.overlay.isInteractable) return false;
    if (Date.now() < this.suspendedUntil) return false;
    if (this.holdKey === "Alt") return !e.ctrlKey && !e.shiftKey;
    if (this.holdKey === "Ctrl") return !e.altKey && !e.shiftKey;
    if (this.holdKey === "Shift") return !e.ctrlKey && !e.altKey;
    return !e.ctrlKey && !e.altKey && !e.shiftKey;
  }

  private startHold() {
    this.holdActive = true;
    this.holdEpoch += 1;
    const myEpoch = this.holdEpoch;
    if (this.holdDelayTimer) clearTimeout(this.holdDelayTimer);
    this.holdDelayTimer = setTimeout(() => {
      this.holdDelayTimer = undefined;
      void this.runHoldProbe(myEpoch);
    }, HOLD_CHORD_GUARD_MS);
  }

  private async runHoldProbe(myHoldEpoch: number) {
    if (!this.holdActive || myHoldEpoch !== this.holdEpoch) return;
    if (!this.poeWindow.isActive || this.overlay.isInteractable) {
      this.endHold();
      return;
    }
    if (this.isProbing || this.hostClipboard.isPolling) return;

    if (!this.active && this.holdSavedClipboard === null) {
      const current = electronClipboard.readText();
      this.holdSavedClipboard = isPoeItem(current) ? null : current;
    }

    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::triage-scan-state",
      payload: {
        active: this.active,
        holdActive: true,
        paused: false,
        inHideout: this.inHideout,
        ...(this.currentZone ? { zone: this.currentZone } : {}),
      },
    });

    const pos = screen.getCursorScreenPoint();
    this.isProbing = true;

    try {
      const readPromise = this.hostClipboard.readItemText({
        pollLimit: PROBE_POLL_LIMIT_MS,
        silent: true,
        skipRestore: true,
        lowPriority: true,
      });

      this.isSendingSyntheticCopy = true;
      if (this.syntheticTimer) clearTimeout(this.syntheticTimer);
      this.syntheticTimer = setTimeout(() => {
        this.isSendingSyntheticCopy = false;
        this.syntheticTimer = undefined;
      }, SYNTHETIC_GUARD_MS);

      this.sendCopyKeys(this.holdKey === "Ctrl" ? ["Ctrl"] : []);

      const clipboardText = await readPromise;
      if (!this.holdActive || myHoldEpoch !== this.holdEpoch) return;

      this.server.sendEventTo("last-active", {
        name: "MAIN->CLIENT::item-text",
        payload: {
          target: "triage-scan",
          clipboard: clipboardText,
          position: pos,
          focusOverlay: false,
          probeSource: "mouse",
        },
      });
    } catch {
      if (!this.holdActive || myHoldEpoch !== this.holdEpoch) return;
      this.server.sendEventTo("last-active", {
        name: "MAIN->CLIENT::triage-probe-empty",
        payload: { position: pos },
      });
    } finally {
      this.isProbing = false;
    }
  }

  private endHold() {
    if (this.holdDelayTimer) {
      clearTimeout(this.holdDelayTimer);
      this.holdDelayTimer = undefined;
    }
    if (!this.holdActive) return;

    this.holdActive = false;
    this.holdEpoch += 1;
    this.probeEpoch += 1;

    if (!this.active && this.holdSavedClipboard !== null) {
      electronClipboard.writeText(this.holdSavedClipboard);
      this.holdSavedClipboard = null;
    }

    const paused = this.active ? this.getPauseState().paused : false;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::triage-scan-state",
      payload: {
        active: this.active,
        holdActive: false,
        paused,
        inHideout: this.inHideout,
        ...(this.currentZone ? { zone: this.currentZone } : {}),
      },
    });
  }

  updateOptions(opts?: HostConfig["triageScan"], clientLogPath?: string | null) {
    if (!opts) return;
    this.holdKey = opts.holdKey ?? null;
    this.holdKeyCodes = this.resolveHoldKeyCodes(this.holdKey);
    if (this.holdActive && this.holdKeyCodes.size === 0) {
      this.endHold();
    }
    this.probeIntervalMs = Math.max(80, opts.probeIntervalMs);
    this.settleMs = Math.max(0, opts.settleMs);
    this.minMovePx = Math.max(4, opts.minMovePx);
    this.gamepadAutoPoll = Boolean(opts.gamepadAutoPoll);
    this.gamepadPollMs = Math.max(150, opts.gamepadPollMs);
    this.autoEnableInHideout = Boolean(opts.autoEnableInHideout);
    this.autoEnableInTown = Boolean(opts.autoEnableInTown);

    if (this.autoEnableInHideout || this.autoEnableInTown) {
      void this.hideoutWatcher.start(clientLogPath ?? null);
    } else {
      void this.hideoutWatcher.stop();
    }
  }

  private handleZoneChange(info: ZoneInfo) {
    this.currentZone = info.zone;
    this.inHideout = info.isHideout;
    this.inTown = info.isTown;
    if (!this.autoEnableInHideout && !this.autoEnableInTown) return;

    const shouldArm =
      (this.autoEnableInHideout && info.isHideout) ||
      (this.autoEnableInTown && info.isTown);
    if (shouldArm) {
      this.setActive(true);
    } else if (this.active) {
      this.setActive(false);
    } else {
      this.emitStateIfChanged(true);
    }
  }

  toggle() {
    this.setActive(!this.active);
  }

  suspendFor(ms: number) {
    this.suspendedUntil = Math.max(this.suspendedUntil, Date.now() + ms);
    this.probeEpoch += 1;
    if (this.holdActive) {
      this.endHold();
    }
  }

  setActive(next: boolean) {
    if (next === this.active) return;
    this.active = next;

    if (next) {
      const current = electronClipboard.readText();
      this.savedClipboard = isPoeItem(current) ? null : current;
      this.lastProbedPos = null;
      this.lastItemText = null;
      this.lastHadItem = false;
      this.lastProbeTime = 0;
      this.lastMoveTime = Date.now();
      this.lastCursor = screen.getCursorScreenPoint();
      this.lastPaused = null;
      this.lastPauseReason = undefined;
      this.emitStateIfChanged(true);
      this.logger.write("info [TriageScanner] Scan mode enabled");

      this.tickTimer = setInterval(() => {
        this.tick();
      }, TICK_INTERVAL_MS);
    } else {
      if (this.tickTimer) {
        clearInterval(this.tickTimer);
        this.tickTimer = undefined;
      }
      if (this.savedClipboard !== null) {
        electronClipboard.writeText(this.savedClipboard);
        this.savedClipboard = null;
      }
      this.lastPaused = false;
      this.lastPauseReason = undefined;
      this.lastItemText = null;
      this.lastHadItem = false;
      this.probeEpoch += 1;
      this.server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::triage-scan-state",
        payload: {
          active: false,
          holdActive: this.holdActive,
          paused: false,
          inHideout: this.inHideout,
          ...(this.currentZone ? { zone: this.currentZone } : {}),
        },
      });
      this.logger.write("info [TriageScanner] Scan mode disabled");
    }
  }

  private getPauseState(): {
    paused: boolean;
    pauseReason?: "focus-lost" | "overlay-active";
  } {
    if (!this.poeWindow.isActive) {
      return { paused: true, pauseReason: "focus-lost" };
    }
    if (this.overlay.isInteractable) {
      return { paused: true, pauseReason: "overlay-active" };
    }
    return { paused: false };
  }

  private emitStateIfChanged(force = false) {
    const { paused, pauseReason } = this.getPauseState();
    if (
      !force &&
      paused === this.lastPaused &&
      pauseReason === this.lastPauseReason
    ) {
      return;
    }
    this.lastPaused = paused;
    this.lastPauseReason = pauseReason;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::triage-scan-state",
      payload: {
        active: this.active,
        holdActive: this.holdActive,
        paused,
        inHideout: this.inHideout,
        ...(this.currentZone ? { zone: this.currentZone } : {}),
        ...(pauseReason ? { pauseReason } : {}),
      },
    });
  }

  private tick() {
    if (!this.active || this.holdActive) return;

    this.emitStateIfChanged();
    if (!this.poeWindow.isActive || this.overlay.isInteractable) return;
    if (this.isProbing || this.hostClipboard.isPolling) return;
    if (
      this.ctrlDown ||
      this.shiftDown ||
      this.altDown ||
      this.mouseButtonsDown.size > 0
    ) {
      return;
    }

    const now = Date.now();
    if (now < this.suspendedUntil) return;

    const pos = screen.getCursorScreenPoint();
    const cursorMoved =
      !this.lastProbedPos ||
      Math.hypot(
        pos.x - this.lastProbedPos.x,
        pos.y - this.lastProbedPos.y,
      ) >= this.minMovePx;

    if (cursorMoved) {
      if (now - this.lastMoveTime < this.settleMs) return;
      if (now - this.lastProbeTime < this.probeIntervalMs) return;
      void this.runProbe(pos, now, "mouse");
    } else if (this.gamepadAutoPoll) {
      if (now - this.lastKeyActivityTime < KEY_IDLE_MS) return;
      if (now - this.lastProbeTime < this.gamepadPollMs) return;
      void this.runProbe(pos, now, "gamepad");
    }
  }

  private async runProbe(
    pos: { x: number; y: number },
    now: number,
    source: "mouse" | "gamepad",
  ) {
    this.isProbing = true;
    this.lastProbeTime = now;
    const epoch = this.probeEpoch;

    try {
      const readPromise = this.hostClipboard.readItemText({
        pollLimit: PROBE_POLL_LIMIT_MS,
        silent: true,
        skipRestore: true,
        lowPriority: true,
      });

      this.isSendingSyntheticCopy = true;
      if (this.syntheticTimer) clearTimeout(this.syntheticTimer);
      this.syntheticTimer = setTimeout(() => {
        this.isSendingSyntheticCopy = false;
        this.syntheticTimer = undefined;
      }, SYNTHETIC_GUARD_MS);

      this.sendCopyKeys();

      const clipboardText = await readPromise;
      if (!this.active || epoch !== this.probeEpoch) return;
      this.lastProbedPos = pos;

      if (source === "gamepad" && clipboardText === this.lastItemText) {
        return;
      }
      this.lastItemText = clipboardText;
      this.lastHadItem = true;

      this.server.sendEventTo("last-active", {
        name: "MAIN->CLIENT::item-text",
        payload: {
          target: "triage-scan",
          clipboard: clipboardText,
          position: pos,
          focusOverlay: false,
          probeSource: source,
        },
      });
    } catch {
      if (!this.active || epoch !== this.probeEpoch) return;
      this.lastProbedPos = pos;
      this.lastItemText = null;
      const shouldEmitEmpty = this.lastHadItem || source === "mouse";
      this.lastHadItem = false;

      if (shouldEmitEmpty) {
        this.server.sendEventTo("last-active", {
          name: "MAIN->CLIENT::triage-probe-empty",
          payload: { position: pos },
        });
      }
    } finally {
      this.isProbing = false;
    }
  }
}
