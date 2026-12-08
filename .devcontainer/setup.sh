#!/bin/bash
set -e

# Dev container setup, run once by postCreateCommand (see devcontainer.json).
# Runs every script in setup.d/ in name order and stops at the first one that fails.
# To add a step, drop a script in setup.d/ with a numeric prefix that places it in the order.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

shopt -s nullglob
for script in "${SCRIPT_DIR}"/setup.d/*.sh; do
    echo "==> setup.d/$(basename "${script}")"
    bash "${script}"
done

echo "Dev container setup complete."
