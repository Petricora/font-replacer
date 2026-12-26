// SPDX-License-Identifier: GPL-3.0-or-later
// Starts headless Firefox with a throwaway profile and drives it over WebDriver
// BiDi, which Firefox speaks natively, so no extra driver is needed.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const INSTALL_PATHS = [
  "C:/Program Files/Mozilla Firefox/firefox.exe",
  "/Applications/Firefox.app/Contents/MacOS/firefox",
  "/usr/bin/firefox",
];
const COMMAND_TIMEOUT_MS = 15_000;

function firefoxPath(): string {
  const path = process.env.FIREFOX ?? INSTALL_PATHS.find((candidate) => existsSync(candidate));
  if (!path) throw new Error("Firefox not found. Set FIREFOX to the path of the firefox executable.");
  return path;
}

export interface Firefox {
  /** Sends a WebDriver BiDi command and returns its result. */
  send(method: string, params: object): Promise<any>;
  /** Evaluates a JavaScript expression in a tab and returns its JSON value. */
  evaluate(context: string, expression: string): Promise<any>;
  close(): Promise<void>;
}

export async function startFirefox(prefs: Record<string, string | number | boolean>): Promise<Firefox> {
  const profile = mkdtempSync(join(tmpdir(), "font-replacer-test-"));
  writeFileSync(
    join(profile, "user.js"),
    Object.entries(prefs)
      .map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`)
      .join(""),
  );
  const child = spawn(
    firefoxPath(),
    ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", "0"],
    {
      stdio: ["ignore", "ignore", "pipe"],
      // Lets tests open extension pages, which WebDriver normally refuses.
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
    },
  );
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));

  const removeProfile = () => rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  try {
    const address = await new Promise<string>((resolve, reject) => {
      let log = "";
      const timer = setTimeout(() => reject(new Error(`Firefox didn't start:\n${log}`)), 30_000);
      child.once("error", reject);
      child.once("exit", () => reject(new Error(`Firefox exited:\n${log}`)));
      child.stderr.on("data", (chunk) => {
        log += chunk;
        const match = /WebDriver BiDi listening on (ws:\S+)/.exec(log);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]!);
        }
      });
    });

    const socket = new WebSocket(`${address}/session`);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error("Couldn't connect to Firefox"));
    });

    let nextId = 0;
    const pending = new Map<number, (message: any) => void>();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    };

    const send = (method: string, params: object) =>
      new Promise<any>((resolve, reject) => {
        const id = ++nextId;
        const timer = setTimeout(() => reject(new Error(`${method} timed out`)), COMMAND_TIMEOUT_MS);
        pending.set(id, (message) => {
          clearTimeout(timer);
          if (message.type === "success") resolve(message.result);
          else reject(new Error(`${method}: ${message.error}: ${message.message}`));
        });
        socket.send(JSON.stringify({ id, method, params }));
      });

    await send("session.new", { capabilities: {} });

    return {
      send,
      async evaluate(context, expression) {
        const { result, exceptionDetails } = await send("script.evaluate", {
          expression: `(async () => JSON.stringify(await (${expression})))()`,
          target: { context },
          awaitPromise: true,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.text);
        return result.value === undefined ? undefined : JSON.parse(result.value);
      },
      async close() {
        await send("browser.close", {}).catch(() => child.kill());
        await exited;
        removeProfile();
      },
    };
  } catch (error) {
    if (child.exitCode === null && child.kill()) await exited;
    removeProfile();
    throw error;
  }
}
