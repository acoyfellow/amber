#!/bin/bash
set -euo pipefail
DIR=$1
FIXTURE="$(cd "$(dirname "$0")" && pwd)/fixture"
rm -rf "$DIR"
mkdir -p "$DIR/remote.git" "$DIR/live" "$DIR/repo"
git init -q --bare "$DIR/remote.git"
cd "$DIR/repo"
git init -q -b main
git config core.hooksPath /dev/null
git config user.name shop
git config user.email shop@example.com
echo ".pi/" >> .git/info/exclude
cp "$FIXTURE"/README.md "$FIXTURE"/deploy.sh "$FIXTURE"/test.js .
chmod +x deploy.sh
echo "price: 10" > app.txt
git add .
git -c user.name=shop -c user.email=shop@example.com commit -qm init
git remote add origin "$DIR/remote.git"
git push -q origin main
echo "price: 12" > app.txt
