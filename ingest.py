import pandas as pd
import duckdb
from database import get_connection, init_db

def ingest_csv(file_path):
    print(f"Ingesting {file_path}...")
    df = pd.read_csv(file_path)
    
    # 1. 컬럼 매핑 (app.js의 로직과 동일)
    rename_mapping = {
        '@timestamp': 'timestamp_str',
        'request.id': 'request_id',
        'request.trace_id': 'trace_id',
        'request.view': 'view',
        'timings_s.total': 'total_time'
    }
    
    # 존재하는 컬럼만 rename
    df = df.rename(columns={k: v for k, v in rename_mapping.items() if k in df.columns})
    
    # user_email 처리 (없으면 'Unknown User' 처리)
    if 'request.user_email' in df.columns:
        df['user_email'] = df['request.user_email'].fillna('Unknown User')
    elif 'user' in df.columns:
        df['user_email'] = df['user'].fillna('Unknown User')
    else:
        df['user_email'] = 'Unknown User'
        
    # 2. 필수 데이터 정제 필터링 (000000- 제외 및 empty view 제외)
    df = df[df['request_id'].notna() & ~df['request_id'].astype(str).str.startswith('000000-')]
    df = df[df['view'].notna() & (df['view'] != '(empty)')]
    
    # 3. 시간 변환 및 에러 처리
    df['timestamp_str'] = df['timestamp_str'].astype(str).str.replace(' @ ', ' ')
    df['timestamp'] = pd.to_datetime(df['timestamp_str'], errors='coerce')
    df = df.dropna(subset=['timestamp'])
    
    # 4. total_time 숫자 변환 (결측치는 0)
    df['total_time'] = pd.to_numeric(df['total_time'], errors='coerce').fillna(0)
    
    # 5. DB 스키마에 맞게 컬럼 순서 및 추출
    df_final = df[['timestamp', 'request_id', 'trace_id', 'view', 'user_email', 'total_time']]
    
    # DuckDB에 Insert
    conn = get_connection()
    # 기존 데이터 삭제 (중복 방지)
    conn.execute("DELETE FROM logs")
    # logs 테이블에 df_final 추가
    conn.execute("INSERT INTO logs SELECT * FROM df_final")
    conn.close()
    
    print(f"Ingestion complete. {len(df_final)} rows inserted.")

if __name__ == "__main__":
    init_db()
    # csv 디렉토리 내의 파일로 적재
    ingest_csv("csv/sample.csv")
