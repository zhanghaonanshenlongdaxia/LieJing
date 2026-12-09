# 后台轮询 4 个视频生成任务，每 30 秒查一次，全部到达终态或超过 2 小时就退出
import json, io, os, subprocess, time

TOOLS = r'D:\WebGames\WILDLANDS\_mh_tools'
REC = os.path.join(TOOLS, '_video_tasks.json')
MODEL = 'MiniMax-H3'
CUTOFF = 2 * 3600

def query(task_id):
    args = {'model': MODEL, 'task_id': task_id}
    tmp = os.path.join(TOOLS, '_qargs.json')
    io.open(tmp, 'w', encoding='utf-8').write(json.dumps(args, ensure_ascii=False))
    cmd = ['mcode-tools', 'connector', 'call', 'connector__matrix__query_video_generation', '--args-file', tmp]
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding='utf-8', errors='replace')
    return (p.stdout or '') + (p.stderr or '')

recs = json.load(io.open(REC, encoding='utf-8-sig'))
start = time.time()
while True:
    done = True
    for tid, r in recs.items():
        if r.get('terminal_status'):
            continue
        out = query(tid)
        print(f'--- query {tid} [{r.get("shot_id")}] ---', flush=True)
        print(out.strip(), flush=True)
        r['last_query_at_ms'] = int(time.time() * 1000)
        low = out.lower()
        if '"succeeded"' in low or 'status":"succeeded' in low or '"failed"' in low or '"status":"failed' in low or '"expired"' in low or '"status":"expired' in low:
            r['terminal_status'] = 'succeeded' if 'succeeded' in low else ('failed' if 'failed' in low else 'expired')
        else:
            done = False
        io.open(REC, 'w', encoding='utf-8').write(json.dumps(recs, ensure_ascii=False, indent=1))
    if done:
        print('ALL TERMINAL', flush=True)
        break
    if time.time() - start > CUTOFF:
        print('CUTOFF REACHED', flush=True)
        break
    time.sleep(30)
