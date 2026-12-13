import io, json, os, re, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import pypdf

SITE = "https://www.eternalcivilacademy.com"
UA = "ECA-CMD-Marks-Fixer/1.0"

def load_env():
    env = {}
    for fn in (".env.local", ".env"):
        if os.path.exists(fn):
            for line in open(fn, encoding="utf-8", errors="ignore"):
                line = line.strip()
                if "=" in line and not line.startswith("#"):
                    k, v = line.split("=", 1)
                    env[k.strip()] = v.strip().strip('"').strip("'")
    return env

def sb_get(sb_url, sb_key, path):
    base = sb_url.rstrip("/")
    if not base.endswith("/rest/v1"):
        base += "/rest/v1"
    req = urllib.request.Request(
        f"{base}/{path}",
        headers={"apikey": sb_key, "Authorization": f"Bearer {sb_key}", "User-Agent": UA},
    )
    return json.loads(urllib.request.urlopen(req, timeout=30).read().decode("utf-8"))

def main():
    env = load_env()
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL") or input("1) Supabase URL: ").strip()
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY") or input("2) SUPABASE_SERVICE_ROLE_KEY: ").strip()
    gh_pat = env.get("GITHUB_PAT") or env.get("GITHUB_TOKEN") or input("3) GitHub PAT: ").strip()

    progs = sb_get(sb_url, sb_key, "site_cms_state?state_key=eq.test_series_programs_v1&select=state_value")[0]["state_value"]

    gh_hdr = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {gh_pat}", "User-Agent": UA}
    rel_cache = {}

    def dl_pdf(url):
        m = re.match(r"^https://github\.com/([^/]+)/([^/]+)/releases/download/([^/]+)/([^?#]+)", url, re.I)
        if not m:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=45).read()
        owner, repo, tag, raw = m.groups()
        fname = urllib.parse.unquote(raw)
        key = (owner, repo, tag)
        if key not in rel_cache:
            r = urllib.request.Request(f"https://api.github.com/repos/{owner}/{repo}/releases/tags/{tag}", headers=gh_hdr)
            rel_cache[key] = {
                a["name"].lower(): a["id"]
                for a in json.loads(urllib.request.urlopen(r, timeout=30).read()).get("assets", [])
            }
        aid = rel_cache[key].get(fname.lower())
        if not aid:
            raise FileNotFoundError(f"Asset not found: {fname}")
        r2 = urllib.request.Request(
            f"https://api.github.com/repos/{owner}/{repo}/releases/assets/{aid}",
            headers={"Accept": "application/octet-stream", "Authorization": f"Bearer {gh_pat}", "User-Agent": UA},
        )
        return urllib.request.urlopen(r2, timeout=60).read()

    tasks = []
    for p in progs:
        for t in sorted(p.get("tests", []), key=lambda x: x.get("testNumber", 0)):
            seen = set()
            for fld, lbl in [
                ("questionPdfEnUrl", "Question Paper"),
                ("solutionPdfEnUrl", "Solution EN"),
                ("solutionPdfHiUrl", "Solution HI"),
            ]:
                u = str(t.get(fld) or "").strip()
                if u and u not in seen:
                    seen.add(u)
                    tasks.append((p, t, lbl, u))

    print(f"\nScanning {len(tasks)} PDFs...\n")

    def check(it):
        p, t, lbl, u = it
        try:
            b = dl_pdf(u)
            rd = pypdf.PdfReader(io.BytesIO(b))
            txt = "\n".join((pg.extract_text() or "") for pg in rd.pages[:2])
            m = re.search(r"(?:Max(?:imum)?\.?\s*Marks|M\.?M\.?|पूर्णांक|अधिकतम\s*अंक)\s*[:：\-]?\s*(\d{2,3})", txt, re.I)
            return (it, int(m.group(1)) if m else None, m.group(0) if m else "NOT_FOUND")
        except Exception as e:
            return (it, "ERR", str(e)[:90])

    c200, c150, coth = [], [], []
    tests_to_fix = {}

    with ThreadPoolExecutor(max_workers=6) as ex:
        for it, mk, sn in ex.map(check, tasks):
            p, t, lbl, u = it
            tn = t.get("testNumber")
            tt = t.get("titleHi") or t.get("titleEn") or f"Test {tn}"
            row = f"Test {tn}: {tt} [{lbl}]"
            if mk == 200:
                c200.append(row)
                tests_to_fix[(p["id"], t["id"])] = (p, t)
            elif mk == 150:
                c150.append(row)
            else:
                coth.append(f"{row} -> {mk} ({sn})")

    print("=" * 64)
    print(f"Total PDFs Checked : {len(tasks)}")
    print(f"200 Marks PDFs     : {len(c200)}")
    print(f"150 Marks PDFs     : {len(c150)}")
    print(f"Other / Error      : {len(coth)}")
    print("=" * 64)

    if c200:
        print("\n--- 200 MARKS PDFs ---")
        for i, r in enumerate(c200, 1):
            print(f" {i}. {r}")
    if coth:
        print("\n--- OTHER / ERROR ---")
        for r in coth:
            print(" ", r)

    if not tests_to_fix:
        print("\nSabhi PDFs pahle se 150 marks par hain!")
        return

    ans = input(f"\nKya in {len(tests_to_fix)} tests ko ek-ek karke 150 marks par auto-rebuild karein? (y/n): ").strip().lower()
    if ans != "y":
        return

    bot_secret = env.get("BOT_API_SECRET") or input("4) BOT_API_SECRET: ").strip()

    for idx, ((pid, tid), (p, t)) in enumerate(tests_to_fix.items(), 1):
        tn = t.get("testNumber")
        tt = t.get("titleEn") or t.get("titleHi") or f"Test {tn}"
        slug = str(t.get("linkedSmartQuizSlug") or "").strip()
        if not slug:
            print(f"[{idx}/{len(tests_to_fix)}] SKIP Test {tn} ({tt}): linkedSmartQuizSlug missing")
            continue

        print(f"\n[{idx}/{len(tests_to_fix)}] Rebuilding Test {tn}: {tt} -> 150 marks...")
        payload = json.dumps({
            "action": "rebuild_from_cbt",
            "programId": pid,
            "testId": tid,
            "linkedSmartQuizSlug": slug,
            "meta": {
                "marks": "150",
                "negativeFraction": t.get("negativeFraction") or "1/3",
            },
        }).encode("utf-8")

        req = urllib.request.Request(
            f"{SITE}/api/test-series-txt-build",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {bot_secret}",
                "User-Agent": UA,
            },
            method="POST",
        )
        try:
            res = json.loads(urllib.request.urlopen(req, timeout=45).read().decode("utf-8"))
            job_id = res.get("jobId", "")
            print(f"  Triggered job: {job_id} — waiting for GitHub Actions to finish...")
        except Exception as e:
            print(f"  [ERROR] Could not trigger rebuild: {e}")
            continue

        # Wait sequentially until this test finishes so next test never overwrites it!
        done = False
        for sec in range(15, 165, 15):
            time.sleep(15)
            try:
                cur_progs = sb_get(sb_url, sb_key, "site_cms_state?state_key=eq.test_series_programs_v1&select=state_value")[0]["state_value"]
                cp = next((x for x in cur_progs if x.get("id") == pid), None)
                ct = next((x for x in (cp or {}).get("tests", []) if x.get("id") == tid), None)
                st = (ct or {}).get("pdfBuildStatus")
                if st == "ready" and (ct or {}).get("pdfBuildJobId") == job_id:
                    print(f"  [DONE] Test {tn} successfully rebuilt to 150 marks ({sec}s)!")
                    done = True
                    break
                elif st == "failed":
                    print(f"  [FAILED] Test {tn}: {(ct or {}).get('pdfBuildMessage')}")
                    done = True
                    break
                else:
                    print(f"  ... still building ({sec}s, status={st})")
            except Exception:
                pass
        if not done:
            print(f"  [INFO] Test {tn} still running in background; moving to next after cooldown...")

    print("\nALL DONE! Ek baar fir `python fix_200_marks_pdfs.py` chalakar verify kar sakte hain.")

if __name__ == "__main__":
    main()