#!/bin/sh
# Installs system packages on a runner. A mirror that stops answering is dropped after 20 seconds and tried
# again. Without this one stalled download held a job until its 15 minute limit.
set -eu
APT="sudo apt-get -q -o Acquire::Retries=4 -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 -o DPkg::Lock::Timeout=60"
$APT update
$APT install -y --no-install-recommends "$@"
