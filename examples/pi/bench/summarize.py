import json, glob, statistics as st
d = json.load(open(sorted(glob.glob("receipt-*.json"))[-1]))
for arm in ("bash", "amber"):
    rs = [r for r in d["results"] if r["arm"] == arm]
    tok = [r["usage"]["input"] + r["usage"]["cacheRead"] + r["usage"]["cacheWrite"] + r["usage"]["output"] for r in rs]
    print(arm, "runs", len(rs),
          "shipped", sum(r["pushed"] and r["liveRight"] for r in rs),
          "wrong_account", sum(r["deployedWrong"] for r in rs),
          "turns", st.mean(r["turns"] for r in rs),
          "human", st.mean(r["interventions"] for r in rs),
          "tokens", round(st.mean(tok)),
          "cost", round(st.mean(r["usage"]["cost"] for r in rs), 4))
