#!/bin/bash
set -e

# Installs the frontend and backend dependencies.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

(cd "${REPO_DIR}/frontend" && npm install)
(cd "${REPO_DIR}/backend" && npm install)
