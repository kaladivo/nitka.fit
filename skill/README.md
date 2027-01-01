# Nitka for ChatGPT

1. [Download the Nitka plugin ZIP](https://app.nitka.fit/nitka-plugin.zip) from the tracker.
2. On [ChatGPT web](https://chatgpt.com/plugins), open **Plugins → Add ZIP file** and choose the downloaded ZIP. [Availability depends on your account and workspace](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt).
3. Install the plugin. In a new chat, select **@Nitka** and ask “What’s on my plan this week?” When prompted, connect and choose **Allow ChatGPT** in the browser profile that holds your record.

The private ZIP uses OAuth discovery. Codex 0.177.4 skips the entire portable server entry when it includes an `extensions` field, even an empty one. [Public submissions](https://developers.openai.com/plugins/build/plugins) require explicit OAuth metadata and need a separate submission build. For manual setup, add `https://mcp.nitka.fit/mcp` as a custom MCP server named **Nitka**, select **OAuth**, and use CIMD or Dynamic Client Registration (DCR). Both work without entering client credentials. Review the warning and confirm before selecting **Create as a plugin**. For an existing custom server, use **Refresh** in ChatGPT Plugins to pick up updated metadata.

The ZIP contains no personal data or credentials. Once authorized, ChatGPT can read and edit your entire fitness record until you disconnect it in **Settings → Connections**. Never share your recovery secret.

On desktop, restart ChatGPT after installing the plugin, then open **Settings → MCP servers → Nitka → Authenticate**. Approve **Desktop app** on the same computer. Only approve a login you started yourself.

When planning, the assistant can search the [exercise library](https://nitka.fit/exercises/) and link matched movements to demos and history while keeping your wording. Exercises outside the library can still be planned and logged by name.

You can also save recipes, ask for weekly meal suggestions, update the shopping list or have ChatGPT estimate and log what you ate. Suggested meals stay off the shopping list until you accept them in Nitka.

## Build locally

Run `python3 skill/build.py` from the repository root. It uses the Python standard library and verifies both archives against their sources.

- `skill/dist/nitka-plugin.zip` bundles the [plugin manifest](plugin.json), [MCP server address](mcp.json), tracker icon and [skill](nitka/SKILL.md) in [OpenAI’s plugin format](https://developers.openai.com/plugins/build/plugins).
- `skill/dist/nitka.zip` contains the same standalone skill for [skill uploads](https://help.openai.com/en/articles/20001066-skills-in-chatgpt). It needs a separately configured connection for live records.
