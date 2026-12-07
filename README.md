# Overview (Buzz plugin)

Adds an **Overview** button to every chat's header. It opens a side tab with an overview of
that chat, in two tabs:

- **Prompts**: every prompt you sent in the chat, oldest first, numbered. Each shows icons for
  the artifacts the replies to it produced. Search them, filter by artifact type, and click
  one to jump to it (or click an icon to jump to that artifact). This is what
  [Prompt outline](https://github.com/raunaqgupta/buzz-prompt-outline-plugin) does.
- **Artifacts**: everything the chat produced, in one gallery. Filter by one or more types, open any item,
  or jump to its message. This is what
  [Artifacts](https://github.com/raunaqgupta/buzz-artifacts-plugin) does.

Both tabs sort attachments and blocks into the same types:

| Type | What counts |
| --- | --- |
| Image | image attachments |
| Video | video attachments |
| Document | markdown/text file attachments, `details` write-ups, ```md blocks |
| Diagram | `mermaid` and `buzz-chart` blocks |
| Code | code blocks of 12+ lines |
| File | any other attachment |

Both tabs read the chat's whole history in the background without moving your chat view.
A very long chat (over about 8 MB of history) is covered from its most recent part, and the
overview says so. Each tab keeps its search and filters while you switch between them.

## Install

In Buzz: **Settings → Plugins → Manage plugins → Add**, then add from Git with
`raunaqgupta/buzz-overview-plugin`. Or ask your Buzz agent to install it from that repository.
