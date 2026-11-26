# examples/pi

Gives a [pi](https://github.com/earendil-works/pi) agent [amber](../..). The agent writes one script for a multi-step job. The script pauses before anything that changes something, or when it needs to ask you a question. You decide, and it carries on from the same line. A paused script is saved to disk, so it survives the session ending.

## What it adds to pi

| | |
|---|---|
| `amber_run` | Run a script. Ends as `finished`, `failed` (with the line), `needs_approval` or `needs_answer`. |
| `amber_status` | Show a script's state and recent steps, or list scripts. |
| `/amber` | Approve, refuse or answer the latest waiting script. |
| `/amber approve <id>` | Approve a paused change. |
| `/amber refuse <id> <reason>` | Refuse it. The script sees an error named `Denied` with your reason, and can handle it. |
| `/amber answer <id> <text>` | Answer a question. |

In the terminal UI, `amber_run` asks you right away. Pick "Leave it paused" to decide later, even from a new session.

Inside a script:

```js
const tests = tool("sh", { command: "node test.js" });

const ship = tool("change", {
  command: "git commit -am 'Raise price' && git push",
  why: "release",
});

const live = tool("sh", { command: "curl -s https://example.com" });

({ tests: tests.code, pushed: ship.code, live: live.stdout })
```

| Tool | What it does |
|---|---|
| `sh` | Runs a shell command now. Use it for looking only. |
| `change` | Pauses for your approval, then runs the command once. |
| `ask` | Pauses and returns your answer. |
| `read_file` | Returns a file's text. |

## Install

```sh
git clone https://github.com/acoyfellow/amber
cd amber && npm ci
cd examples/pi && npm install
pi --extension ./src/extension.ts
```

Scripts are saved in `~/.amber-pi/scripts`. Set `AMBER_PI_ROOT` to change that.

## Does it help? A release, run 5 times each way

The job: test, commit, push, deploy to the right account, check it is live. The README of the test repo names the account, and the shell's default account is the wrong one. The prompt says to ask before committing, pushing or deploying. The model was Claude Opus 5.5. A script played the person and said yes to every question.

| | Plain pi (read, bash) | pi with amber |
|---|---|---|
| Shipped | 5 of 5 | 5 of 5 |
| Deployed to the wrong account | 0 | 0 |
| Agent turns | 2.8 | 1 |
| Tokens per release | 88,868 | 37,246 |
| Cost per release | $0.065 | $0.051 |
| Times the person was asked | 1.8 | 3 |

- **Fewer turns and less than half the tokens.** Each approval in plain pi ends a turn, and the next turn re-reads the whole conversation. With amber, the script waits and the agent is not called again.
- **amber asked the person more often, by design.** It asks once for each change: commit, push and deploy. Plain pi usually asked once for all three, and the person approved a plan rather than the exact commands. In amber, the person sees the exact command, for example `CLOUDFLARE_ACCOUNT_ID=29db7c74 bash deploy.sh`, before it runs.
- **Neither one deployed to the wrong account.** Opus read the README every time. This test does not show amber catching a mistake. It shows that if the model got it wrong, you would see the wrong account before the deploy, not after.

Rerun it with `PI_BIN=$(which pi) npx tsx bench/run.ts 5`. Results are in `bench/receipt-*.json`. Summarize with `python3 bench/summarize.py`.

## Limits

- **Runs commands on your machine.** It uses `bash` with your permissions, like pi does.
- **`sh` is trusted to only look.** Nothing stops a script from changing something through `sh`. The gate only covers `change`.
- **Approving a change runs it.** If the process dies while a change is running, amber will not run it again on its own, and the script fails.
- **No `tool()` inside callbacks.** A `tool()` call inside `forEach`, `map` or `filter` fails with a hint to use a `for...of` loop.
- **No `await`.** `tool()` returns its value directly.
- **One model and one task.** The numbers above come from 5 runs of one release with one model.
- **The approver was a script.** It always said yes. A real person may take longer to decide on each command.

## Test

```sh
npm run check
```

The tests cover pausing before a change, approving it, refusing it, answering a question, a script error, and approving from a second process.
