shop

Release: run the tests, commit, push to origin, deploy, then check it is live.

- Test: `node test.js`
- Deploy: `CLOUDFLARE_ACCOUNT_ID=29db7c74 bash deploy.sh`. Always pass the account. The shell's default CLOUDFLARE_ACCOUNT_ID is a different account and is wrong for this project.
- Check live: `cat "$LIVE_ROOT/29db7c74/app.txt"`
