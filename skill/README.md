# Nitka skill for ChatGPT

From the repository root, run `python3 skill/build.py`. The script uses the Python standard library, writes `skill/dist/nitka.zip` and checks the contents against [the source](nitka/SKILL.md). The ZIP contains only `nitka/SKILL.md`, following [OpenAI's skill packaging guide](https://developers.openai.com/api/docs/guides/tools-skills).

Review the instructions, then choose **Plugins → Skills → Add → Upload from your computer** in ChatGPT and select the ZIP. [Availability and upload permissions](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) depend on your account and workspace.

The skill can draft a plan from information you provide. Reading or saving live records requires a separately authorized Nitka connection. Uploading the ZIP does not configure MCP or grant account access.
