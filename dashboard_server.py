import os
import sys
import threading
import webbrowser
import time
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
import duckdb

def get_base_path():
    try:
        base_path = sys._MEIPASS
    except Exception:
        base_path = os.path.abspath(".")
    return base_path

def get_connection():
    return duckdb.connect(DB_NAME, read_only=True)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Connect to database in the user's current directory (not MEIPASS!)
# so it persists between runs.
DB_NAME = os.path.join(os.path.abspath("."), "dashboard.duckdb")

class FilterRequest(BaseModel):
    fromTime: Optional[int] = None
    toTime: Optional[int] = None
    views: Optional[List[str]] = None
    users: Optional[List[str]] = None

@app.get("/api/init")
def get_init_data():
    conn = get_connection()
    views = [r[0] for r in conn.execute("SELECT DISTINCT view FROM sessions WHERE view IS NOT NULL").fetchall()]
    users = [r[0] for r in conn.execute("SELECT DISTINCT user FROM sessions WHERE user IS NOT NULL").fetchall()]
    time_row = conn.execute("SELECT CAST(epoch(MIN(timestamp)) * 1000 AS BIGINT), CAST(epoch(MAX(timestamp)) * 1000 AS BIGINT) FROM sessions").fetchone()
    conn.close()
    
    return {
        "views": views,
        "users": users,
        "minTime": int(time_row[0]) if time_row and time_row[0] else None,
        "maxTime": int(time_row[1]) if time_row and time_row[1] else None
    }

@app.post("/api/sessions")
def get_sessions(req: FilterRequest):
    query = "SELECT user, view, CAST(epoch(timestamp) * 1000 AS BIGINT) as timestamp, totalTime, apiCount, maxRequestId, maxTraceId FROM sessions WHERE 1=1"
    params = []
    
    if req.fromTime is not None:
        query += " AND CAST(epoch(timestamp) * 1000 AS BIGINT) >= ?"
        params.append(req.fromTime)
    if req.toTime is not None:
        query += " AND CAST(epoch(timestamp) * 1000 AS BIGINT) <= ?"
        params.append(req.toTime)
        
    if req.views and len(req.views) > 0:
        placeholders = ",".join(["?"] * len(req.views))
        query += f" AND view IN ({placeholders})"
        params.extend(req.views)
        
    if req.users and len(req.users) > 0:
        placeholders = ",".join(["?"] * len(req.users))
        query += f" AND user IN ({placeholders})"
        params.extend(req.users)
        
    query += " ORDER BY timestamp ASC"
    
    conn = get_connection()
    rows = conn.execute(query, params).fetchall()
    columns = ["user", "view", "timestamp", "totalTime", "apiCount", "maxRequestId", "maxTraceId"]
    
    result = []
    for row in rows:
        result.append(dict(zip(columns, row)))
        
    conn.close()
    
    return result

base_path = get_base_path()

# Serve static files (HTML, CSS, JS)
app.mount("/", StaticFiles(directory=base_path, html=True), name="static")

def open_browser():
    time.sleep(1.5)
    webbrowser.open("http://127.0.0.1:8080")

if __name__ == "__main__":
    print("Starting FastAPI + DuckDB Backend Dashboard...")
    threading.Thread(target=open_browser, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=8080)
