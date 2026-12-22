#!/bin/sh
# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

# Tries the archive of a release on this machine, like somebody who downloads it: try-archive.sh FILE
set -eu
# A step on GitHub has a pipe as its stdin, and `qualm post` would take that for the text.
exec </dev/null
archive=$(realpath "$1")
cd "$(mktemp -d)"
tar xzf "$archive" --strip-components=1
PATH="$PWD/bin:$PATH"

QUALM_KEY=$(qualm-server new atlas)
export QUALM_KEY
qualm-server serve atlas/qualm.toml &
server=$!
trap 'kill $server' EXIT
curl -fsS --retry 30 --retry-delay 1 --retry-connrefused http://localhost:7117 | grep '<title>'

mkdir shop desk
(cd shop && qualm join shop --server http://127.0.0.1:7117)
(cd desk && qualm join desk --server http://127.0.0.1:7117 && qualm subscribe --topic refunds)
(cd shop && qualm post 'Refunds doubled last week' --topic refunds)
(cd desk && qualm pull | grep 'Refunds doubled last week')

trap - EXIT
kill $server
wait $server
