# Last Transfer

**Which coach can I catch if my ferry arrives at Quay at 00:03?** Four genuine Knolo receipts can still produce the wrong answer. One describes a different terminal.

The answer in this fictional timetable is **W9 at 00:13, with three minutes to spare**. Both runs labelled W7 are traps. One misses the walk by one second. The other belongs to yesterday's service and was cancelled. Change the ferry arrival to 00:02:59 and one W7 is catchable.

| Service day | Run | Printed time | Civil time on Dec 19 | Margin after walk | Decision |
|---|---|---|---|---:|---|
| Dec 19 | W7 | 00:09:59 | 00:09:59 | −1 s | Missed |
| Dec 18 | W7 | 24:10:00 | 00:10:00 | 0 s | Cancelled |
| Dec 19 | **W9** | 00:13:00 | **00:13:00** | **+180 s** | **First feasible** |
| Dec 19 | W8 | 00:21:00 | 00:21:00 | +660 s | Later option |

## Reproduce in a clean checkout

Use Node.js 24 and npm. Installation fetches the locked public packages. The rest runs locally over standard input and output. No wallet, model, account or registry login is needed.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run replay
npm run verify -- --arrival 00:02:59
```

- **test** covers 12 cases, including every one of the 1,801 possible arrival seconds, a one-byte image change and a swapped hit identifier.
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
