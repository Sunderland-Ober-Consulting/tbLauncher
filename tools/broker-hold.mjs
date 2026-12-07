// broker-hold.mjs --- the tbbroker service of the job files under jobs/ (Lanes, spec/job-file.md section 6b): makes
// sure the machine's tbbroker answers, and holds on for as long as its standard input stays open.
//
//   node tools/broker-hold.mjs
//
// The broker hands out the private desktops every IDE and compiler of the checks runs on. Many tools start it when
// none answers (the docs repo's tools, tblaunch, the Linux half's tests), each with `tbbroker start`, which starts it
// out of the caller's job when the job allows that. Drover's jobs do not, so a broker started from inside one would
// be ended with that job while other sessions hold leases on it. Hence a service, started by Warden outside every
// job: the holder connects through the docs repo's client, which starts a broker when none answers, prints one JSON
// line {"broker": "ready", "pipe", "brokerPid"} (the job file's `ready`), and leaves when its standard input ends.
// A broker it found stays its starter's; one it started lives in the service's job and ends with the service
// (Warden's rule for a server that something else may start too).
//
// Exit codes: 0 left at the end of standard input, 1 the broker could not be reached or went away.

import { connectBroker } from "../../../scripts/lib/tb-broker.mjs";

let broker;
try {
  broker = await connectBroker({ client: "launcher-re broker service" });
} catch (e) {
  console.error(`broker-hold: the broker could not be reached: ${e.message}`);
  process.exit(1);
}
broker.onLost = (e) => {
  console.error(`broker-hold: the broker went away: ${e.message}`);
  process.exit(1);
};
console.log(JSON.stringify({ broker: "ready", pipe: broker.pipe, brokerPid: broker.brokerPid }));
process.stdin.on("data", () => {});
process.stdin.on("end", () => {
  broker.close();
  process.exit(0);
});
process.stdin.resume();
