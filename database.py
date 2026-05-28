import duckdb
import os

DB_NAME = "dashboard.duckdb"

def get_connection():
    return duckdb.connect(DB_NAME)

def init_db():
    conn = get_connection()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS logs (
            timestamp TIMESTAMP,
            request_id VARCHAR,
            trace_id VARCHAR,
            view VARCHAR,
            user_email VARCHAR,
            total_time DOUBLE
        )
    """)
    # 인덱스 생성 (분석 쿼리 성능 최적화용)
    conn.execute("CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_logs_view ON logs(view)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_logs_user ON logs(user_email)")
    
    # Sessions 뷰 생성 (Gaps and Islands 기반 1초 클러스터링)
    conn.execute("""
        CREATE OR REPLACE VIEW sessions AS
        WITH lagged AS (
            SELECT *,
                   lag(timestamp) OVER (PARTITION BY user_email, view ORDER BY timestamp) as prev_ts
            FROM logs
        ),
        islands AS (
            SELECT *,
                   SUM(CASE WHEN epoch(timestamp) - epoch(prev_ts) > 1 THEN 1 ELSE 0 END) OVER (PARTITION BY user_email, view ORDER BY timestamp ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) as session_id
            FROM lagged
        )
        SELECT 
            user_email as user, 
            view, 
            MIN(timestamp) as timestamp, 
            MAX(total_time) as totalTime, 
            COUNT(*) as apiCount,
            arg_max(request_id, total_time) as maxRequestId,
            arg_max(trace_id, total_time) as maxTraceId
        FROM islands
        GROUP BY user_email, view, session_id
    """)
    conn.close()

if __name__ == "__main__":
    init_db()
    print("Database initialized.")
