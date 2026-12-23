# @actbell/n8n-nodes-actbell

n8n community nodes for **[ActBell](https://actbell.com)**: the mobile app that keeps chasing people until a job is done.
Send machine alarms and tasks to people's phones, push live values to ActBell boards, and start workflows when
someone acknowledges, resolves or presses a button in the app.

- **ActBell** (action node, also usable as an AI Agent tool)
  - **Alert → Send**: trigger / acknowledge / resolve with a dedup key (repeats are merged into one task)
  - **Task**: Create, Get, Get Many, Update, Update Status, Cancel
  - **Comment**: Create, Get Many (the task chat)
  - **Board**: Push Values (live numbers, text, on/off shown by board widgets), Get Data
- **ActBell Trigger** (webhook): Task Created / Updated / Acknowledged / Escalated / Resolved,
  Task Action Button Pressed, Board Button Pressed, Comment Created, AI Call Completed.
  The trigger registers its webhook in ActBell when the workflow is activated, removes it when deactivated,
  and checks the [Standard Webhooks](https://www.standardwebhooks.com/) HMAC signature of every request.

## Installation

Follow the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/)
and install `@actbell/n8n-nodes-actbell`.

## Credentials

1. Get an ActBell API key (`tk_live_...`). An owner or admin of your ActBell organization creates it and chooses
   the projects it may use. Scopes each feature needs:

   | Feature | Scopes |
   |---|---|
   | Alert → Send | `alerts:write` |
   | Task create / update / cancel | `tasks:write` (+ `tasks:read` for Get / Get Many) |
   | Comment | `comments:write`, `tasks:read` |
   | Board | `boards:write` (push), `boards:read` (get data, board list) |
   | Trigger | `webhooks:manage` |
   | Project list in dropdowns | `tasks:read` |

2. In n8n create an **ActBell API** credential and paste the key. Leave *Environment* on **ActBell Cloud**
   (`https://api.actbell.com/v1`) or pick **Custom URL** for a self-hosted or local test server.
3. The credential test calls `GET /v1/me`.

## Usage

- **Machine alarms**: *Alert → Send* with a stable *Dedup Key* such as `line2/press-07/overheat`. Repeated triggers
  count up on the open task instead of creating new ones; *Resolve* with the same key closes it.
  Use the lowest priority that fits: **critical** shows a full-screen alarm that rings through Do Not Disturb and is
  meant for safety or line-stop events only.
- **Templates**: set *Task Type (Template Key)* to a template key (for example `machine_alarm`); the template fills
  in description, priority and the project when you leave them empty.
- **Board values**: *Board → Push Values* with `{"line3": {"temp": 72.5, "running": true}}`. Keys become
  `line3.temp`, `line3.running`, which the board binds as `{{line3.temp}}`. `null` removes a key. Up to 500 keys per board.
- **Avoid duplicates**: set *Idempotency Key* to the ID of the source event. The same key within 24 hours
  returns the first result.
- **Action buttons** (*Action Buttons (JSON)*): up to 6 objects, for example
  `{"id":"ack","label":"Acknowledge","type":"acknowledge","style":"primary"}` or
  `{"id":"stop_line","label":"Stop line","type":"callback","confirm":"Stop line 3?","style":"danger"}`.
  Types: `acknowledge`, `resolve`, `set_status`, `callback`, `open_url`, `call_user`, `form`.
  A `callback` press arrives in the trigger as *Task Action Button Pressed*.

Example workflow: [`examples/plc-alarm-to-task.json`](examples/plc-alarm-to-task.json).

## Compatibility

Built with `@n8n/node-cli` 1.4.x, n8n node API v1. No runtime dependencies.

## Development

```bash
npm ci
npm run lint     # n8n community-node lint rules
npm test         # build + unit tests (no n8n server needed)
npm run dev      # starts n8n at http://localhost:5678 with the node linked
```

## Links

- ActBell API reference: https://github.com/actbell/actbell-js (SDK) and `GET https://api.actbell.com/v1/me`
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## License

[MIT](LICENSE.md)
