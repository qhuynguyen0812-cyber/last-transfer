# Last Transfer · A correct coach with the wrong citation

At **00:02:59** a host using either of two verified footpath receipts picks W7. The correct Quay walk leaves zero seconds. The Ridge walk promises six minutes that the passenger does not have. One second later the mistake changes the answer.

**[Read the seven intervals](#when-an-answer-only-check-misses-the-error)** · [Compare three host outputs](comparison.json) · [Reuse the citation check](host.mjs) · [Inspect the CLI results](evidence/checked.json) · [Reproduce locally](#reproduce-in-a-clean-checkout)

**Which coach can I catch if my ferry arrives at Quay at 00:03?** Four genuine Knolo receipts can still produce the wrong answer. One describes a different terminal.

The answer in this fictional timetable is **W9 at 00:13, with three minutes to spare**. Both runs labelled W7 are traps. One misses the walk by one second. The other belongs to yesterday's service and was cancelled. Change the ferry arrival to 00:02:59 and one W7 is catchable.

| Service day | Run | Printed time | Civil time on Dec 19 | Margin after walk | Decision |
|---|---|---|---|---:|---|
| Dec 19 | W7 | 00:09:59 | 00:09:59 | −1 s | Missed |
| Dec 18 | W7 | 24:10:00 | 00:10:00 | 0 s | Cancelled |
| Dec 19 | **W9** | 00:13:00 | **00:13:00** | **+180 s** | **First feasible** |
| Dec 19 | W8 | 00:21:00 | 00:21:00 | +660 s | Later option |

## When an answer-only check misses the error

Run `npm run audit` after installation. The receiver verifies all four receipts, checks the actual excerpts and replays **every possible arrival second** in the half hour. One comparison intentionally applies Ridge's 60 seconds to Quay instead of the required 420 seconds. Both columns use the same departures and cancellations. Read each interval as inclusive.

| Arrival at Quay | Quay walk | Wrong walk | Seconds |
|---|---|---|---:|
| 00:00:00–00:02:59 | W7 | W7 | 180 |
| 00:03:00–00:06:00 | W9 | W7 | 181 |
| 00:06:01–00:08:59 | W8 | W7 | 179 |
| 00:09:00–00:12:00 | W8 | W9 | 181 |
| 00:12:01–00:14:00 | W8 | W8 | 120 |
| 00:14:01–00:20:00 | None | W8 | 360 |
| 00:20:01–00:30:00 | None | None | 600 |

The substitution changes **901 of 1,801** decisions. Checking only the selected departure would miss **900** wrong citations. For 300 seconds the same coach wins. For another 600 both paths return no service. These counts describe one fictional timetable exhaustively. They do not estimate how often real assistants or travellers make mistakes.

### Use the check in another host

The [receiver](run.mjs) checks the CLI output, source text and expected query before trusting a role. The [small adapter](host.mjs) then compares a candidate's list of role and bundle digest pairs to that fixed manifest. A list keeps repeated roles visible. The caller must define which evidence belongs to each role independently of the candidate. Keep the manifest on the trusted side of the evaluation.

```js
import { bindCitations } from './host.mjs';

// checked comes from the receiver after replay, verification and source checks.
const check = bindCitations({
  timetable: checked.timetable.cite.bundleSha256,
  walking: checked.walking.cite.bundleSha256,
  dispatch: checked.dispatch.cite.bundleSha256,
});
const result = check(candidate.claims);
if (!result.ok) throw Error(result.reason + ' ' + (result.role ?? ''));
```

[Three examples](comparison.json) show an accepted list, a genuine but misplaced walking receipt, and a missing cancellation bulletin. The adapter checks exact evidence selection. It cannot verify a receipt on its own, prove a schedule true or guarantee that a model used the cited content. Score the actual answer separately. A new export requires a new trusted manifest because bundle digests can change.

The [comparison](experiment.mjs) is separate from the route planner. The [host tests](test/host.test.mjs) enumerate all 64 assignments of the four bundles to the three required roles and independently check the boundaries above. The original cards, image, pin and receipts are unchanged.

## Reproduce in a clean checkout

Use Node.js 24 and npm. Installation fetches the locked public packages. The rest runs locally over standard input and output. No wallet, model, account or registry login is needed.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run audit
npm run replay
npm run verify -- --arrival 00:02:59
```

- **test** covers 17 cases, including every one of the 1,801 possible arrival seconds, a one-byte image change and a swapped hit identifier.
- **replay** mounts the shipped image in a fresh receiver, repeats all four searches, verifies and cites each saved receipt, compares the decision, then independently rebuilds the image from the four cards and checks both pins.
- **verify** uses the same receiver check without rebuilding. Try `00:06:00`, `00:06:01` and `00:14:01` to see W9, W8 and no remaining departure in the covered window.
- **build** creates a separate image and fresh redacted receipts. Run `npm run build -- ./my-copy` with an unused destination, then `npm run verify -- ./my-copy`. New receipt IDs and timestamps may change. The pack is pinned independently.

## Audit the answer

Read the [computed answer](evidence/answer.json), [verify and cite output](evidence/checked.json) or [image pin](evidence/pin.json) without installing anything. Each row below links the exact source and portable receipt.

| Question for the host | Source | Bundle |
|---|---|---|
| Which departures are in scope? | [Dated timetable](cards/timetable/SKILL.md) | [Schedule](evidence/receipts/timetable.json) |
| How long from pier A to bay B? | [Quay footpath](cards/walking/SKILL.md) | [Walk](evidence/receipts/walking.json) |
| Which dated run was cancelled? | [Dispatch bulletin](cards/dispatch/SKILL.md) | [Exception](evidence/receipts/dispatch.json) |
| Would a valid receipt from Ridge pass? | [Different terminal](cards/other-terminal/SKILL.md) | [Negative control](evidence/receipts/other-terminal.json) |

Try a single receipt directly with the pinned CLI.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/receipts/dispatch.json --pack evidence/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/receipts/dispatch.json --pack evidence/skills.v5
```

```text
sha256     ddb30c5039a5d3a862e68bd553021a63378ad748538adf0ff76ea3d155ccef17
stateRoot  sha256-de5b1a2715e715c26081f189ec7ee2353926287f52ed8c84d3fe7f5ced63b332
```

## What the receiver checks

1. [The publisher](infra.mjs) uses isolated temporary homes and an explicit card directory. Knolo Box exports only the skills image. A receiver mounts the image and policy via `knolo mount add` as `box:reader`.
2. [The receiver](run.mjs) asks `@knolo/mcp` over stdio. The broad query `night footpath` must return **both** terminals. Each narrow query must resolve to exactly one chunk. The receiver checks replay, authorization, both image pins and the citation's bundle digest.
3. [The application](route.mjs) binds the expected question to the returned object, roots, excerpt bounds, source path and card text. The Ridge receipt passes the CLI integrity check but fails the Quay role check. A missing cancellation bulletin stops the calculation.
4. The planner uses integer seconds and keeps the original service day on each run. It matches exceptions by both day and run ID before choosing the earliest feasible departure. [Tests](test/transfer.test.mjs) change one fact at a time and also check the complete arrival interval against independent cutoffs.

This demonstrates a distinction for agent hosts. A receipt can establish which evidence was retrieved and allowed. The host must still check whether that evidence answers the question. The planner and the invented schedule remain separate assumptions. A pin needs an independently trusted source if the whole repository could be replaced.

The example covers one synthetic terminal, one accessible path, a fixed UTC+07 offset and 00:00–00:30 on 19 December 2026. It has no live dispatch or passenger data. The input is a small teaching format, not a GTFS implementation.

## Provenance

Original fictional cards and example for [Knolo challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). The workflow follows the upstream [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/0e19a4cf0b2b599e36696ced5a020da26dddf029/docs/guides/pack-share-mount.md) and [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/0e19a4cf0b2b599e36696ced5a020da26dddf029/docs/guides/receipt-bundle.md). AI tools were used to design, implement, document and test this example. The [Apache-2.0 license](LICENSE) covers the cards, image and code. See [NOTICE](NOTICE).
