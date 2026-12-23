// A --stub wrapper whose root port opens late, for stub-wrapper-check.mjs (contract 56: a refused connect is tried
// again). It starts the real stub, reads its 42 handshake bytes (the root port, then the key), and writes a handshake
// of its own to standard output: the same key, and a port of its own on which nothing listens yet. After <delay> ms it
// listens there and passes every connection on to the stub's root port. The other channels' ports are the compiler's
// own, told inside the protocol, and are not touched. It ends when the stub ends, with its exit code.
//
//   node phase2/late-port-stub.mjs <delay ms | never | die> <stub exe>
//
//   never   it never listens: every connect to the root port is refused
//   die     it writes the handshake, ends the stub and ends itself: the program that was started is gone
import { spawn } from "node:child_process";
import net from "node:net";

const [mode, stub] = process.argv.slice(2);
if (!mode || !stub) {
  console.error("usage: late-port-stub.mjs <delay ms | never | die> <stub exe>");
  process.exit(2);
}

// a port of this machine's dynamic range that is free now: listened on, read, and closed again
const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const child = spawn(stub, ["--compiler=0"], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
child.on("exit", (code) => process.exit(code ?? 1));

let got = Buffer.alloc(0);
let sent = false;
child.stdout.on("data", async (d) => {
  if (sent) return; // the stub's banner: left unread by tblaunch too
  got = Buffer.concat([got, d]);
  if (got.length < 42) return;
  sent = true;
  const rootPort = got.readUInt32LE(0);
  const own = await freePort();
  const head = Buffer.from(got.subarray(0, 42));
  head.writeUInt32LE(own, 0);
  process.stdout.write(head);
  if (mode === "die") {
    child.removeAllListeners("exit");
    child.kill();
    process.exit(0);
  }
  if (mode === "never") return;
  setTimeout(() => {
    net
      .createServer((c) => {
        const up = net.connect(rootPort, "127.0.0.1");
        c.pipe(up);
        up.pipe(c);
        c.on("error", () => up.destroy());
        up.on("error", () => c.destroy());
      })
      .listen(own, "127.0.0.1");
  }, Number(mode));
});
