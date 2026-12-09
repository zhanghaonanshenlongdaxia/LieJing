# 下载 4 段 AI 视频（用已提交任务的查询接口取回可下载地址），并记录结果
import json, io, os, subprocess

TOOLS = r'D:\WebGames\WILDLANDS\_mh_tools'
REC = os.path.join(TOOLS, '_video_tasks.json')
VDIR = r'D:\WebGames\WILDLANDS\videos'
os.makedirs(VDIR, exist_ok=True)

def query(task_id):
    args = {'model': 'MiniMax-H3', 'task_id': task_id}
    tmp = os.path.join(TOOLS, '_qargs.json')
    io.open(tmp, 'w', encoding='utf-8').write(json.dumps(args, ensure_ascii=False))
    cmd = ['mcode-tools', 'connector', 'call', 'connector__matrix__query_video_generation', '--args-file', tmp]
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding='utf-8', errors='replace')
    raw = (p.stdout or '') + (p.stderr or '')
    i = raw.find('{')
    return json.loads(raw[i:]) if i >= 0 else {}

recs = json.load(io.open(REC, encoding='utf-8-sig'))
for tid, r in recs.items():
    q = query(tid)
    url = q.get('video_url')
    st = q.get('status')
    print(tid, r.get('shot_id'), '->', st, (url or '')[:70])
    if st == 'succeeded' and url:
        out = r['output_file']
        os.makedirs(os.path.dirname(out), exist_ok=True)
        p = subprocess.run(['mcode-tools', 'connector', 'call', 'x'], shell=True, capture_output=True)  # noop keep shell
        # 用 python urllib 下载（URL 已签名）
        import urllib.request
        urllib.request.urlretrieve(url, out)
        r['node_id'] = q.get('node_id')
        r['file_name'] = q.get('file_name')
        r['downloaded'] = out
        print('   下载 ->', out, os.path.getsize(out))
io.open(REC, 'w', encoding='utf-8').write(json.dumps(recs, ensure_ascii=False, indent=1))
print('done')
