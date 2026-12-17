# Product vision

People should be able to take their fitness history, goals and plans between apps, assistants and coaches. The first step is to make the [Portable Fitness Record](protocol/README.md) easy to understand and inspect before anyone installs the tracker.

## Milestone 1 · Protocol website and local record viewer

**Planned.** A visitor should be able to read the specification, give it to an agent and explore a complete fitness record in their browser without creating an account.

### Read the specification

Use this repository as the source of truth. Build the website from the [protocol documentation](protocol/README.md), [versioned JSON Schemas](protocol/v1/schemas/), [Markdown formats](protocol/v1/formats/README.md) and [examples](protocol/v1/examples/). Each page should identify its protocol version and link to its source.

- **For people**, present the six record types with clear navigation and worked examples. Show how a planned activity links to the session that actually happened.
- **For agents**, provide a stable Markdown entry point for each version, with direct links to the specification, raw schemas and examples. Serve these files on the website so an agent can read them without GitHub access or an interactive browser.

### Explore a record

Offer two ways to open the demo. Try the fictional example from this repository or select a personal export using a file picker. Support multiple files so the viewer can follow links across records.

Show every imported profile, goal document, note, plan, session and measurement. Let the visitor inspect a source file, follow a plan to its sessions and switch to the [Markdown context an assistant would see](protocol/v1/formats/context.md). If a file is invalid or uses an unsupported version, identify it and keep the other records available.

**Personal files stay in the browser.** Read, validate and display them locally. Never upload their contents to the website, analytics or an AI service. Keep the demo read-only and let visitors clear their data.

Direct import from Evolu is an option to explore. The first demo should work with local files alone.

### How we'll know it works

A visitor can open the example week, follow the planned bench press to the logged dumbbell substitution and read the note explaining the change. They can repeat that journey with their own export. After the site loads, the file import and viewer should still work with the network disconnected.

## What follows

The [fitness tracker](README.md#the-first-five-minutes) will use the same record for day-to-day planning and logging. The website gives people a way to inspect their data independently of the tracker.
