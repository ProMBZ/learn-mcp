# Choice-only evaluation results

Status: NOT RUN. The script requires a staging MCP URL, a short-lived read-only bearer token, an Anthropic API key and a current model name in local .dev.vars.

Run npm run evals:check to validate the 30 prompts without network calls. Run npm run evals to perform the choice-only model evaluation and write evals/results/latest.json. The script sends only read-only tool definitions to the model and never executes a selected tool.

The manual client pass (Claude and ChatGPT), widget pass and read-only connector execution pass remain pending.
