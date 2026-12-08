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
| Image | image attachments, including SVG files |
| Video | video attachments |
| Document | PDF and markdown/text file attachments, ```md blocks |
| Diagram | `mermaid` and `buzz-chart` blocks |
| Code | code blocks of 12+ lines |
| File | any other attachment |

Both tabs read the chat's whole history in the background without moving your chat view.
A very long chat (over about 8 MB of history) is covered from its most recent part, and the
overview says so. A search box and an **Artifact type** dropdown sit above the tabs and filter both at once:
Prompts shows prompts whose text matches and whose replies produced a selected type;
Artifacts shows artifacts of a selected type whose name or content matches. Each tab's count
shows matches out of the total while filtering.

## Install

Needs Buzz 1.0.14 or later: the panel is built from Buzz's own UI controls.

In Buzz: **Settings → Plugins → Manage plugins → Add**, then add from Git with
`raunaqgupta/buzz-overview-plugin`. Or ask your Buzz agent to install it from that repository.
