# 莓煩惱 BerryGuard — 最小可用 Flask + SQLite 本機後端
import json
import math
import re
import sqlite3
from datetime import date as dt_date, datetime, timedelta, timezone
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory

BASE_DIR = Path(__file__).resolve().parent
JS_DIR = BASE_DIR / "js"
DB_PATH = BASE_DIR / "data.db"

ALLOWED_SETTING_KEYS = (
    "segments",
    "freezerStock",
    "sellable",
    "paramOverrides",
    "weatherCfg",
    "theme",
)

ALLOWED_JS_FILES = frozenset({
    "icons.js",
    "data.js",
    "decision.js",
    "engine.js",
    "ai_module.js",
    "charts.js",
    "app.js",
})

SEGMENT_NUM_KEYS = ("ripe", "turning", "white", "green", "cracked")
SEGMENT_META_BY_ID = {
    "wind1":  ("低窪易積水", "低窪 1"),
    "wind2":  ("低窪易積水", "低窪 2"),
    "sun1":   ("日照充足",   "日照 1"),
    "sun2":   ("日照充足",   "日照 2"),
    "shade1": ("遮陰",       "遮陰 1"),
    "shade2": ("遮陰",       "遮陰 2"),
}
DAILY_LOG_NUM_KEYS = ("estPick", "actualPick", "freezeJin", "wasteJin")
ALLOWED_IDEA_DECISIONS = frozenset({"採用", "修改", "放棄", "待決定"})
MAX_IDEA_LOGS = 200

ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
MD_DATE_RE = re.compile(r"^(\d{1,2})[/-](\d{1,2})")

app = Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"] = 1 * 1024 * 1024  # 1 MB


def parse_utc_ts(ts):
    if not isinstance(ts, str) or not ts.strip():
        return None
    try:
        dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def format_utc_ts(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def utc_now_iso(after_ts=None):
    now_dt = datetime.now(timezone.utc)
    prev_dt = parse_utc_ts(after_ts)
    if prev_dt is not None and now_dt <= prev_dt:
        now_dt = prev_dt + timedelta(microseconds=1)
    return format_utc_ts(now_dt)


def normalize_iso_date(raw_date, fallback_ts=None):
    """將日期正規化為 YYYY-MM-DD（年份從輸入或本機日期取得，不寫死）。"""
    local_today = datetime.now().date()
    fallback_date = local_today
    if isinstance(fallback_ts, str) and len(fallback_ts) >= 10:
        m_fb = ISO_DATE_RE.match(fallback_ts[:10])
        if m_fb:
            try:
                fallback_date = dt_date(int(m_fb.group(1)), int(m_fb.group(2)), int(m_fb.group(3)))
            except ValueError:
                pass

    if isinstance(raw_date, str):
        text = raw_date.strip()
        m_iso = ISO_DATE_RE.match(text)
        if m_iso:
            try:
                d = dt_date(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3)))
                return d.isoformat()
            except ValueError:
                pass
        m_md = MD_DATE_RE.match(text)
        if m_md:
            mm, dd = int(m_md.group(1)), int(m_md.group(2))
            yr = fallback_date.year
            if fallback_date.month == 12 and mm == 1:
                yr += 1
            try:
                return dt_date(yr, mm, dd).isoformat()
            except ValueError:
                pass

    return fallback_date.isoformat()


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def get_db_last_updated(conn):
    rows = conn.execute(
        """
        SELECT updated_at AS ts FROM settings
        UNION ALL
        SELECT updated_at AS ts FROM daily_logs
        UNION ALL
        SELECT created_at AS ts FROM decisions
        UNION ALL
        SELECT updated_at AS ts FROM ideas
        """
    ).fetchall()
    best_dt = None
    for row in rows:
        dt = parse_utc_ts(row["ts"])
        if dt is not None and (best_dt is None or dt > best_dt):
            best_dt = dt
    return format_utc_ts(best_dt) if best_dt is not None else None


def migrate_legacy_dates(conn):
    """啟動時將舊格式日期（如 12/30、12/30（三）、今日）無損轉為 YYYY-MM-DD。"""
    daily_rows = conn.execute(
        "SELECT date, data, updated_at FROM daily_logs"
    ).fetchall()
    for row in daily_rows:
        old_date = row["date"]
        iso = normalize_iso_date(old_date, row["updated_at"])
        try:
            entry = json.loads(row["data"])
        except (TypeError, ValueError):
            entry = None
        needs_data_fix = isinstance(entry, dict) and entry.get("date") != iso
        if old_date == iso and not needs_data_fix:
            continue
        if isinstance(entry, dict):
            entry["date"] = iso
            new_data = json.dumps(entry, ensure_ascii=False)
        else:
            new_data = row["data"]
        if old_date != iso:
            existing = conn.execute(
                "SELECT updated_at FROM daily_logs WHERE date = ?",
                (iso,),
            ).fetchone()
            if existing is None or (row["updated_at"] or "") >= (existing["updated_at"] or ""):
                conn.execute(
                    """
                    INSERT INTO daily_logs (date, data, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(date) DO UPDATE SET
                        data = excluded.data,
                        updated_at = excluded.updated_at
                    """,
                    (iso, new_data, row["updated_at"]),
                )
            conn.execute("DELETE FROM daily_logs WHERE date = ?", (old_date,))
        else:
            conn.execute(
                "UPDATE daily_logs SET data = ? WHERE date = ?",
                (new_data, iso),
            )

    decision_rows = conn.execute(
        "SELECT id, date, created_at FROM decisions"
    ).fetchall()
    for row in decision_rows:
        iso = normalize_iso_date(row["date"], row["created_at"])
        if row["date"] != iso:
            conn.execute(
                "UPDATE decisions SET date = ? WHERE id = ?",
                (iso, row["id"]),
            )

    # 依 id 將舊分區與段名更新為新名稱，保留原果數
    seg_row = conn.execute(
        "SELECT value FROM settings WHERE key = ?",
        ("segments",),
    ).fetchone()
    if seg_row:
        try:
            segs = json.loads(seg_row["value"])
        except (TypeError, ValueError):
            segs = None
        if isinstance(segs, list):
            changed = False
            for seg in segs:
                if isinstance(seg, dict) and seg.get("id") in SEGMENT_META_BY_ID:
                    new_stratum, new_name = SEGMENT_META_BY_ID[seg["id"]]
                    if seg.get("stratum") != new_stratum or seg.get("name") != new_name:
                        seg["stratum"] = new_stratum
                        seg["name"] = new_name
                        changed = True
            if changed:
                conn.execute(
                    "UPDATE settings SET value = ? WHERE key = ?",
                    (json.dumps(segs, ensure_ascii=False), "segments"),
                )


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS daily_logs (
                date TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS decisions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                action TEXT NOT NULL,
                pick REAL NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ideas (
                id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                idea TEXT NOT NULL,
                result TEXT NOT NULL,
                mode TEXT NOT NULL,
                decision TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        migrate_legacy_dates(conn)


def is_finite_number(val):
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def validate_payload(payload):
    if not isinstance(payload, dict):
        return "請求內容必須為 JSON 物件"

    if "lastUpdated" in payload and payload["lastUpdated"] is not None:
        if not isinstance(payload["lastUpdated"], str):
            return "lastUpdated 必須為字串或 null"

    if "theme" in payload:
        if payload["theme"] not in ("light", "dark"):
            return "theme 必須為 'light' 或 'dark'"

    if "segments" in payload:
        segs = payload["segments"]
        if not isinstance(segs, list) or len(segs) != 6:
            return "segments 必須為長度 6 的陣列"
        for seg in segs:
            if not isinstance(seg, dict):
                return "segments 元素必須為物件"
            for sk in ("id", "name", "stratum"):
                if not isinstance(seg.get(sk), str) or not seg[sk]:
                    return f"segments.{sk} 必須為非空字串"
            for nk in SEGMENT_NUM_KEYS:
                v = seg.get(nk)
                if not is_finite_number(v) or v < 0:
                    return f"segments.{nk} 必須為非負數值"

    for num_key in ("freezerStock", "sellable"):
        if num_key in payload:
            v = payload[num_key]
            if not is_finite_number(v) or v < 0:
                return f"{num_key} 必須為非負數值"

    if "paramOverrides" in payload:
        po = payload["paramOverrides"]
        if not isinstance(po, dict):
            return "paramOverrides 必須為物件"
        for k, v in po.items():
            if not isinstance(k, str) or not is_finite_number(v):
                return "paramOverrides 的鍵必須為字串且值必須為數值"

    if "weatherCfg" in payload:
        wc = payload["weatherCfg"]
        if not isinstance(wc, dict):
            return "weatherCfg 必須為物件"
        for k, v in wc.items():
            if not isinstance(k, str) or not is_finite_number(v):
                return "weatherCfg 的鍵必須為字串且值必須為數值"

    if "actualLogs" in payload:
        logs = payload["actualLogs"]
        if not isinstance(logs, list):
            return "actualLogs 必須為陣列"
        for item in logs:
            if not isinstance(item, dict):
                return "actualLogs 元素必須為物件"
            if not isinstance(item.get("date"), str) or not item["date"].strip():
                return "actualLogs.date 必須為非空字串"
            for nk in DAILY_LOG_NUM_KEYS:
                if nk in item and not is_finite_number(item[nk]):
                    return f"actualLogs.{nk} 必須為數值"

    if "decisionLogs" in payload:
        dlogs = payload["decisionLogs"]
        if not isinstance(dlogs, list):
            return "decisionLogs 必須為陣列"
        for item in dlogs:
            if not isinstance(item, dict):
                return "decisionLogs 元素必須為物件"
            if not isinstance(item.get("date"), str) or not item["date"].strip():
                return "decisionLogs.date 必須為非空字串"
            if not isinstance(item.get("action"), str) or not item["action"].strip():
                return "decisionLogs.action 必須為非空字串"
            if not is_finite_number(item.get("pick")):
                return "decisionLogs.pick 必須為數值"
            if "id" in item and (not isinstance(item["id"], int) or isinstance(item["id"], bool)):
                return "decisionLogs.id 必須為整數"
            if "created_at" in item and not isinstance(item["created_at"], str):
                return "decisionLogs.created_at 必須為字串"

    if "ideaLogs" in payload:
        ilogs = payload["ideaLogs"]
        if not isinstance(ilogs, list):
            return "ideaLogs 必須為陣列"
        if len(ilogs) > MAX_IDEA_LOGS:
            return f"ideaLogs 最多 {MAX_IDEA_LOGS} 筆"
        for item in ilogs:
            if not isinstance(item, dict):
                return "ideaLogs 元素必須為物件"
            if not isinstance(item.get("id"), str) or not item["id"].strip():
                return "ideaLogs.id 必須為非空字串"
            if not isinstance(item.get("date"), str) or not item["date"].strip():
                return "ideaLogs.date 必須為非空字串"
            idea_txt = item.get("idea")
            if not isinstance(idea_txt, str) or not idea_txt.strip() or len(idea_txt.strip()) > 200 or len(idea_txt) > 200:
                return "ideaLogs.idea 必須為 1～200 字字串"
            if not isinstance(item.get("result"), dict):
                return "ideaLogs.result 必須為物件"
            if not isinstance(item.get("mode"), str) or not item["mode"].strip():
                return "ideaLogs.mode 必須為非空字串"
            if item.get("decision") not in ALLOWED_IDEA_DECISIONS:
                return "ideaLogs.decision 必須為 採用、修改、放棄 或 待決定"
            if "created_at" in item and not isinstance(item["created_at"], str):
                return "ideaLogs.created_at 必須為字串"
            if "updated_at" in item and not isinstance(item["updated_at"], str):
                return "ideaLogs.updated_at 必須為字串"

    return None


@app.errorhandler(413)
def handle_too_large(_err):
    return jsonify({"error": "請求大小超過 1 MB 上限"}), 413


@app.route("/", methods=["GET"])
@app.route("/index.html", methods=["GET"])
def serve_index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/styles.css", methods=["GET"])
def serve_styles():
    return send_from_directory(BASE_DIR, "styles.css")


@app.route("/js/<filename>", methods=["GET"])
def serve_js(filename):
    if filename not in ALLOWED_JS_FILES:
        abort(404)
    return send_from_directory(JS_DIR, filename)


@app.route("/favicon.ico", methods=["GET"])
def serve_favicon():
    return "", 204


@app.route("/api/state", methods=["GET"])
def get_state():
    with get_conn() as conn:
        setting_rows = conn.execute(
            "SELECT key, value FROM settings"
        ).fetchall()
        daily_rows = conn.execute(
            "SELECT date, data FROM daily_logs ORDER BY date ASC, updated_at ASC"
        ).fetchall()
        decision_rows = conn.execute(
            "SELECT id, date, action, pick, created_at FROM decisions ORDER BY id DESC"
        ).fetchall()
        idea_rows = conn.execute(
            """
            SELECT id, date, idea, result, mode, decision, created_at, updated_at
            FROM ideas
            ORDER BY created_at DESC, updated_at DESC
            LIMIT ?
            """,
            (MAX_IDEA_LOGS,),
        ).fetchall()
        last_updated = get_db_last_updated(conn)

    result = {
        "hasData": bool(setting_rows or daily_rows or decision_rows or idea_rows),
        "lastUpdated": last_updated,
        "actualLogs": [],
        "decisionLogs": [],
        "ideaLogs": [],
    }

    for row in setting_rows:
        if row["key"] in ALLOWED_SETTING_KEYS:
            result[row["key"]] = json.loads(row["value"])

    for row in daily_rows:
        entry = json.loads(row["data"])
        if isinstance(entry, dict):
            entry["date"] = row["date"]
            result["actualLogs"].append(entry)

    for row in decision_rows:
        result["decisionLogs"].append({
            "id": row["id"],
            "date": row["date"],
            "action": row["action"],
            "pick": row["pick"],
            "created_at": row["created_at"],
        })

    for row in idea_rows:
        try:
            parsed_res = json.loads(row["result"])
        except (TypeError, ValueError):
            parsed_res = {}
        result["ideaLogs"].append({
            "id": row["id"],
            "date": row["date"],
            "idea": row["idea"],
            "result": parsed_res if isinstance(parsed_res, dict) else {},
            "mode": row["mode"],
            "decision": row["decision"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        })

    resp = jsonify(result)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/state", methods=["PUT"])
def put_state():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "無效的 JSON 物件"}), 400

    # 強制忽略 aiConfig，不可寫入資料庫
    clean = {k: v for k, v in payload.items() if k != "aiConfig"}

    err = validate_payload(clean)
    if err:
        return jsonify({"error": err}), 400

    conn = get_conn()
    conn.isolation_level = None
    try:
        conn.execute("BEGIN IMMEDIATE")

        current_ts = get_db_last_updated(conn)
        if "lastUpdated" in clean and current_ts is not None:
            client_dt = parse_utc_ts(clean["lastUpdated"])
            current_dt = parse_utc_ts(current_ts)
            if client_dt is None or (current_dt is not None and current_dt > client_dt):
                conn.execute("ROLLBACK")
                return jsonify({
                    "error": "資料已在其他視窗更新，請重新整理",
                    "code": "CONFLICT",
                    "lastUpdated": current_ts,
                }), 409

        now = utc_now_iso(after_ts=current_ts)

        # 1. settings（白名單鍵）
        for key in ALLOWED_SETTING_KEYS:
            if key in clean:
                conn.execute(
                    """
                    INSERT INTO settings (key, value, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(key) DO UPDATE SET
                        value = excluded.value,
                        updated_at = excluded.updated_at
                    """,
                    (key, json.dumps(clean[key], ensure_ascii=False), now),
                )

        # 2. daily_logs（統一 YYYY-MM-DD 為主鍵 upsert）
        if "actualLogs" in clean:
            for item in clean["actualLogs"]:
                date_iso = normalize_iso_date(item["date"], now)
                stored = dict(item)
                stored["date"] = date_iso
                conn.execute(
                    """
                    INSERT INTO daily_logs (date, data, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(date) DO UPDATE SET
                        data = excluded.data,
                        updated_at = excluded.updated_at
                    """,
                    (date_iso, json.dumps(stored, ensure_ascii=False), now),
                )

        # 3. decisions（統一 YYYY-MM-DD；同日「接受建議」更新當天該筆不新增第二筆）
        if "decisionLogs" in clean:
            for item in reversed(clean["decisionLogs"]):
                item_id = item.get("id")
                created_val = item.get("created_at")
                date_iso = normalize_iso_date(item["date"], created_val or now)
                action_val = item["action"].strip()
                pick_val = float(item["pick"])

                if action_val == "接受建議":
                    existing = conn.execute(
                        """
                        SELECT id, pick, created_at FROM decisions
                        WHERE date = ? AND action = ?
                        ORDER BY id DESC LIMIT 1
                        """,
                        (date_iso, action_val),
                    ).fetchone()
                    if existing:
                        if float(existing["pick"]) != pick_val:
                            conn.execute(
                                "UPDATE decisions SET pick = ?, created_at = ? WHERE id = ?",
                                (pick_val, now, existing["id"]),
                            )
                        continue
                    conn.execute(
                        """
                        INSERT INTO decisions (date, action, pick, created_at)
                        VALUES (?, ?, ?, ?)
                        """,
                        (date_iso, action_val, pick_val, now),
                    )
                    continue

                if item_id is not None:
                    exists = conn.execute(
                        "SELECT 1 FROM decisions WHERE id = ?",
                        (item_id,),
                    ).fetchone()
                    if exists:
                        continue

                if isinstance(created_val, str) and created_val.strip():
                    created_clean = created_val.strip()
                    exists = conn.execute(
                        """
                        SELECT 1 FROM decisions
                        WHERE date = ? AND action = ? AND pick = ? AND created_at = ?
                        """,
                        (date_iso, action_val, pick_val, created_clean),
                    ).fetchone()
                    if exists:
                        continue
                    conn.execute(
                        """
                        INSERT INTO decisions (date, action, pick, created_at)
                        VALUES (?, ?, ?, ?)
                        """,
                        (date_iso, action_val, pick_val, created_clean),
                    )
                else:
                    exists = conn.execute(
                        """
                        SELECT 1 FROM decisions
                        WHERE date = ? AND action = ? AND pick = ?
                        """,
                        (date_iso, action_val, pick_val),
                    ).fetchone()
                    if exists:
                        continue
                    conn.execute(
                        """
                        INSERT INTO decisions (date, action, pick, created_at)
                        VALUES (?, ?, ?, ?)
                        """,
                        (date_iso, action_val, pick_val, now),
                    )

        # 4. ideas（以 id 做 upsert，同一筆不可重複；updated_at 納入樂觀鎖）
        if "ideaLogs" in clean:
            for item in clean["ideaLogs"]:
                idea_id = item["id"].strip()
                created_val = item.get("created_at")
                created_clean = created_val.strip() if isinstance(created_val, str) and created_val.strip() else now
                date_iso = normalize_iso_date(item["date"], created_clean)
                idea_txt = item["idea"].strip()
                result_json = json.dumps(item["result"], ensure_ascii=False)
                mode_val = item["mode"].strip()
                decision_val = item["decision"]
                conn.execute(
                    """
                    INSERT INTO ideas (id, date, idea, result, mode, decision, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        date = excluded.date,
                        idea = excluded.idea,
                        result = excluded.result,
                        mode = excluded.mode,
                        decision = excluded.decision,
                        updated_at = excluded.updated_at
                    """,
                    (idea_id, date_iso, idea_txt, result_json, mode_val, decision_val, created_clean, now),
                )

        final_ts = get_db_last_updated(conn) or now
        conn.execute("COMMIT")
        return jsonify({"ok": True, "lastUpdated": final_ts})
    except Exception:
        conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


init_db()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8765, debug=False)
