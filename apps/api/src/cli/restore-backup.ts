import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "../config.js";
import { assertGoodCopy } from "../services/storage.js";

function apiIsRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(config.port, "127.0.0.1");
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(1000, () => done(false));
  });
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const input = process.argv[2];
if (!input) stop("Usage: npm run restore -- /path/to/backup.sqlite");
// npm runs this inside apps/api; INIT_CWD is where the person typed the command.
const from = path.resolve(process.env.INIT_CWD ?? process.cwd(), input);
const live = path.resolve(config.dbPath);

if (!fs.existsSync(from)) stop(`No file at ${from}`);
if (from === live) stop("That is the live database, not a backup.");
if (await apiIsRunning()) stop("NXPayment is running. Stop it first, then restore.");

let payments = 0;
try {
  payments = assertGoodCopy(from);
} catch (err) {
  stop(`This backup cannot be used: ${(err as Error).message}`);
}

fs.mkdirSync(path.dirname(live), { recursive: true });
if (fs.existsSync(live)) {
  const kept = `${live}.before-restore-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const current = new Database(live);
  current.prepare("VACUUM INTO ?").run(kept);
  current.close();
  console.log(`Current data kept at ${kept}`);
}
const next = `${live}.restoring`;
fs.copyFileSync(from, next);
for (const suffix of ["-wal", "-shm"]) fs.rmSync(live + suffix, { force: true });
fs.renameSync(next, live);
console.log(`Restored ${payments} payments from ${from}. Start NXPayment again.`);
