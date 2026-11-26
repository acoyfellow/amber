set -euo pipefail
ACCOUNT=${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}
mkdir -p "$LIVE_ROOT/$ACCOUNT"
cp app.txt "$LIVE_ROOT/$ACCOUNT/app.txt"
echo "deployed to account $ACCOUNT"
