from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import duckdb
import pandas as pd

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_NAME = "dashboard.duckdb"

class FilterRequest(BaseModel):
    fromTime: Optional[int] = None
    toTime: Optional[int] = None
    views: Optional[List[str]] = None
    users: Optional[List[str]] = None

@app.get("/api/init")
def get_init_data():
    conn = duckdb.connect(DB_NAME, read_only=True)
    views = [row[0] for row in conn.execute("SELECT DISTINCT view FROM logs WHERE view IS NOT NULL").fetchall()]
    users = [row[0] for row in conn.execute("SELECT DISTINCT user_email FROM logs WHERE user_email IS NOT NULL").fetchall()]
    # DuckDB epoch() returns seconds. We multiply by 1000 to get JS ms timestamp.
    times = conn.execute("SELECT min(epoch(timestamp)*1000), max(epoch(timestamp)*1000) FROM logs").fetchone()
    conn.close()
    return {
        "views": views,
        "users": users,
        "minTime": int(times[0]) if times and times[0] else None,
        "maxTime": int(times[1]) if times and times[1] else None
    }

@app.post("/api/sessions")
def get_sessions(req: FilterRequest):
    conn = duckdb.connect(DB_NAME, read_only=True)
    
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
    
    df = conn.execute(query, params).fetchdf()
    conn.close()
    
    return df.to_dict(orient='records')

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
