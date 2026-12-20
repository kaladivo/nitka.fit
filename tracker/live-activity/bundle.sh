#!/bin/sh
set -e
cd "$PROJECT_DIR/.."
export PATH="$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
bun build live-activity/actions.ts --format=iife --minify --outfile="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/workout.js"
bun live-activity/sounds.ts "$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
