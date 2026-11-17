#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BUILD_DIR="/tmp/hustoj-judge-client"

cd "$SCRIPT_DIR"
make
cp "$SCRIPT_DIR/judge_client" "$BUILD_DIR/judge_client"
sudo docker build -t hustoj "$BUILD_DIR"
sudo pkill -9 judged
sudo /usr/bin/judged
