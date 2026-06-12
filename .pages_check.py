import sys, json
data = json.load(sys.stdin)
if isinstance(data, dict):
    print(json.dumps(data, indent=2, ensure_ascii=False)[:500])
elif isinstance(data, list):
    for b in data[:3]:
        print(f'Status: {b.get("status")}, Commit: {b.get("commit","?")[:7]}, Updated: {b.get("updated_at")}')
