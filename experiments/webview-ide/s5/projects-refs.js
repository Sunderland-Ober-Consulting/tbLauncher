// Stage 6, shoot_docs's setups on the runner (plan/PLAN-webview-ide.md section 28): the projects-refs setup, the
// "Projects and files" project with two references changed (Microsoft Scripting Runtime's symbol overridden as SR, a
// type library that is not on the machine), whose load makes the IDE open Project Settings by itself; Project >
// References, the Enabled Libraries list (References_Detail), dark and then light, as scripts/shoot_docs.mjs takes it,
// on the project that `s5/stage-sample.mjs --setup projects-refs` stages:
//   tblaunch ide <work>\project.twinproj --size 1280x880 --settings <app> --no-save --answer-dialogs --exit-after 300
//         --script <this file> --out <dir> --read <the docs repo's docs folder>
// Exit 0 when every picture equals its docs file, else the count that differ. s5/node-tb.mjs --project runs it
// against the shipped IDE.
const lib = await tb.require('shoot-lib.js');
const docs = tb.readDirs[0];
if (!docs) throw new Error('give the docs folder with --read');
const t0 = Date.now();
const { settled, differed } = await lib.prepareSample();
// shoot_docs's prepareProjectsRefs: Project Settings, which the IDE opens by itself a second or so after it loads a
// project with a reference it cannot load, closed with Cancel, so that the shots start with nothing open
const auto = await lib.waitModal('Project Settings', { timeout: 15000 });
if (auto) {
  await lib.dialogStill({ ms: 500 });
  await lib.closeModal('Cancel');
}
await tb.log(`prepared at ${Date.now() - t0} ms; settled ${JSON.stringify(settled)}; Project Settings opened by itself: ${!!auto}; page defaults: ${differed.length ? differed.join('; ') : 'all as default'}`);

// the last row of the library list that is showing: where a picture of the list can end
const lastReferenceBottom = () =>
  tb.evaluate(`(() => {
  const list = [...document.querySelectorAll(".referencesListNewOuter")].find((e) => e.getBoundingClientRect().width > 0);
  return Math.max(...[...list.querySelectorAll(".referencesListColVersion")].map((e) => e.getBoundingClientRect().bottom));
})()`);

const shot = {
  out: 'IDE/Projects/Images/References_Detail.png',
  take: (want) =>
    lib.inDialog({ command: lib.LIBRARY_REFERENCES, title: 'Project Settings', close: 'Cancel', still: 500 }, async () => {
      // under load the compiler's answer that fills the symbol column can come after 500 ms of quiet (plan 27)
      if (!(await tb.poll(lib.referencesAnswered, { timeout: 20000, interval: 100 }))) throw new Error('the library list was not filled in 20 s after the dialog opened');
      await lib.dialogStill({ ms: 500 });
      await lib.nameUserAsUser();
      const ok = await tb.poll(
        () =>
          tb.evaluate(`(() => {
  const t = [...document.querySelectorAll(".referencesListRow")].filter((r) => r.getBoundingClientRect().height).map((r) => r.innerText);
  return t.some((x) => x.includes("unable to load this reference")) && t.some((x) => /Scripting[\\s\\S]*SR/.test(x));
})()`),
        { timeout: 10000, interval: 200 },
      );
      if (!ok) throw new Error('the Enabled Libraries list shows no error row or no SR');
      // a movable row shows its two priority arrows only under the pointer: the pointer rests on Microsoft Scripting
      // Runtime's name
      const row = await tb.evaluate(`(() => {
  const r = [...document.querySelectorAll(".referencesListRow")].find((x) => x.getBoundingClientRect().height && x.innerText.includes("Microsoft Scripting Runtime"));
  const n = r && r.querySelector(".referencesListColName");
  const b = n && n.getBoundingClientRect();
  return b ? { x: b.x + 40, y: b.y + b.height / 2 } : null;
})()`);
      if (!row) throw new Error('the list has no Microsoft Scripting Runtime row');
      await tb.evaluate('document.activeElement?.blur?.()');
      await lib.mouseMove(row.x, row.y);
      const arrows = await tb.poll(
        () => tb.evaluate(`[...document.querySelectorAll(".referencesListRow:hover .pinkArrowUp")].some((a) => getComputedStyle(a).visibility === "visible")`),
        { timeout: 3000, interval: 50 },
      );
      if (!arrows) throw new Error('the row under the pointer shows no priority arrows');
      await lib.frames();
      const [m] = await lib.modals();
      const area = { ...m, height: (await lastReferenceBottom()) + 12 - m.y };
      return lib.capture(lib.snapOut(area), { want });
    }),
};

const shots = [shot];
const differ = await lib.shootAll(shots, docs);
await tb.log(`${shots.length * 2 - differ} of ${shots.length * 2} pictures byte-identical to the docs files, in ${Date.now() - t0} ms`);
await tb.exit(differ);
