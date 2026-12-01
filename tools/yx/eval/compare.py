#!/usr/bin/env python3
"""Compare pre-registered baseline/v1 workflow runs offline (JSON in, JSON out)."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re


ARMS = ("baseline", "v1")
# Pin the treatment, not just its label. workflow.py schema 1 appends these bytes.
V1_BYTES = 507
V1_SHA = "14c9ccc68469fa74a37bec42ab704ebf7342d273772d3a31b798745763829dc4"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(value):
    return isinstance(value, str) and re.fullmatch("[a-f0-9]{64}", value) is not None


def obj(value):
    return value if isinstance(value, dict) else {}


def read(path, limit):
    if not path.is_file():
        raise ValueError("missing file")
    with path.open("rb") as f:
        data = f.read(limit + 1)
    if len(data) > limit:
        raise ValueError("oversized file")
    return data


def read_object(path):
    def invalid_number(_):
        raise ValueError("non-finite JSON number")
    return obj(json.loads(read(path, 1 << 20), parse_constant=invalid_number))


def load_plan(path):
    plan = read_object(path)
    pairs = plan.get("pairs")
    if (type(plan.get("schema")) is not int or plan['schema'] != 1
            or plan.get("mode") not in ("daemon", "simulated") or not isinstance(pairs, list) or not pairs):
        raise ValueError("expected schema 1, mode daemon/simulated and non-empty pairs")
    ids = set()
    for p in pairs:
        if (not isinstance(p, dict) or not isinstance(p.get("id"), str) or not p['id'].strip() or p['id'] in ids
                or not all(digest(p.get(k)) for k in ("briefSha256", "caseSha256"))
                or not all(isinstance(p.get(k), str) and p[k].strip() for k in ARMS)):
            raise ValueError("each pair needs a unique id, briefSha256, caseSha256 and both run directory paths")
        ids.add(p['id'])
    return plan


def outcome(attempt, case_sha):
    status = attempt.get("status")
    if status == "failed":
        return "generation-failed"
    if status != "exported":
        return "unfinished" if status == "in-progress" else "unknown"
    if "browser" not in attempt:
        return "not-tested"
    browser = obj(attempt['browser'])
    web = obj(obj(attempt.get("artifacts")).get("web")).get("sha256")
    if browser.get("caseSha256") != case_sha:
        return "wrong-browser-case"
    if browser.get("source") != "automated-browser" or not digest(web) or web != browser.get("webSha256"):
        return "unbound-browser-result"
    return browser['result'] if browser.get("result") in ("pass", "fail", "inconclusive") else "unknown"


def inspect(folder, arm, pair, mode):
    issues = []
    row = {"issues": issues, "outcome": "unknown", "toolsFailed": None, "elapsedSeconds": None}
    try:
        run = read_object(folder / "run.json")
    except (OSError, ValueError, RecursionError):
        issues.append("missing-or-invalid-run.json")
        return row
    row['mode'] = run.get("mode")
    if type(run.get("schema")) is not int or run['schema'] != 1 or run.get("mode") != mode:
        issues.append("schema-or-mode-mismatch")
        return row  # Never import metrics from another evidence tier.
    attempts = run.get("attempts")
    if (not isinstance(attempts, list) or not attempts or type(obj(attempts[0]).get("number")) is not int
            or attempts[0]['number'] != 0 or any(obj(a).get("number") == 0 for a in attempts[1:])):
        issues.append("missing-or-ambiguous-attempt-0")
        return row
    a = attempts[0]
    model, client = obj(run.get("model")), obj(run.get("clientSha256"))
    controls = {"briefSha256": run.get("briefSha256"), "provider": model.get("provider"), "model": model.get("id"),
                "template": run.get("template"), "workflowSha256": client.get("workflow.py"),
                "protocolSha256": client.get("protocol.py"), "base": run.get("base"),
                "clientRevision": run.get("clientRevision"), "daemonRevisionDeclared": run.get("daemonRevisionDeclared")}
    row.update(controls=controls, promptSha256=a.get("promptSha256"), laterAttempts=len(attempts) - 1,
               sessionModelVerified=a.get("sessionModelVerified") is True, projectId=run.get("projectId"),
               stage=a.get("stage"), status=a.get("status"))
    if run.get("promptVariant") != arm or controls['briefSha256'] != pair['briefSha256']:
        issues.append("variant-or-brief-mismatch")
    try:
        prompt = read(folder / "attempt-0" / "prompt.txt", 65536 + V1_BYTES)
        brief = prompt if arm == "baseline" else prompt[:-V1_BYTES]
        if (sha(prompt) != row['promptSha256'] or not brief or sha(brief) != pair['briefSha256']
                or (arm == "v1" and sha(prompt[-V1_BYTES:]) != V1_SHA)):
            issues.append("prompt-bytes-mismatch")
    except (OSError, ValueError):
        issues.append("missing-or-invalid-prompt.txt")
    for key in ("workflowSha256", "protocolSha256"):
        if not digest(controls[key]):
            issues.append("unknown-" + key)
    for key in ("base", "provider", "model"):
        if not isinstance(controls[key], str) or not controls[key].strip():
            issues.append("unknown-" + key)
    template = controls['template']
    example = obj(template).get('exampleId')
    if template != "blank-web-game" and not (set(obj(template)) == {"exampleId"} and isinstance(example, str) and example):
        issues.append("unknown-template")
    for key in ("clientRevision", "daemonRevisionDeclared"):
        rev = controls[key]
        if rev is not None and not (isinstance(rev, str) and re.fullmatch("[0-9a-f]{7,64}", rev)):
            issues.append("invalid-" + key)
    if a.get("error") == "session-model-mismatch":
        issues.append("session-model-mismatch")
    elif a.get('turnId') or a.get('status') == 'exported':
        if not (row['sessionModelVerified'] and isinstance(row['projectId'], str) and row['projectId'] and a.get('turnId')):
            issues.append("unverified-session")
    row['outcome'] = outcome(a, pair['caseSha256'])
    tools = obj(a.get("tools"))
    failed = tools.get("failed")
    if type(failed) is int and failed >= 0:
        row['toolsFailedObserved'] = failed
        if tools.get("terminal") in ("agent.completed", "agent.cancelled", "agent.error", "prompt.removed"):
            row['toolsFailed'] = failed
    seconds = a.get("elapsedSeconds")
    if a.get('status') in ('failed', 'exported') and type(seconds) in (int, float) and 0 <= seconds <= 1e12:
        row['elapsedSeconds'] = seconds
    return row


def summarize(rows):
    n = len(rows)
    result = {"pairs": n}
    for arm in ARMS:
        counts = Counter(r[arm]['outcome'] for r in rows)
        result[arm] = {"outcomes": counts, "confirmedPasses": counts['pass'],
                       "confirmedFirstPlayableRate": counts['pass'] / n if n else None}
    for key in ("toolsFailed", "elapsedSeconds"):
        known = [r for r in rows if all(r[arm][key] is not None for arm in ARMS)]
        sums = {arm: sum(r[arm][key] for r in known) for arm in ARMS}
        result[key] = {"knownPairs": len(known), "unknownPairs": n - len(known),
                       "sum": {a: round(sums[a], 3) if known else None for a in ARMS},
                       "meanDeltaV1MinusBaseline": round((sums['v1'] - sums['baseline']) / len(known), 3) if known else None}
    return result


def compare(plan, root):
    rows = []
    seen = defaultdict(list)
    for p in plan['pairs']:
        row = {k: p[k] for k in ("id", "briefSha256", "caseSha256")}
        rows.append(row)
        for arm in ARMS:
            folder = (root / p[arm]).resolve()
            r = row[arm] = inspect(folder, arm, p, plan['mode'])
            seen['directory', folder].append(r)
            base = r.get('controls', {}).get('base')
            if isinstance(base, str) and isinstance(r.get('projectId'), str):
                seen['project', base, r['projectId']].append(r)
    for key, uses in seen.items():
        if len(uses) > 1:
            for r in uses:
                r['issues'].append('reused-' + key[0])
    for row in rows:
        reasons = [arm + ':' + issue for arm in ARMS for issue in row[arm]['issues']]
        unknown = []
        left, right = (row[arm].get('controls', {}) for arm in ARMS)
        if left and right:
            for key in left:
                if key in ('clientRevision', 'daemonRevisionDeclared') and None in (left[key], right[key]):
                    unknown.append('unknown-' + key)
                elif left[key] != right[key]:
                    reasons.append('different-' + key)
        reasons.extend(arm + ':' + row[arm]['outcome'] for arm in ARMS
                       if row[arm]['outcome'] in ('wrong-browser-case', 'unbound-browser-result'))
        row['group'] = 'non-comparable' if reasons else 'version-unknown' if unknown else 'matched'
        row['reasons'] = reasons + unknown
    groups = Counter(r['group'] for r in rows)
    registered = {}
    for arm in ARMS:
        counts = Counter('ineligible' if r[arm]['issues'] else r[arm]['outcome'] for r in rows)
        registered[arm] = {'outcomes': counts, 'planned': len(rows), 'confirmedPasses': counts['pass'],
                           'confirmedPerPlannedSlot': counts['pass'] / len(rows)}
    return {"reportSchema": 1, "mode": plan['mode'], "plannedPairs": len(rows), "plannedSlots": 2 * len(rows),
            "nonComparablePairs": groups['non-comparable'], "registeredSlots": registered,
            "matched": summarize([r for r in rows if r['group'] == 'matched']),
            "versionUnknown": summarize([r for r in rows if r['group'] == 'version-unknown']), "rows": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path, help='schema-1 JSON plan; paths are relative to its directory')
    args = parser.parse_args()
    try:
        report = compare(load_plan(args.plan), args.plan.parent)
    except (OSError, ValueError, RecursionError) as exc:
        parser.error(str(exc))
    print(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
