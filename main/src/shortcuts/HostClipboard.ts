import { clipboard, Clipboard } from "electron";
import type { Logger } from "../RemoteLogger";

const POLL_DELAY = 48;
const POLL_LIMIT = 500;

// PoE must read clipboard within this timeframe,
// after that we restore clipboard.
// If game lagged for some reason, it will read
// wrong content (= restored clipboard, potentially containing password).
const RESTORE_AFTER = 120;

export class HostClipboard {
  private pollPromise?: Promise<string>;
  private activePollTimer?: NodeJS.Timeout;
  private activePollReject?: (err: Error) => void;
  private isLowPriorityPoll = false;
  private elapsed = 0;
  private shouldRestore = false;
  private initialDelay = POLL_DELAY;

  private isRestored = true;

  get isPolling() {
    return this.pollPromise != null;
  }

  constructor(private logger: Logger) {}

  updateOptions(restoreClipboard: boolean) {
    this.shouldRestore = restoreClipboard;
  }

  async readItemText(opts?: {
    pollLimit?: number;
    silent?: boolean;
    skipRestore?: boolean;
    lowPriority?: boolean;
  }): Promise<string> {
    const lowPriority = Boolean(opts?.lowPriority);
    if (this.pollPromise) {
      if (!lowPriority && this.isLowPriorityPoll) {
        if (this.activePollTimer) {
          clearTimeout(this.activePollTimer);
          this.activePollTimer = undefined;
        }
        const rejectPrev = this.activePollReject;
        this.activePollReject = undefined;
        this.isLowPriorityPoll = false;
        this.pollPromise = undefined;
        rejectPrev?.(new Error("Preempted by user action"));
      } else {
        this.elapsed = 0;
        return await this.pollPromise;
      }
    }

    this.elapsed = 0;
    const pollLimit = opts?.pollLimit ?? POLL_LIMIT;
    const silent = Boolean(opts?.silent);
    const shouldRestore = this.shouldRestore && !opts?.skipRestore;

    let textBefore = clipboard.readText();
    if (isPoeItem(textBefore)) {
      textBefore = "";
      if (process.platform !== "linux") {
        clipboard.writeText("");
      } else {
        // workaround KDE's "Prevent empty clipboard" feature
        // see https://github.com/SnosMe/awakened-poe-trade/issues/1790#issuecomment-4062830614 (please don't comment on, add issue in EE2 if discussion is requested)
        clipboard.writeText(`__EE2_FORCE_EMPTY_${Date.now()}`);
      }
    } else if (process.platform === "linux") {
      // workaround bug in Proton 10+ https://github.com/SnosMe/awakened-poe-trade/issues/1846 (please don't comment on, add issue in EE2 if discussion is requested)
      clipboard.writeText(`__EE2_FORCE_EMPTY_${Date.now()}`);
    }

    this.isLowPriorityPoll = lowPriority;
    this.pollPromise = new Promise((resolve, reject) => {
      this.activePollReject = reject;
      const finish = () => {
        if (this.activePollTimer) {
          clearTimeout(this.activePollTimer);
          this.activePollTimer = undefined;
        }
        this.activePollReject = undefined;
        this.isLowPriorityPoll = false;
        this.pollPromise = undefined;
      };
      const poll = () => {
        const textAfter = clipboard.readText();

        if (isPoeItem(textAfter)) {
          if (shouldRestore) {
            clipboard.writeText(textBefore);
          }
          finish();
          resolve(textAfter);
        } else {
          this.elapsed += POLL_DELAY;
          if (this.elapsed < pollLimit) {
            this.activePollTimer = setTimeout(poll, POLL_DELAY);
          } else {
            if (shouldRestore) {
              clipboard.writeText(textBefore);
            }
            finish();

            if (!silent && !isPoeItem(textAfter)) {
              this.logger.write("warn [ClipboardPoller] No item text found.");
            }
            reject(new Error("Reading clipboard timed out"));
          }
        }
      };
      this.activePollTimer = setTimeout(poll, this.initialDelay);
    });

    return await this.pollPromise;
  }

  // when `shouldRestore` is false, this function continues
  // to work as a throttler for callback
  restoreShortly(cb: (clipboard: Clipboard) => void) {
    // Not only do we not overwrite the clipboard, but we don't exec callback.
    // This throttling helps against disconnects from "Too many actions".
    if (!this.isRestored) {
      return;
    }

    this.isRestored = false;
    const saved = clipboard.readText();
    cb(clipboard);
    setTimeout(() => {
      if (this.shouldRestore) {
        clipboard.writeText(saved);
      }
      this.isRestored = true;
    }, RESTORE_AFTER);
  }

  updateDelay(delay: number) {
    this.initialDelay = delay;
  }
}

export function isPoeItem(text: string) {
  return LANGUAGE_DETECTOR.find(
    ({ firstLine, uncutSkillGemLine }) =>
      text.startsWith(firstLine) || text.startsWith(uncutSkillGemLine),
  );
}

const LANGUAGE_DETECTOR = [
  {
    lang: "en",
    firstLine: "Item Class: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ru",
    firstLine: "Класс предмета: ",
    uncutSkillGemLine: "Редкость: ",
  },
  {
    lang: "fr",
    firstLine: "Classe d'objet: ",
    uncutSkillGemLine: "Rareté: ",
  },
  {
    lang: "de",
    firstLine: "Gegenstandsklasse: ",
    uncutSkillGemLine: "Seltenheit: ",
  },
  {
    lang: "pt",
    firstLine: "Classe do Item: ",
    uncutSkillGemLine: "Raridade: ",
  },
  {
    lang: "es",
    firstLine: "Clase de objeto: ",
    uncutSkillGemLine: "Rareza: ",
  },
  {
    lang: "th",
    firstLine: "ชนิดไอเทม: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ko",
    firstLine: "아이템 종류: ",
    uncutSkillGemLine: "아이템 희귀도: ",
  },
  {
    lang: "cmn-Hant",
    firstLine: "物品種類: ",
    uncutSkillGemLine: "稀有度: ",
  },
  {
    lang: "cmn-Hans",
    firstLine: "物品类别: ",
    uncutSkillGemLine: "Rarity: ",
  },
  {
    lang: "ja",
    firstLine: "アイテムクラス: ",
    uncutSkillGemLine: "レアリティ: ",
  },
];
