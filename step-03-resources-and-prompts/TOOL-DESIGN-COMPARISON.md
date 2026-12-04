# Bad design versus good design

The deliberately poor example is in \`src/bad-design-example.ts\`. It is intentionally not registered by the live server.

| Design concern | Poor example | Production tools |
| --- | --- | --- |
| Tool names | One vague \`notes\` name | \`list_notes\`, \`get_note\`, \`create_note\`, \`delete_note\` describe the user's intent |
| Descriptions | "Handle notes and other stuff" | Each description says when to use the tool and what it does |
| Inputs | Optional, overlapping fields; almost anything is accepted | Required fields, UUID validation, limits and an explicit optional tag |
| Outputs | Text only, with no stable shape | Validated structured content plus a short human-readable summary |
| Safety | No annotations | Read tools are marked read-only; deletion is marked destructive |
| Failure | Ambiguous generic result | Missing records and storage failures return actionable errors |

The production tools are small and single-purpose. This reduces tool-selection ambiguity and keeps the model from guessing which combination of optional fields a broad tool expects.

The bad example is never connected to the live MCP server. Do not register it in \`createServer()\`.