import os
import sqlite3
from datetime import datetime

from flask import Flask, g, jsonify, request, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "events.db")

# static_url_path="" serves static/style.css at /style.css, static/app.js at /app.js
app = Flask(__name__, static_folder="static", static_url_path="")


# ---------- Database helpers ----------
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    with sqlite3.connect(DB_PATH) as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS events (
                id           INTEGER PRIMARY KEY AUTOINCREMENT,
                name         TEXT    NOT NULL,
                sport        TEXT    NOT NULL,
                event_date   TEXT    NOT NULL,
                event_time   TEXT    NOT NULL DEFAULT '',
                venue        TEXT    NOT NULL DEFAULT '',
                capacity     INTEGER NOT NULL DEFAULT 20,
                participants INTEGER NOT NULL DEFAULT 0
            )
            """
        )


def row_to_dict(row):
    return {key: row[key] for key in row.keys()}


# ---------- Validation ----------
def parse_event(data):
    """Return (clean_dict, error_message)."""
    name = (data.get("name") or "").strip()
    sport = (data.get("sport") or "").strip()
    event_date = (data.get("event_date") or "").strip()
    event_time = (data.get("event_time") or "").strip()
    venue = (data.get("venue") or "").strip()

    if not name:
        return None, "Event name is required."
    if not sport:
        return None, "Sport is required."
    try:
        datetime.strptime(event_date, "%Y-%m-%d")
    except ValueError:
        return None, "Date must be in YYYY-MM-DD format."
    try:
        capacity = int(data.get("capacity", 20))
    except (TypeError, ValueError):
        return None, "Capacity must be a number."
    if capacity < 1:
        return None, "Capacity must be at least 1."

    return {
        "name": name[:120],
        "sport": sport[:60],
        "event_date": event_date,
        "event_time": event_time[:10],
        "venue": venue[:120],
        "capacity": capacity,
    }, None


# ---------- Routes ----------
@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/events")
def list_events():
    rows = get_db().execute(
        "SELECT * FROM events ORDER BY event_date ASC, event_time ASC"
    ).fetchall()
    return jsonify([row_to_dict(r) for r in rows])


@app.post("/api/events")
def create_event():
    clean, error = parse_event(request.get_json(silent=True) or {})
    if error:
        return jsonify({"error": error}), 400

    db = get_db()
    cur = db.execute(
        """INSERT INTO events (name, sport, event_date, event_time, venue, capacity)
           VALUES (:name, :sport, :event_date, :event_time, :venue, :capacity)""",
        clean,
    )
    db.commit()
    row = db.execute("SELECT * FROM events WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_to_dict(row)), 201


@app.put("/api/events/<int:event_id>")
def update_event(event_id):
    db = get_db()
    existing = db.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Event not found."}), 404

    clean, error = parse_event(request.get_json(silent=True) or {})
    if error:
        return jsonify({"error": error}), 400
    if clean["capacity"] < existing["participants"]:
        return jsonify(
            {"error": f"Capacity can't be lower than the {existing['participants']} people already registered."}
        ), 400

    clean["id"] = event_id
    db.execute(
        """UPDATE events SET name=:name, sport=:sport, event_date=:event_date,
           event_time=:event_time, venue=:venue, capacity=:capacity WHERE id=:id""",
        clean,
    )
    db.commit()
    row = db.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
    return jsonify(row_to_dict(row))


@app.delete("/api/events/<int:event_id>")
def delete_event(event_id):
    db = get_db()
    cur = db.execute("DELETE FROM events WHERE id = ?", (event_id,))
    db.commit()
    if cur.rowcount == 0:
        return jsonify({"error": "Event not found."}), 404
    return "", 204


@app.post("/api/events/<int:event_id>/register")
def register(event_id):
    db = get_db()
    cur = db.execute(
        "UPDATE events SET participants = participants + 1 "
        "WHERE id = ? AND participants < capacity",
        (event_id,),
    )
    db.commit()
    row = db.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
    if row is None:
        return jsonify({"error": "Event not found."}), 404
    if cur.rowcount == 0:
        return jsonify({"error": "This event is full."}), 409
    return jsonify(row_to_dict(row))


@app.post("/api/events/<int:event_id>/unregister")
def unregister(event_id):
    db = get_db()
    db.execute(
        "UPDATE events SET participants = participants - 1 "
        "WHERE id = ? AND participants > 0",
        (event_id,),
    )
    db.commit()
    row = db.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
    if row is None:
        return jsonify({"error": "Event not found."}), 404
    return jsonify(row_to_dict(row))


if __name__ == "__main__":
    init_db()
    app.run(debug=True)